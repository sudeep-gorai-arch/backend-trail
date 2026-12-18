import { Request, Response } from 'express';

import { downloadService } from '../services/download.service';
import { response, buildPagination } from '../utils/ApiResponse';
import { toWallpaperDTO } from '../utils/dto';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { guestCredential, validGuestCredential, mediaUrl, networkQuotaKey } from '../utils/mediaAuthorization';
import { validatedGuestId } from '../utils/guestIdentity';

const withAbsoluteMedia = (_req: Request, payload: Record<string, any>) => {
  const url = payload.downloadId ? mediaUrl(payload.downloadId) : null;
  return { ...payload, downloadUrl: url, imageUrl: payload.isVideo ? null : url,
    videoUrl: payload.isVideo ? url : null };
};

const getOwner = (req: Request) => {
  if (req.user?.id) return { userId: req.user.id, guestId: null };
  const guestId = validatedGuestId(req.header('x-guest-id'));
  if (!guestId) throw ApiError.badRequest('Guest ID is required.');
  const credential = req.header('x-guest-credential');
  if ((credential || env.REQUIRE_GUEST_CREDENTIAL === 'true') && !validGuestCredential(guestId, credential))
    throw ApiError.forbidden('Guest authorization expired. Retry after refreshing the guest session.');
  return { userId: null, guestId, networkKey: networkQuotaKey(req.ip || req.socket.remoteAddress || 'unknown') };
};

export const downloadController = {
  async guestSession(req: Request, res: Response) {
    const guestId = validatedGuestId(req.header('x-guest-id'));
    if (!guestId) throw ApiError.badRequest('Guest ID is required.');
    res.setHeader('Cache-Control', 'no-store');
    response.success(res, { guestId, credential: guestCredential(guestId) });
  },
  async list(req: Request, res: Response) {
    const { limit, offset } = req.query as unknown as {
      limit: number;
      offset: number;
    };
    const { items, total } = await downloadService.list(
      req.user!.id,
      limit,
      offset,
    );

    response.success(
      res,
      items.map(wallpaper => ({
        ...toWallpaperDTO(req, wallpaper),
        downloadedAt: wallpaper.downloadedAt,
      })),
      { pagination: buildPagination(total, limit, offset, items.length) },
    );
  },

  async preflight(req: Request, res: Response) {
    const result = await downloadService.preflight({
      wallpaperId: req.body.wallpaperId,
      ...getOwner(req),
    });
    response.success(res, withAbsoluteMedia(req, result), {
      message: 'Download allowed',
    });
  },

  async commit(req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    const result = await downloadService.commit({
      wallpaperId: req.body.wallpaperId,
      clientRequestId: req.body.clientRequestId,
      ...getOwner(req),
    });
    response.success(res, withAbsoluteMedia(req, result), {
      status: result.idempotent ? 200 : 201,
      message: result.idempotent
        ? 'Download already recorded'
        : 'Download recorded',
    });
  },

  async record(req: Request, res: Response) {
    res.setHeader("Cache-Control", "no-store");
    const result = await downloadService.record({
      wallpaperId: req.body.wallpaperId,
      ...getOwner(req),
    });
    response.success(res, withAbsoluteMedia(req, result), {
      status: 201,
      message: 'Download recorded',
    });
  },
};