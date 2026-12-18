import multer from "multer";
import { RequestHandler } from "express";
import { ApiError } from "../utils/ApiError";
import { Transform } from "node:stream";

// ===================================================
// ALLOWED MIME TYPES
// ===================================================

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const ALLOWED_VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/m4v",
]);

// ===================================================
// FILE FILTER
// ===================================================

const mediaFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  const mimetype = String(file.mimetype || "").toLowerCase();

  if (
    ALLOWED_IMAGE_MIME_TYPES.has(mimetype) ||
    ALLOWED_VIDEO_MIME_TYPES.has(mimetype)
  ) {
    cb(null, true);
    return;
  }

  cb(
    new Error(
      "Only image files or video wallpaper files are allowed. Supported images: JPG, PNG, WEBP, AVIF. Supported videos: MP4, WEBM, MOV, M4V."
    )
  );
};

// ===================================================
// MEMORY STORAGE FOR R2 / PROCESSING
// ===================================================

const memory = multer.memoryStorage();
const totals = new WeakMap<object, number>();
const storage: multer.StorageEngine = {
  _handleFile(req, file, cb) {
    const gate = new Transform({ transform(chunk: Buffer, _encoding, next) {
      const total = (totals.get(req) || 0) + chunk.length;
      totals.set(req, total);
      if (total > 120 * 1024 * 1024) return next(new multer.MulterError("LIMIT_FILE_SIZE", file.fieldname));
      next(null, chunk);
    } });
    // Drain the original stream after a bounded aggregate rejection.
    gate.on("error", () => { file.stream.unpipe(gate); file.stream.resume(); });
    const chunks: Buffer[] = [];
    let finished = false;
    const finish = (error?: Error, info?: Partial<Express.Multer.File>) => {
      if (finished) return;
      finished = true;
      cb(error, info);
    };
    gate.on("data", (chunk: Buffer) => chunks.push(chunk));
    gate.on("error", error => { chunks.length = 0; finish(error); });
    gate.on("end", () => { const buffer = Buffer.concat(chunks); finish(undefined, { buffer, size: buffer.length }); });
    file.stream.on("error", error => { gate.destroy(error); });
    file.stream.pipe(gate);
  },
  _removeFile: memory._removeFile.bind(memory),
};
let activeUploads = 0;
export const boundUpload: RequestHandler = (req, res, next) => {
  if (!req.is("multipart/form-data")) return next();
  if (activeUploads >= 1) return next(new ApiError(429, "Upload capacity reached. Try again shortly."));
  activeUploads++;
  let released = false;
  const release = () => { if (!released) { released = true; activeUploads--; } };
  res.once("finish", release);
  res.once("close", release);
  next();
};

// ===================================================
// EXPORT
// ===================================================

export const upload = multer({
  storage,

  fileFilter: mediaFilter,

  limits: {
    fileSize: 120 * 1024 * 1024,
    files: 8, fields: 40, fieldSize: 64 * 1024, parts: 48,
  },
});