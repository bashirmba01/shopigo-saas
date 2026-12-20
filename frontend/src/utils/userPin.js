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
  const { pin, pin_hash, password, password_hash, ...rest } = row;
  return { ...rest, has_pin: Boolean(pin_hash || pin) };
}

// Merge an update body into an existing fallback user row.
// pinHash semantics: undefined = keep current PIN, null = clear PIN,
// string = set new PIN hash. Passwords are never persisted here (offline
// password auth uses the salted verifier in offlineAuth.js).
export function mergeFallbackUser(existing, body, pinHash) {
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
  delete merged.password;
  delete merged.password_hash;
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
