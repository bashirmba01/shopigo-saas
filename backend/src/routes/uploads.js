// Image uploads for product photos.
// POST /api/uploads — JWT required (requireAuth + requireTenant).
// Accepts one image (field "image"): JPEG/PNG/WebP, <= 2MB.
// Stores under backend/uploads/ with a uuid filename + original extension,
// served as static files at /uploads/<file>. Returns { url: "/uploads/<file>" }.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = ALLOWED.get(file.mimetype) || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.has(file.mimetype)) return cb(null, true);
    const err = new Error('Only JPEG, PNG or WebP images are allowed');
    err.status = 400;
    cb(err);
  },
});

const router = newRouter();
router.use(requireAuth, requireTenant);

// POST /api/uploads
router.post('/', (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image must be 2MB or smaller' });
      }
      return res.status(err.status || 400).json({ error: err.message || 'Upload failed' });
    }
    if (!req.file) return res.status(400).json({ error: 'No image provided' });
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

export default router;
