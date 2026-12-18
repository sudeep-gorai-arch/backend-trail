import { Router } from 'express';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import prisma from '../config/prisma';
import { r2 } from '../config/r2';
import { resolveStoredObject } from '../services/r2.service';
import { verifyMediaToken } from '../utils/mediaAuthorization';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { rateLimit } from '../middlewares/rateLimit.middleware';

const router = Router();
router.get('/:token', rateLimit('media', { windowMs: 60_000, max: 120 }), asyncHandler(async (req, res) => {
  const id = verifyMediaToken(req.params.token);
  const download = await prisma.download.findUnique({
    where: { id }, include: { wallpaper: true, user: { select: { isPremium: true, premiumUntil: true } } },
  });
  if (!download || (!download.userId && !download.guestId)) throw ApiError.notFound('Media unavailable.');
  const w = download.wallpaper;
  if (!w.active || w.deletedAt || w.status !== 'READY') throw ApiError.notFound('Media unavailable.');
  if (w.isPremium && !(download.user?.isPremium && download.user.premiumUntil && download.user.premiumUntil > new Date()))
    throw ApiError.forbidden('Premium subscription required.');
  const ref = w.mediaType === 'VIDEO' ? w.videoPath : w.originalPath;
  if (!ref) throw ApiError.notFound('Media unavailable.');
  const { bucket, key } = resolveStoredObject(ref);
  const range = req.get('range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) throw new ApiError(416, 'Invalid media range.');
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  const object = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: range }),
    { abortSignal: controller.signal });
  if (!object.Body) throw ApiError.notFound('Media unavailable.');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const mime = object.ContentType || w.mimeType;
  res.setHeader('Content-Type', /^(image\/(jpeg|png|webp|avif)|video\/(mp4|webm|quicktime|x-m4v|m4v))$/i.test(mime) ? mime : 'application/octet-stream');
  const ext = w.extension.replace(/^\./, '').toLowerCase();
  const safeExtension = /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'bin';
  res.setHeader('Content-Disposition', `attachment; filename="flexiwalls-${w.id}.${safeExtension}"`);
  res.setHeader('Accept-Ranges', 'bytes');
  if (object.ContentLength !== undefined) res.setHeader('Content-Length', String(object.ContentLength));
  if (object.ContentRange) { res.setHeader('Content-Range', object.ContentRange); res.status(206); }
  try { await pipeline(object.Body as Readable, res); }
  catch (err) { if (!res.headersSent) throw err; res.destroy(); }
}));
export default router;
