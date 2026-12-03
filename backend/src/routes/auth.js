// POST /api/auth/login  ·  POST /api/auth/change-password  ·  POST /api/auth/pin-login
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { signToken, requireAuth, requireTenant } from '../auth.js';
// installer license — login gating applies ONLY when MODE=installer
// (isInstaller() guards everything; SaaS mode is a no-op).
import { isInstaller, checkLicense, touchLicenseCheck } from './license.js';

const router = newRouter();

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
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const r = await query(
    `SELECT u.id, u.username, u.password_hash, u.role, u.phone, u.assigned_route, u.vehicle_no, u.vehicle_type, u.is_active, u.tenant_id, u.branch_id,
            t.status AS tenant_status
     FROM users u JOIN tenants t ON t.id = u.tenant_id
     WHERE u.username = $1`,
    [String(username).trim()]
  );
  const user = r.rows[0];
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const ok = bcrypt.compareSync(String(password), user.password_hash);
  if (!ok) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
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

router.post('/change-password', requireAuth, requireTenant, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  const r = await query('SELECT password_hash FROM users WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, req.user.id]);
  const user = r.rows[0];
  if (!user || !bcrypt.compareSync(String(oldPassword), user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  const hash = bcrypt.hashSync(String(newPassword), 10);
  await query('UPDATE users SET password_hash = $1 WHERE tenant_id = $2 AND id = $3', [hash, req.user.tenantId, req.user.id]);
  res.json({ ok: true });
});

// POST /api/auth/pin-login {pin, tenant_id?} — PIN login for employees
// (and users with a PIN). The minted token always carries tenant_id, so the
// login is tenant-aware. Passing tenant_id scopes the PIN search to that
// tenant (recommended); without it, all tenants are scanned and the token
// takes the tenant of the matching row.
router.post('/pin-login', async (req, res) => {
  const { pin, tenant_id } = req.body || {};
  if (pin === undefined || pin === null || String(pin) === '') {
    return res.status(401).json({ error: 'Invalid PIN' });
  }
  const p = String(pin);
  const scoped = tenant_id !== undefined && tenant_id !== null && tenant_id !== ''
    ? 'AND tenant_id = $1' : '';

  const usersR = await query(
    `SELECT id, username, role, pin_hash, tenant_id, branch_id FROM users
     WHERE pin_hash IS NOT NULL AND is_active = true ${scoped}`,
    scoped ? [Number(tenant_id)] : []
  );
  for (const u of usersR.rows) {
    if (bcrypt.compareSync(p, u.pin_hash)) {
      const t = await query('SELECT status FROM tenants WHERE id = $1', [u.tenant_id]);
      if (t.rows[0] && t.rows[0].status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended. Contact support.', suspended: true });
      }
      // installer license: blocked box refuses new logins (SaaS: no-op)
      if (!(await enforceInstallerLicense(res))) return;
      const token = signToken({ id: u.id, username: u.username, role: u.role, kind: 'user', tenant_id: u.tenant_id, branch_id: u.branch_id });
      return res.json({ token, user: { id: u.id, username: u.username, role: u.role, tenant_id: u.tenant_id } });
    }
  }

  const empR = await query(
    `SELECT id, name, role, pin_hash, tenant_id, branch_id FROM employees
     WHERE pin_hash IS NOT NULL AND is_active = true ${scoped}`,
    scoped ? [Number(tenant_id)] : []
  );
  for (const e of empR.rows) {
    if (bcrypt.compareSync(p, e.pin_hash)) {
      const t = await query('SELECT status FROM tenants WHERE id = $1', [e.tenant_id]);
      if (t.rows[0] && t.rows[0].status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended. Contact support.', suspended: true });
      }
      // installer license: blocked box refuses new logins (SaaS: no-op)
      if (!(await enforceInstallerLicense(res))) return;
      const token = signToken({ id: e.id, username: e.name, role: e.role, kind: 'employee', tenant_id: e.tenant_id, branch_id: e.branch_id });
      return res.json({ token, user: { id: e.id, username: e.name, role: e.role, tenant_id: e.tenant_id } });
    }
  }

  return res.status(401).json({ error: 'Invalid PIN' });
});

export default router;
