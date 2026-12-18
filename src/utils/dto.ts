import { Request } from "express";
import { absoluteUrl } from "./url";

type AnyObj = Record<string, any>;

const makeUrl = (req: Request, value?: string | null) => {
  if (!value) return null;

  const url = String(value).trim();

  if (!url) return null;

  return absoluteUrl(req, url);
};

const firstValue = (...values: Array<string | null | undefined>) => {
  for (const value of values) {
    if (value && String(value).trim()) {
      return String(value).trim();
    }
  }

  return null;
};

const getVariantByType = (w: AnyObj, types: string[]) => {
  if (!Array.isArray(w.wallpaperVariants)) return null;

  const upperTypes = types.map((t) => String(t).toUpperCase());

  return (
    w.wallpaperVariants.find((v: AnyObj) =>
      upperTypes.includes(String(v.type || "").toUpperCase())
    ) || null
  );
};

const normalizeMediaType = (w: AnyObj, rawVideoUrl?: string | null) => {
  const mediaType = String(
    w.mediaType || w.media_type || (rawVideoUrl ? "VIDEO" : "IMAGE")
  ).toUpperCase();

  return mediaType === "VIDEO" ? "VIDEO" : "IMAGE";
};

export type WallpaperRow = AnyObj;

type WallpaperDTOOptions = {
  canAccessPremium?: boolean;
};

export const toCategoryDTO = (req: Request, c: AnyObj) => ({
  id: c.id,
  name: c.name,
  slug: c.slug,

  icon: c.icon ?? null,

  thumbnailUrl: makeUrl(
    req,
    firstValue(c.thumbnailUrl, c.thumbnail_url, c.icon)
  ),

  createdAt: c.createdAt,

  count: c.count ?? c._count?.wallpapers ?? 0,
});

export const toWallpaperDTO = (
  req: Request,
  w: WallpaperRow,
  options: WallpaperDTOOptions = {},
) => {
  const imageVariant = getVariantByType(w, ["DISPLAY", "THUMBNAIL"]);
  const mediaType = normalizeMediaType(w, w.videoPath);
  const isVideo = mediaType === "VIDEO";
  const isPremium = Boolean(w.isPremium ?? w.is_premium ?? false);
  const premiumLocked = isPremium && !options.canAccessPremium;

  // Only purpose-built previews are public. Never infer a preview from an
  // original/video or fall back to a private storage reference.
  const originals = new Set([w.originalPath, w.original_path, w.originalUrl, w.original_url,
    w.videoPath, w.video_path, w.videoUrl, w.video_url, w.downloadUrl, w.download_url,
    getVariantByType(w, ["ORIGINAL"])?.url, getVariantByType(w, ["VIDEO"])?.url].filter(Boolean));
  const safePreview = (...values: Array<string | null | undefined>) => {
    const value = values.find(v => typeof v === 'string' && v.trim() &&
      /^https?:\/\//i.test(v) && !originals.has(v));
    return makeUrl(req, value);
  };
  const thumbnailUrl = safePreview(w.thumbnailPath, w.thumbnail_path, w.thumbnailUrl, w.thumbnail_url,
    w.videoThumbnailPath, w.video_thumbnail_path, getVariantByType(w, ["THUMBNAIL", "VIDEO_THUMBNAIL"])?.url);
  const displayUrl = safePreview(w.displayPath, w.display_path, w.displayUrl, w.display_url,
    getVariantByType(w, ["DISPLAY"])?.url);
  const accessibleImageUrl = premiumLocked ? thumbnailUrl : displayUrl || thumbnailUrl;
  const accessibleVideoPreviewUrl = premiumLocked ? null : safePreview(w.videoPreviewPath,
    w.video_preview_path, w.videoPreviewUrl, w.video_preview_url,
    getVariantByType(w, ["VIDEO_PREVIEW"])?.url) || thumbnailUrl;
  // Full bytes must be requested through downloads/commit, not catalog APIs.
  const accessibleVideoUrl = null;
  const accessibleDownloadUrl = null;

  const downloadsThisWeek =
    w.downloadsThisWeek ??
    w.weeklyDownloads ??
    w.downloads_this_week ??
    w.week_downloads ??
    null;

  const width = w.width ?? imageVariant?.width ?? null;
  const height = w.height ?? imageVariant?.height ?? null;

  return {
    id: w.id,

    title: w.title,

    description: w.description ?? null,

    mediaType,

    isVideo,

    imageUrl: accessibleImageUrl,

    videoUrl: accessibleVideoUrl,

    videoPreviewUrl: accessibleVideoPreviewUrl,

    thumbnailUrl,

    downloadUrl: accessibleDownloadUrl,

    quality: w.quality ?? imageVariant?.quality ?? "4K",

    resolution:
      w.resolution ??
      imageVariant?.resolution ??
      (width && height ? `${width}x${height}` : "2160x3840"),

    width,

    height,

    durationSeconds:
      w.durationSeconds ?? w.duration_seconds ?? w.videoDuration ?? null,

    videoBitrate: w.videoBitrate ?? w.video_bitrate ?? null,

    videoFps: w.videoFps ?? w.video_fps ?? null,

    mimeType: w.mimeType ?? w.mime_type ?? null,

    extension: w.extension ?? null,

    isPremium,

    premiumLocked,

    isFeatured: Boolean(w.isFeatured ?? w.is_featured ?? false),
    active: Boolean(w.active),
    status: w.status,

    likes:
      w.likes ??
      w.likeCount ??
      w.like_count ??
      w._count?.likes ??
      w._count?.wallpaperLikes ??
      0,

    favoriteCount: w.favoriteCount ?? w._count?.favorites ?? 0,

    downloadCount:
      w.downloadCount ??
      w.download_count ??
      w._count?.downloads ??
      w.downloads ??
      0,

    downloadsThisWeek: downloadsThisWeek ?? 0,

    weeklyDownloads: downloadsThisWeek ?? 0,

    isFavorite: w.isFavorite ?? false,

    createdAt: w.createdAt,

    updatedAt: w.updatedAt,

    category: w.category
      ? {
          id: w.category.id,
          name: w.category.name,
          slug: w.category.slug,

          icon: w.category.icon ?? null,

          thumbnailUrl: makeUrl(
            req,
            firstValue(
              w.category.thumbnailUrl,
              w.category.thumbnail_url,
              w.category.icon
            )
          ),
        }
      : null,
  };
};