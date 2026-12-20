// POST /api/auth/login  ·  POST /api/auth/change-password
// POST /api/auth/pin-login  ·  POST /api/auth/manager-approve
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { signToken, signManagerApproval, requireAuth, requireTenant } from '../auth.js';
// installer license — login gating applies ONLY when MODE=installer
// (isInstaller() guards everything; SaaS mode is a no-op).
import { isInstaller, checkLicense, touchLicenseCheck } from './license.js';
import { verifyPinV2, verifyPasswordV2, pinHashV2, makePasswordHashV2 } from '../pinUtil.js';

const router = newRouter();

// --- Brute-force protection -------------------------------------------------
// IP rate limits (express-rate-limit) plus per-account lockouts. Lockout
// state is in-memory: correct for the single-instance Railway deployment;
// move to Redis/DB if the API ever scales horizontally.
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
const failureState = new Map(); // key -> {count, lockedUntil}

export function lockoutKey(scope, id) {
  return `${scope}:${String(id || '').toLowerCase()}`;
}

export function isLockedOut(key) {
  const s = failureState.get(key);
  return !!(s && s.lockedUntil && s.lockedUntil > Date.now());
}

export function recordFailure(key) {
  const s = failureState.get(key) || { count: 0, lockedUntil: 0 };
  s.count += 1;
  if (s.count >= MAX_FAILURES) {
    s.lockedUntil = Date.now() + LOCKOUT_MS;
    s.count = 0;
  }
  failureState.set(key, s);
}

export function clearFailures(key) {
  failureState.delete(key);
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts — try again later' },
});

const pinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many PIN attempts — try again later' },
});

// Installer license gate: runs AFTER credential validation but BEFORE the
// token is minted. Returns true when login may proceed; writes the 403
// itself and returns false when the box's license blocks logins.
async function enforceInstallerLicense(res) {
  if (!isInstaller()) return true;
  const c = await checkLicense();
  if (!c.ok) {
    res.status(403).json({
      error: 'License expired — contact support',
      license_expired: true,
      reason: c.reason,
    });
    return false;
  }
  touchLicenseCheck().catch(() => {});
  return true;
}

// Login is username + password. Usernames are GLOBALLY unique (UNIQUE on
// users.username), so no tenant is needed up front — the minted token carries
// the user's tenant_id.
router.post('/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const lockKey = lockoutKey('login', username);
  if (isLockedOut(lockKey)) {
    return res.status(429).json({ error: 'Too many failed attempts — account temporarily locked. Try again in 15 minutes.' });
  }
  const r = await query(
    `SELECT u.id, u.username, u.password_hash, u.password_hash_v2, u.password_salt_v2, u.role, u.phone, u.assigned_route, u.vehicle_no, u.vehicle_type, u.is_active, u.tenant_id, u.branch_id,
            t.status AS tenant_status
     FROM users u JOIN tenants t ON t.id = u.tenant_id
     WHERE LOWER(u.username) = LOWER($1)`,
    [String(username).trim()]
  );
  const user = r.rows[0];
  if (!user || !user.is_active) {
    // Spend the same bcrypt time as a real comparison so response
    // timing does not reveal whether the username exists.
    await bcrypt.compare(String(password), '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
    recordFailure(lockKey);
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  // v2 (cloud-synced) hash is authoritative when present: a password
  // changed on the web must not leave the stale bcrypt hash valid.
  const ok = user.password_hash_v2
    ? verifyPasswordV2(String(password), user)
    : await bcrypt.compare(String(password), user.password_hash);
  if (!ok) {
    recordFailure(lockKey);
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  if (!user.password_hash_v2) {
    // Backfill the cloud-syncable hash now that plaintext is proven.
    const v2 = makePasswordHashV2(String(password));
    await query('UPDATE users SET password_hash_v2 = $1, password_salt_v2 = $2 WHERE id = $3', [v2.password_hash_v2, v2.password_salt_v2, user.id]).catch(() => {});
  }
  clearFailures(lockKey);
  if (user.tenant_status === 'suspended') {
    return res.status(403).json({ error: 'Tenant account is suspended. Contact support.', suspended: true });
  }
  // installer license: blocked box refuses new logins (SaaS: no-op)
  if (!(await enforceInstallerLicense(res))) return;
  const token = signToken({
    id: user.id, username: user.username, role: user.role, kind: 'user',
    tenant_id: user.tenant_id, branch_id: user.branch_id,
  });
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      phone: user.phone || null,
      assigned_route: user.assigned_route || null,
      vehicle_no: user.vehicle_no || null,
      vehicle_type: user.vehicle_type || null,
      tenant_id: user.tenant_id,
      branch_id: user.branch_id,
    },
  });
});

