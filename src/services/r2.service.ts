import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "crypto";
import path from "path";

import { r2 } from "../config/r2";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";

export const PRIVATE_OBJECT_PREFIX = 'r2-private:';
export const privateBucket = () => {
  if (!env.R2_PRIVATE_BUCKET_NAME) {
    throw new ApiError(503, 'Private media storage is not configured.');
  }
  return env.R2_PRIVATE_BUCKET_NAME;
};
export const resolveStoredObject = (value: string): { bucket: string; key: string } => {
  if (value.startsWith(PRIVATE_OBJECT_PREFIX)) {
    const key = value.slice(PRIVATE_OBJECT_PREFIX.length);
    if (!key || key.startsWith('/') || key.split('/').includes('..')) throw ApiError.badRequest('Invalid media reference.');
    return { bucket: privateBucket(), key };
  }
  // Temporary legacy read path for existing catalog rows. Never expose this URL.
  const base = new URL(env.R2_PUBLIC_URL.replace(/\/$/, '') + '/');
  let url: URL;
  try { url = new URL(value); } catch { throw ApiError.notFound("Media object is unavailable."); }
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.search || url.hash) {
    throw ApiError.notFound('Media object is unavailable.');
  }
  const key = decodeURIComponent(url.pathname.slice(base.pathname.length));
  if (!key || key.split('/').includes('..')) throw ApiError.notFound('Media object is unavailable.');
  return { bucket: env.R2_BUCKET_NAME, key };
};

const getSafeExtension = (filename: string) => {
  const ext = path.extname(filename).toLowerCase();

  if ([".jpg", ".jpeg", ".png", ".webp", ".avif", ".mp4", ".webm", ".mov", ".m4v"].includes(ext)) {
    return ext;
  }

  return ".jpg";
};

const getPublicUrl = (key: string) => {
  const baseUrl = env.R2_PUBLIC_URL.replace(/\/$/, "");
  return `${baseUrl}/${key}`;
};

const getKeyFromUrlOrKey = (value: string) => {
  const publicUrl = env.R2_PUBLIC_URL.replace(/\/$/, "");

  if (value.startsWith(publicUrl)) {
    return value.replace(`${publicUrl}/`, "");
  }

  try {
    const url = new URL(value);
    return url.pathname.replace(/^\//, "");
  } catch {
    return value.replace(/^\//, "");
  }
};

export const uploadBufferToR2 = async ({
  buffer,
  originalName,
  contentType,
  folder = "wallpapers",
  privateObject = false,
}: {
  buffer: Buffer;
  originalName: string;
  contentType: string;
  folder?: string;
  privateObject?: boolean;
}) => {
  if (!buffer || buffer.length === 0) {
    throw new Error("File buffer is empty.");
  }

  const ext = getSafeExtension(originalName);
  const key = `${folder}/${randomUUID()}${ext}`;

  await r2.send(
    new PutObjectCommand({
      Bucket: privateObject ? privateBucket() : env.R2_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: privateObject ? "private, no-store" : "public, max-age=86400",
    })
  );

  return {
    key,
    url: privateObject ? PRIVATE_OBJECT_PREFIX + key : getPublicUrl(key),
  };
};

export const uploadImageToR2 = async (
  file: Express.Multer.File,
  folder = "wallpapers"
) => {
  if (!file.buffer) {
    throw new Error(
      "File buffer is missing. Make sure multer is using memoryStorage(), not diskStorage()."
    );
  }

  const ext = getSafeExtension(file.originalname);
  const key = `${folder}/${randomUUID()}${ext}`;

  await r2.send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return {
    key,
    url: getPublicUrl(key),
  };
};

export const deleteFromR2 = async (keyOrUrl?: string | null) => {
  if (!keyOrUrl) return;

  const { bucket, key } = keyOrUrl.startsWith(PRIVATE_OBJECT_PREFIX)
    ? resolveStoredObject(keyOrUrl)
    : /^https?:/.test(keyOrUrl) ? resolveStoredObject(keyOrUrl) : { bucket: env.R2_BUCKET_NAME, key: getKeyFromUrlOrKey(keyOrUrl) };

  await r2.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
};