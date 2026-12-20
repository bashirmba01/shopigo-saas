// License key cryptography — Ed25519 signed keys (v2), verify-only here.
//
// WHY: the old MBA key scheme signed with a salt string literal in this
// public repo and a custom hash truncated to 24 bits — anyone could mint
// lifetime keys. V2 keys are Ed25519 signatures over a JSON payload:
//
//   MBA2.<base64url(payloadJSON)>.<base64url(signature)>
//   payload = { v:2, code:'GRO', exp: 2147483647 (unix days) | null,
//               counters: 3, hwid: 'ABCD1234', iat: <unix seconds> }
//
// The PRIVATE key never ships with the app. The vendor signs keys on their
// own machine/server with scripts/sign-license.mjs (private key via env or
// file path argument). The app only VERIFIES. The production Ed25519
// public key is baked in below (owner keypair generated 2026-12-20; the
// private key is held offline by the owner and is NOT in this repo), so
// MBA2 activation works out of the box on installer builds. Env
// LICENSE_PUBLIC_KEY (PEM) still overrides the baked key — that is the
// rotation path: generate a fresh keypair, set the env on the server /
// ship a build with the new baked key, reissue customer keys.
//
// Legacy MBA-XXXX keys (old scheme) verify ONLY when the owner explicitly
// sets ALLOW_LEGACY_LICENSE_KEYS=1 (migration grace for existing
// customers). The old salt below exists solely for that legacy path —
// treat every key minted under it as compromised and reissue MBA2 keys.
import crypto from 'node:crypto';

export const CODE_TO_PACK = {
  CHK: 'chakki',
  SCH: 'school',
  MAD: 'madrasa',
  PHM: 'pharmacy',
  GAR: 'garments',
  GRO: 'grocery',
  RET: 'retail',
  RES: 'restaurant',
  HOT: 'hotel',
  SRV: 'services',
  SHP: 'shopigo',
  HOS: 'hospitality',
  ALL: 'all',
};