router.post('/change-password', loginLimiter, requireAuth, requireTenant, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }
  if (String(newPassword) === String(oldPassword)) {
    return res.status(400).json({ error: 'New password must be different from the current password' });
  }
  const r = await query('SELECT password_hash, password_hash_v2, password_salt_v2 FROM users WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, req.user.id]);
  const user = r.rows[0];
  const currentOk = user && (user.password_hash_v2
    ? verifyPasswordV2(String(oldPassword), user)
    : await bcrypt.compare(String(oldPassword), user.password_hash));
  if (!currentOk) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  const hash = await bcrypt.hash(String(newPassword), 10);
  const v2 = makePasswordHashV2(String(newPassword));
  await query('UPDATE users SET password_hash = $1, password_hash_v2 = $2, password_salt_v2 = $3 WHERE tenant_id = $4 AND id = $5', [hash, v2.password_hash_v2, v2.password_salt_v2, req.user.tenantId, req.user.id]);
  res.json({ ok: true });
});

// Resolve the tenant scope for PIN-based auth. SaaS requires an explicit
// tenant_id (a PIN alone must never scan every tenant); installer boxes
// hold exactly one tenant, so the scope is that tenant.
async function resolvePinTenantId(req) {
  const raw = (req.body || {}).tenant_id;
  if (raw !== undefined && raw !== null && raw !== '') {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  if (isInstaller()) {
    const r = await query('SELECT id FROM tenants ORDER BY id ASC LIMIT 1');
    return r.rows[0] ? r.rows[0].id : null;
  }
  return null;
}

// POST /api/auth/pin-login {pin, tenant_id} — PIN login for employees
// (and users with a PIN), always scoped to one tenant.
router.post('/pin-login', pinLimiter, async (req, res) => {
  const { pin } = req.body || {};
  if (pin === undefined || pin === null || String(pin) === '') {
    return res.status(401).json({ error: 'Invalid PIN' });
  }
  const tenantId = await resolvePinTenantId(req);
  if (tenantId == null) {
    return res.status(400).json({ error: 'tenant_id is required for PIN login' });
  }
  const lockKey = lockoutKey('pin', `${tenantId}:${req.ip || ''}`);
  if (isLockedOut(lockKey)) {
    return res.status(429).json({ error: 'Too many failed PIN attempts — try again in 15 minutes.' });
  }
  const p = String(pin);

  // Deterministic identity resolution: lowest id wins when two people
  // share a PIN (admins should keep PINs unique per person).
  const usersR = await query(
    `SELECT id, username, role, pin_hash, pin_hash_v2, tenant_id, branch_id FROM users
     WHERE (pin_hash IS NOT NULL OR pin_hash_v2 IS NOT NULL) AND is_active = true AND tenant_id = $1
     ORDER BY id ASC`,
    [tenantId]
  );
  for (const u of usersR.rows) {
    // v2 (cloud-synced) PIN hash is authoritative when present.
    const pinOk = u.pin_hash_v2 ? verifyPinV2(u.username, p, u.pin_hash_v2) : (u.pin_hash ? await bcrypt.compare(p, u.pin_hash) : false);
    if (pinOk) {
      if (!u.pin_hash_v2) {
        await query('UPDATE users SET pin_hash_v2 = $1 WHERE id = $2', [pinHashV2(u.username, p), u.id]).catch(() => {});
      }
      clearFailures(lockKey);
      const t = await query('SELECT status FROM tenants WHERE id = $1', [u.tenant_id]);
      if (t.rows[0] && t.rows[0].status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended. Contact support.', suspended: true });
      }
      if (!(await enforceInstallerLicense(res))) return;
      const token = signToken({ id: u.id, username: u.username, role: u.role, kind: 'user', tenant_id: u.tenant_id, branch_id: u.branch_id });
      return res.json({ token, user: { id: u.id, username: u.username, role: u.role, tenant_id: u.tenant_id } });
    }
  }

  const empR = await query(
    `SELECT id, name, role, pin_hash, tenant_id, branch_id FROM employees
     WHERE pin_hash IS NOT NULL AND is_active = true AND tenant_id = $1
     ORDER BY id ASC`,
    [tenantId]
  );
  for (const e of empR.rows) {
    if (await bcrypt.compare(p, e.pin_hash)) {
      clearFailures(lockKey);
      const t = await query('SELECT status FROM tenants WHERE id = $1', [e.tenant_id]);
      if (t.rows[0] && t.rows[0].status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended. Contact support.', suspended: true });
      }
      if (!(await enforceInstallerLicense(res))) return;
      const token = signToken({ id: e.id, username: e.name, role: e.role, kind: 'employee', tenant_id: e.tenant_id, branch_id: e.branch_id });
      return res.json({ token, user: { id: e.id, username: e.name, role: e.role, tenant_id: e.tenant_id } });
    }
  }

  recordFailure(lockKey);
  return res.status(401).json({ error: 'Invalid PIN' });
});

// POST /api/auth/manager-approve {pin} — server-verified manager approval
// for restricted POS actions (big discounts, rate overrides, cart void).
// The PIN is checked against admin/manager PIN hashes in the caller's
// tenant; success mints a 5-minute approval token the sale endpoints
// accept. There are no client-side or hardcoded PINs.
router.post('/manager-approve', pinLimiter, requireAuth, requireTenant, async (req, res) => {
  const { pin } = req.body || {};
  if (pin === undefined || pin === null || String(pin) === '') {
    return res.status(401).json({ error: 'Invalid PIN' });
  }
  const tenantId = req.user.tenantId;
  const lockKey = lockoutKey('manager-pin', `${tenantId}:${req.user.id}`);
  if (isLockedOut(lockKey)) {
    return res.status(429).json({ error: 'Too many failed PIN attempts — try again in 15 minutes.' });
  }
  const p = String(pin);

  const candidates = [];
  const usersR = await query(
    `SELECT id, username, role, pin_hash, pin_hash_v2 FROM users
     WHERE (pin_hash IS NOT NULL OR pin_hash_v2 IS NOT NULL) AND is_active = true AND tenant_id = $1 AND role IN ('admin', 'manager')`,
    [tenantId]
  );
  for (const u of usersR.rows) candidates.push({ id: u.id, username: u.username, role: u.role, pin_hash: u.pin_hash, pin_hash_v2: u.pin_hash_v2 });
  const empR = await query(
    `SELECT id, name, role, pin_hash FROM employees
     WHERE pin_hash IS NOT NULL AND is_active = true AND tenant_id = $1 AND role IN ('admin', 'manager')`,
    [tenantId]
  );
  for (const e of empR.rows) candidates.push({ id: e.id, username: e.name, role: e.role, pin_hash: e.pin_hash });

  for (const c of candidates) {
    const pinOk = c.pin_hash_v2 ? verifyPinV2(c.username, p, c.pin_hash_v2) : (c.pin_hash ? await bcrypt.compare(p, c.pin_hash) : false);
    if (pinOk) {
      clearFailures(lockKey);
      const approvalToken = signManagerApproval({ tenantId, approverId: c.id, approverRole: c.role });
      return res.json({ ok: true, approval_token: approvalToken, approver: c.username, approver_role: c.role });
    }
  }

  recordFailure(lockKey);
  return res.status(401).json({ error: 'Invalid PIN' });
});

export default router;
