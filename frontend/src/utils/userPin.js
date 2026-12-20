// Counter-PIN helpers shared by the offline (Dexie) user store.
//
// The offline fallback keeps users in IndexedDB. PINs are never stored in
// plaintext: only a salted SHA-256 hash (salt = username) is kept, and the
// public shape returned to the UI exposes `has_pin` only — mirroring the
// backend API (backend/src/routes/users.js publicUser).

export function validPinFormat(pin) {
  return /^\d{4,6}$/.test(String(pin ?? ''));
}

export async function hashPin(username, pin) {
  const text = `${String(username || '').trim().toLowerCase()}:${String(pin ?? '')}`;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// UI-facing user shape: secrets stripped, has_pin boolean only.
export function publicFallbackUser(row) {
  if (!row) return null;
  const { pin, pin_hash, password, password_hash, password_salt, ...rest } = row;
  return { ...rest, has_pin: Boolean(pin_hash || pin), has_password: Boolean(password_hash) };
}

// ---- Password hashes for the offline user store ----
//
// Seed rows (admin/cashier) are created WITHOUT a password: there is no
// default/guessable credential anywhere in Shopigo (Round 7 removed
// backdoors; backend seed uses env/random passwords). A seed row gains a
// salted password_hash only when a real credential is proven — a
// successful cloud tenant login (or offline-verifier login) provisions
// the hash from the typed password, so later offline/fallback password
// logins verify against db.users. User-changed passwords (Settings user
// edit) set the hash directly and are never overwritten by provisioning.

export const SEED_USERNAMES = new Set(['admin', 'cashier']);

export function newPasswordSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password, salt) {
  const text = `${String(salt || '')}:${String(password ?? '')}`;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function makePasswordHash(password) {
  const password_salt = newPasswordSalt();
  return { password_hash: await hashPassword(password, password_salt), password_salt };
}

export async function verifyFallbackPassword(row, password) {
  if (!row || row.is_active === false || !row.password_hash) return false;
  const candidate = await hashPassword(password, row.password_salt || '');
  if (candidate.length !== row.password_hash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) diff |= candidate.charCodeAt(i) ^ row.password_hash.charCodeAt(i);
  return diff === 0;
}

// Provisioning decision: only seed usernames, only when no hash exists yet
// (a user-changed password is never overwritten by a later login).
export function shouldProvisionSeedPassword(row, username) {
  const u = String(username || '').trim().toLowerCase();
  return Boolean(row) && SEED_USERNAMES.has(u) && !row.password_hash;
}

// Merge an update body into an existing fallback user row.
// pinHash semantics: undefined = keep current PIN, null = clear PIN,
// string = set new PIN hash. passwordHash semantics: undefined = keep
// current password hash, null = clear, {password_hash,password_salt} =
// set. Plaintext passwords/PINs are never persisted.
export function mergeFallbackUser(existing, body, pinHash, passwordHash) {
  const base = existing || {};
  const merged = { ...base };
  for (const key of ['username', 'role', 'phone', 'assigned_route', 'vehicle_no', 'vehicle_type', 'branch_id', 'is_active']) {
    if (body && body[key] !== undefined) merged[key] = body[key];
  }
  if (pinHash !== undefined) {
    if (pinHash) merged.pin_hash = pinHash;
    else delete merged.pin_hash;
    delete merged.pin; // legacy plaintext never survives an update
  }
  if (passwordHash !== undefined) {
    if (passwordHash && passwordHash.password_hash) {
      merged.password_hash = passwordHash.password_hash;
      merged.password_salt = passwordHash.password_salt || '';
    } else {
      delete merged.password_hash;
      delete merged.password_salt;
    }
  }
  delete merged.password;
  return merged;
}

// Verify a typed PIN against a stored row. Supports legacy plaintext rows
// (pre-hash) so an old device still logs in once, then the caller upgrades
// the row to a hash.
export async function verifyFallbackPin(row, pin) {
  if (!row || row.is_active === false) return false;
  if (row.pin_hash) {
    return (await hashPin(row.username, pin)) === row.pin_hash;
  }
  if (row.pin) return String(row.pin) === String(pin ?? '');
  return false;
}
