import { createHash } from "node:crypto";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { r2 } from "../config/r2";
import { privateBucket } from "../services/r2.service";
import type { Response } from "express";

type PreviewEntry = { sourceSha: string; previewSha: string; bytes: number };
const previews = new Map<string, PreviewEntry>(Object.entries({
  "6bc68205-6ee9-40af-b123-135c0b8ff130": {
    "sourceSha": "217588fa27b034a1e8991374c5135ce598bd70e962dffa3b92005ca1c58b53c8",
    "previewSha": "ce90382e517f24a73ad8f3900d14ae1fd32e989ec423939a562c80be803961f2",
    "bytes": 148222
  },
  "9f15e1fd-578d-4fa5-a54c-4e1ab8ccd281": {
    "sourceSha": "a5785efd56f4e2c07520d4bc8b1d616c52d0daa24e49e8c7efe12077d6bc15e2",
    "previewSha": "7e8b068a25439b66f13f4b50a08537cad8a4b8b98e436dc5119a90987e76b007",
    "bytes": 207896
  },
  "de010433-9a46-4efc-8ae7-7f91dbbae122": {
    "sourceSha": "fc35fcd134c11cb62939aadf5f8f1ec87fc1e4f54a28b2f1f762bc6355d2d0b9",
    "previewSha": "0c26685b2386e7a2e41c73ed8b7852d32b06016a8648d31dba32626caf9fa889",
    "bytes": 471060
  }
}));
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");


// Only explicitly reviewed reduced, muted previews; never use originals or
// URLs supplied by a request. Re-check the row on every request.
export function findLegacyMotion(wallpaper: Record<string, unknown>) {
  if (wallpaper.mediaType !== "VIDEO" || wallpaper.isPremium !== false ||
      wallpaper.active !== true || wallpaper.status !== "READY" ||
      wallpaper.deletedAt != null || typeof wallpaper.id !== "string" ||
      typeof wallpaper.videoPath !== "string") return undefined;
  const entry = previews.get(wallpaper.id);
  if (!entry || sha(wallpaper.videoPath) !== entry.sourceSha) return undefined;
  return { ...entry, key: "video-previews/motion/legacy/" + entry.previewSha + ".mp4",
    url: "/api/wallpapers/" + wallpaper.id + "/motion-preview.mp4" };
}

export async function addLegacyMotion<T extends Record<string, unknown>>(wallpaper: Record<string, unknown>, dto: T) {
  const preview = findLegacyMotion(wallpaper);
  if (!preview || dto.premiumLocked !== false || dto.videoUrl !== null ||
      dto.downloadUrl !== null || dto.mediaType !== "VIDEO") return dto;
  // The legacy Android player consumes videoUrl. Download commit still
  // exclusively supplies the original; catalog and poster data are unchanged.
  try {
    const result = await r2.send(new HeadObjectCommand({ Bucket: privateBucket(), Key: preview.key }));
    if (result.ContentLength !== preview.bytes || result.ContentType !== "video/mp4") return dto;
    return { ...dto, videoUrl: preview.url };
  } catch { return dto; }
}

export async function readLegacyMotion(wallpaper: Record<string, unknown>): Promise<Buffer | undefined> {
  const preview = findLegacyMotion(wallpaper);
  if (!preview) return undefined;
  try {
    const object = await r2.send(new GetObjectCommand({
      Bucket: privateBucket(), Key: preview.key,
      Range: "bytes=0-" + preview.bytes,
    }));
    if (!object.Body || object.ContentType !== "video/mp4" ||
        object.ContentLength !== preview.bytes ||
        object.ContentRange !== "bytes 0-" + (preview.bytes - 1) + "/" + preview.bytes) {
      (object.Body as any)?.destroy?.();
      return undefined;
    }
    const parts: Buffer[] = [];
    let length = 0;
    for await (const part of object.Body as any) {
      const b = Buffer.from(part);
      length += b.length;
      if (length > preview.bytes) { (object.Body as any).destroy?.(); return undefined; }
      parts.push(b);
    }
    const bytes = Buffer.concat(parts);
    if (bytes.length !== preview.bytes || sha(bytes) !== preview.previewSha) return undefined;
    return bytes;
  } catch { return undefined; }
}

export function sendLegacyMotion(res: Response, bytes: Buffer, range?: string) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Accept-Ranges", "bytes");
  res.type("video/mp4");
  if (!range) {
    res.set("Content-Length", String(bytes.length));
    res.status(200).end(bytes);
    return;
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  let start = -1, end = -1;
  if (m && (m[1] || m[2])) {
    if (!m[1]) {
      const suffix = Number(m[2]);
      if (Number.isSafeInteger(suffix) && suffix > 0) { start = Math.max(0, bytes.length - suffix); end = bytes.length - 1; }
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
    }
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || start >= bytes.length || end < start) {
    res.set("Content-Range", "bytes */" + bytes.length);
    res.status(416).end();
    return;
  }
  const chunk = bytes.subarray(start, end + 1);
  res.set("Content-Range", "bytes " + start + "-" + end + "/" + bytes.length);
  res.set("Content-Length", String(chunk.length));
  res.status(206).end(chunk);
}
