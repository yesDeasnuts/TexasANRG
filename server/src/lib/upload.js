import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { UPLOAD_DIR } from '../db.js';

const MAX_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 2 * 1024 * 1024); // 2 MB
const ALLOWED = new Set(['image/png', 'image/webp', 'image/svg+xml', 'image/jpeg']);
const EXT = {
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/jpeg': '.jpg',
};

/** Memory storage so we can validate + optimise before anything hits disk. */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      return cb(new Error('Unsupported image type. Use PNG, WebP, SVG or JPEG.'));
    }
    cb(null, true);
  },
});

let sharp = null;
try {
  ({ default: sharp } = await import('sharp'));
} catch {
  // sharp is optional — without it we still store the validated original.
}

/**
 * Persists an uploaded image into uploads/<folder>/ and returns its public URL.
 * Raster images are normalised to a 512x512 transparent-safe WebP so the UI can
 * render every badge and award at a consistent size. SVG is stored as-is.
 */
export async function saveImage(file, folder) {
  const dir = path.join(UPLOAD_DIR, folder);
  fs.mkdirSync(dir, { recursive: true });
  const id = crypto.randomBytes(8).toString('hex');

  if (file.mimetype === 'image/svg+xml' || !sharp) {
    const filename = `${id}${EXT[file.mimetype] || '.png'}`;
    fs.writeFileSync(path.join(dir, filename), file.buffer);
    return `/uploads/${folder}/${filename}`;
  }

  const filename = `${id}.webp`;
  await sharp(file.buffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90 })
    .toFile(path.join(dir, filename));
  return `/uploads/${folder}/${filename}`;
}

export const uploadLimits = { maxBytes: MAX_BYTES, allowed: [...ALLOWED] };
