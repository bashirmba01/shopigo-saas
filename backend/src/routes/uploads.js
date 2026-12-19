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

// Proof images render in <img> tags, which cannot send Authorization
// headers. For the proof GET only, accept the same JWT as ?t=<token> and
// hand it to the normal requireAuth verification unchanged.
router.use(requireAuth, requireTenant);

// ---- Khata proof uploads (cheque / bill photos) ---------------------------
// POST /api/uploads/proof — JPEG/PNG/WebP/PDF, <= 5MB. Stored under
// proofs-private/<tenantId>/<uuid>.<ext> — deliberately OUTSIDE UPLOAD_DIR,
// because UPLOAD_DIR is served publicly at /uploads for product images.
// Proofs are served ONLY through the tenant-checked GET below, so one shop
// can never read another shop's cheque photos by guessing URLs.
export const PROOF_DIR = path.join(__dirname, '..', '..', 'proofs-private');
fs.mkdirSync(PROOF_DIR, { recursive: true });

const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const PROOF_ALLOWED = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
]);
const PROOF_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

const proofStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(PROOF_DIR, String(req.user.tenantId));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = PROOF_ALLOWED.get(file.mimetype) || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const proofUpload = multer({
  storage: proofStorage,
  limits: { fileSize: PROOF_MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (PROOF_ALLOWED.has(file.mimetype)) return cb(null, true);
    const err = new Error('Only JPEG, PNG, WebP or PDF proof files are allowed');
    err.status = 400;
    cb(err);
  },
});

// POST /api/uploads/proof
router.post('/proof', (req, res) => {
  proofUpload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Proof file must be 5MB or smaller' });
      }
      return res.status(err.status || 400).json({ error: err.message || 'Upload failed' });
    }
    if (!req.file) return res.status(400).json({ error: 'No proof file provided' });
    res.status(201).json({ url: `/api/uploads/proof/${req.file.filename}` });
  });
});

// GET /api/uploads/proof/:file — tenant-scoped. <img> tags cannot send an
// Authorization header, so the JWT may also arrive as ?t=<token> (mapped to
// the header in index.js before the subscription gate, then verified here
// by the normal requireAuth + requireTenant chain).
router.get('/proof/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!PROOF_FILE_RE.test(file)) return res.status(400).json({ error: 'Invalid proof file' });
  const full = path.join(PROOF_DIR, String(req.user.tenantId), file);
  if (!full.startsWith(PROOF_DIR)) return res.status(400).json({ error: 'Invalid proof file' });
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Proof not found' });
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(full);
});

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