function b64urlDecode(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// Production MBA2 verification key (Ed25519, SPKI PEM). Public keys are
// safe to ship — this only lets the app verify signatures; minting keys
// still requires the owner's offline private key.
// SHA-256 fingerprint of the SPKI DER: 83ce8227756cbe83…
export const BAKED_LICENSE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAvynI4L7ku/4gTD5K/H0n2YfZ4fWuWoeMs5xsESTJeZI=
-----END PUBLIC KEY-----
`;

export function licensePublicKey() {
  // Env dashboards (Render/Railway/Cloudflare) often store PEMs with
  // literal "\n" escapes instead of real newlines — normalize before
  // use, or crypto.createPublicKey rejects a perfectly valid key.
  const pem = String(process.env.LICENSE_PUBLIC_KEY || '').replace(/\\n/g, '\n');
  if (pem.includes('BEGIN PUBLIC KEY')) return pem;
  return BAKED_LICENSE_PUBLIC_KEY;
}

// Canonical machine HWID: last 8 alphanumerics, uppercased.
export function cleanHwid(deviceId) {
  return String(deviceId || '').replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();
}

// License `exp` is a unix-day number (signer: today + days). The key is
// valid THROUGH that day, so the expiry instant is the end of the exp
// day (UTC) — not its first millisecond.
export function expiryEndOfDay(days) {
  return new Date((Number(days) + 1) * 86400000 - 1000).toISOString();
}

// Verify an MBA2 key. Returns {ok, payload} or {ok:false, reason}.
export function verifyLicenseKeyV2(key, deviceId) {
  const parts = String(key || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'MBA2') return { ok: false, reason: 'invalid_format' };
  const pem = licensePublicKey();
  if (!pem) return { ok: false, reason: 'public_key_not_configured' };

  let payload;
  try {
    payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  } catch {
    return { ok: false, reason: 'invalid_format' };
  }
  if (!payload || payload.v !== 2 || !CODE_TO_PACK[String(payload.code || '').toUpperCase()]) {
    return { ok: false, reason: 'invalid_format' };
  }

  let sigOk = false;
  try {
    sigOk = crypto.verify(
      null,
      Buffer.from(parts[1], 'utf8'),
      crypto.createPublicKey(pem),
      b64urlDecode(parts[2])
    );
  } catch {
    sigOk = false;
  }
  if (!sigOk) return { ok: false, reason: 'invalid_signature' };

  const cleanDeviceId = cleanHwid(deviceId);
  const hwid = String(payload.hwid || '').toUpperCase();
  // A HWID-locked key must fail closed: an empty/garbage device id is a
  // mismatch, never a bypass.
  if (hwid && hwid !== cleanDeviceId) {
    return { ok: false, reason: 'hwid_mismatch', expected_hwid: hwid, machine_hwid: cleanDeviceId };
  }

  let expiresAt = null;
  if (payload.exp !== null && payload.exp !== undefined) {
    const days = Number(payload.exp);
    if (!Number.isFinite(days)) return { ok: false, reason: 'invalid_format' };
    expiresAt = expiryEndOfDay(days);
    if (Date.now() > new Date(expiresAt).getTime()) {
      // Carry the signed payload facts so the activation route can still
      // honor the post-expiry grace window for this exact key.
      return {
        ok: false,
        reason: 'expired',
        expires_at: expiresAt,
        pack: CODE_TO_PACK[String(payload.code).toUpperCase()],
        product_code: String(payload.code).toUpperCase(),
        counters: Math.max(1, Math.min(255, Number(payload.counters) || 3)),
      };
    }
  }

  return {
    ok: true,
    pack: CODE_TO_PACK[String(payload.code).toUpperCase()],
    product_code: String(payload.code).toUpperCase(),
    expires_at: expiresAt,
    counters: Math.max(1, Math.min(255, Number(payload.counters) || 3)),
  };
}

export function isV2Key(key) {
  return String(key || '').trim().startsWith('MBA2.');
}

// --- Legacy MBA-XXXX scheme (compromised; grace only) ---------------------

const LEGACY_SALT = 'MBA_SEC_2026_MASTER_SALT_9874';

export function legacyEnabled() {
  return process.env.ALLOW_LEGACY_LICENSE_KEYS === '1';
}

function legacySignature(productCode, expHex, limitsHex, hwidHex) {
  const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${hwidHex.toUpperCase()}|${LEGACY_SALT}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

// Verify a legacy MBA-CODE-EXP-LIMITS-HWID-SIG key. Caller MUST check
// legacyEnabled() first.
export function verifyLegacyKey(key, deviceId) {
  const parts = String(key || '').trim().split('-');
  if (parts.length !== 6 || parts[0].toUpperCase() !== 'MBA') return { ok: false, reason: 'invalid_format' };
  const [, prodCodeRaw, expHexRaw, limitsHexRaw, hwidRaw, sigRaw] = parts;
  const prodCode = prodCodeRaw.toUpperCase();
  const expHex = expHexRaw.toUpperCase();
  const limitsHex = limitsHexRaw.toUpperCase();
  const hwid = hwidRaw.toUpperCase();
  if (sigRaw.toUpperCase() !== legacySignature(prodCode, expHex, limitsHex, hwid)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  const cleanDeviceId = cleanHwid(deviceId);
  if (hwid !== cleanDeviceId) {
    return { ok: false, reason: 'hwid_mismatch', expected_hwid: hwid, machine_hwid: cleanDeviceId };
  }
  const limitsVal = parseInt(limitsHex, 16) || 0;
  let expiresAt = null;
  if (expHex !== 'FFFF') {
    const days = parseInt(expHex, 16);
    if (!Number.isNaN(days)) {
      expiresAt = expiryEndOfDay(days);
      if (Date.now() > new Date(expiresAt).getTime()) {
        return {
          ok: false,
          reason: 'expired',
          expires_at: expiresAt,
          pack: CODE_TO_PACK[prodCode] || 'retail',
          product_code: prodCode,
          counters: (limitsVal & 0xff) || 3,
          legacy: true,
        };
      }
    }
  }
  return {
    ok: true,
    pack: CODE_TO_PACK[prodCode] || 'retail',
    product_code: prodCode,
    expires_at: expiresAt,
    counters: (limitsVal & 0xff) || 3,
    legacy: true,
  };
}

// Keys are stored hashed (never raw) in the licenses table.
export function licenseKeyHash(key) {
  return crypto.createHash('sha256').update(String(key || '').trim()).digest('hex');
}

export function maskLicenseKey(key) {
  const k = String(key || '');
  if (k.length <= 8) return '****';
  return `${k.slice(0, 4)}${'*'.repeat(Math.max(4, k.length - 8))}${k.slice(-4)}`;
}
