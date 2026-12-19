// Khata proof attachments (cheque / bill / receipt photos on ledger entries).
// A proof_url is only ever one of:
//   - a server-stored proof: /api/uploads/proof/<uuid>.<jpg|png|webp|pdf>
//     (uploaded via POST /api/uploads/proof, served tenant-scoped), or
//   - a compressed inline image data URL (static SaaS hosting fallback,
//     same pattern as product images), length-capped so the ledger row
//     cannot be used as bulk storage.
// Anything else (arbitrary http URLs, javascript:, path traversal) is rejected.

export const PROOF_TYPES = ['cheque', 'bill', 'receipt', 'other'];

const SERVER_PROOF_RE = /^\/api\/uploads\/proof\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;
const DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
// ~1.1MB of base64 ≈ 800KB image — frontend compresses before sending.
export const MAX_DATA_URL_CHARS = 1_500_000;

export function validateProofUrl(url) {
  if (url === undefined || url === null || url === '') return { ok: true, url: null };
  if (typeof url !== 'string') return { ok: false, error: 'proof_url must be a string' };
  const u = url.trim();
  if (SERVER_PROOF_RE.test(u)) return { ok: true, url: u };
  if (DATA_IMAGE_RE.test(u)) {
    if (u.length > MAX_DATA_URL_CHARS) return { ok: false, error: 'Proof image is too large' };
    return { ok: true, url: u };
  }
  return { ok: false, error: 'Invalid proof_url' };
}

export function validateProofType(type) {
  if (type === undefined || type === null || type === '') return { ok: true, type: null };
  const t = String(type).toLowerCase();
  if (!PROOF_TYPES.includes(t)) return { ok: false, error: `proof_type must be one of: ${PROOF_TYPES.join(', ')}` };
  return { ok: true, type: t };
}
