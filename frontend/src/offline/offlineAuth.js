// Offline login verifier.
//
// Offline login must never accept hardcoded or guessable credentials.
// Instead, every successful ONLINE login (backend JWT or cloud tenant
// verification) provisions a per-user offline verifier: a random salt +
// SHA-256(salt + password) + the server-returned profile. Offline login
// then checks the typed password against that hash, with lockout after
// repeated failures and a 7-day expiry. Plaintext passwords are never
// stored anywhere.

const VERIFIER_KEY = 'shopigo_offline_verifier';
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const VERIFIER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function readVerifier() {
  try {
    return JSON.parse(localStorage.getItem(VERIFIER_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeVerifier(v) {
  try {
    if (v) localStorage.setItem(VERIFIER_KEY, JSON.stringify(v));
    else localStorage.removeItem(VERIFIER_KEY);
  } catch {
    /* noop */
  }
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Constant-time-ish comparison for hex strings of equal length.
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Called after a successful online/cloud login. Stores only a salted hash.
export async function provisionOfflineVerifier(username, password, profile) {
  const u = String(username || '').trim().toLowerCase();
  if (!u || !password || !profile) return;
  const salt = randomSalt();
  const hash = await sha256Hex(`${salt}:${password}`);
  writeVerifier({
    username: u,
    salt,
    hash,
    profile,
    provisionedAt: Date.now(),
    expiresAt: Date.now() + VERIFIER_TTL_MS,
    attempts: 0,
    lockedUntil: 0,
  });
}

export function clearOfflineVerifier() {
  writeVerifier(null);
}

// Verify an offline login attempt. Returns the stored profile on success,
// or throws {status:401|429} — fail closed on every other outcome.
export async function verifyOfflineLogin(username, password) {
  const v = readVerifier();
  const fail = (status, message) => {
    const e = new Error(message);
    e.status = status;
    throw e;
  };
  if (!v || !v.hash || !v.salt) fail(401, 'Invalid username or password');
  if (Date.now() > (v.expiresAt || 0)) {
    writeVerifier(null);
    fail(401, 'Offline login expired — connect to the internet and sign in again');
  }
  if (v.lockedUntil && v.lockedUntil > Date.now()) {
    fail(429, 'Too many failed attempts — try again in 15 minutes');
  }
  const u = String(username || '').trim().toLowerCase();
  const hash = await sha256Hex(`${v.salt}:${String(password || '')}`);
  if (u !== v.username || !safeEqual(hash, v.hash)) {
    v.attempts = (v.attempts || 0) + 1;
    if (v.attempts >= MAX_ATTEMPTS) {
      v.lockedUntil = Date.now() + LOCKOUT_MS;
      v.attempts = 0;
    }
    writeVerifier(v);
    fail(401, 'Invalid username or password');
  }
  v.attempts = 0;
  v.lockedUntil = 0;
  writeVerifier(v);
  return v.profile;
}
