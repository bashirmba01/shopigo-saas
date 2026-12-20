// Counter PIN format: 4–6 digits (matches the PIN-login keypad).
export function validPinFormat(pin) {
  return /^\d{4,6}$/.test(String(pin ?? ''));
}

// ---- SaaS-compatible credential hashes (v2) ----
// The web app's offline user store hashes PINs/passwords with salted
// SHA-256 (frontend/src/utils/userPin.js) and those hashes are what
// cloud sync carries. The backend's primary store is bcrypt, which
// cannot be converted. To make credentials work on BOTH surfaces, the
// backend additionally maintains v2 hashes in the web format:
//   pin_hash_v2      = sha256hex(lower(username) + ':' + pin)
//   password_hash_v2 = sha256hex(salt + ':' + password), salt hex 16B
// They are written whenever a PIN/password is set locally (plaintext is
// available then) and backfilled opportunistically on successful
// bcrypt logins. Verification rule: when a v2 hash exists it is
// authoritative (a password changed on the web must not leave the old
// bcrypt hash valid); otherwise bcrypt decides.
import crypto from 'node:crypto';

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

export function pinHashV2(username, pin) {
  return sha256Hex(`${String(username || '').trim().toLowerCase()}:${String(pin ?? '')}`);
}

export function newPasswordSaltV2() {
  return crypto.randomBytes(16).toString('hex');
}

export function passwordHashV2(password, salt) {
  return sha256Hex(`${String(salt || '')}:${String(password ?? '')}`);
}

export function makePasswordHashV2(password) {
  const password_salt_v2 = newPasswordSaltV2();
  return { password_hash_v2: passwordHashV2(password, password_salt_v2), password_salt_v2 };
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyPinV2(username, pin, pinHashV2Value) {
  if (!pinHashV2Value) return false;
  return timingSafeEqualStr(pinHashV2(username, pin), pinHashV2Value);
}

export function verifyPasswordV2(password, row) {
  if (!row?.password_hash_v2) return false;
  return timingSafeEqualStr(passwordHashV2(password, row.password_salt_v2 || ''), row.password_hash_v2);
}
