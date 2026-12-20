// User management (admin only): list, create, update users.
import bcrypt from 'bcryptjs';
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { getPermissions, sanitizePermissionMatrix } from '../permissions.js';
import { logAudit } from '../audit.js';
import { validPinFormat, pinHashV2, makePasswordHashV2 } from '../pinUtil.js';

const router = newRouter();
router.use(requireAuth, requireTenant, requireRole('admin'));

const rolesRouter = newRouter();
rolesRouter.use(requireAuth, requireTenant);

const VALID_ROLES = ['admin', 'manager', 'cashier', 'chef', 'teacher', 'order_booker', 'distributor'];

// Matches POST /api/auth/change-password: admin-set passwords follow the
// same minimum as self-service ones.
export const MIN_PASSWORD_LENGTH = 8;

// True when applying {role, is_active} to targetId would leave the
// tenant with zero active admins (the tenant could never administer
// users/settings again). Pure: `users` is [{id, role, is_active}].
export function wouldRemoveLastAdmin(users, targetId, change = {}) {
  const target = (users || []).find((u) => String(u.id) === String(targetId));
  if (!target || target.role !== 'admin' || !target.is_active) return false;
  const demotes = change.role !== undefined && change.role !== 'admin';
  const deactivates = change.is_active !== undefined && !change.is_active;
  if (!demotes && !deactivates) return false;
  const activeAdmins = (users || []).filter((u) => u.role === 'admin' && u.is_active);
  return activeAdmins.length <= 1;
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    phone: row.phone || null,
    assigned_route: row.assigned_route || null,
    vehicle_no: row.vehicle_no || null,
    vehicle_type: row.vehicle_type || null,
    branch_id: row.branch_id,
    is_active: row.is_active ? 1 : 0,
    has_pin: !!row.pin_hash,
    created_at: row.created_at,
  };
}

async function resolveBranchId(tid, branchId, fallback) {
  if (branchId === undefined || branchId === null || branchId === '') return fallback ?? null;
  const r = await query('SELECT id FROM branches WHERE tenant_id = $1 AND id = $2', [tid, Number(branchId)]);
  if (!r.rows[0]) throw Object.assign(new Error(`Branch #${branchId} not found`), { status: 400 });
  return Number(branchId);
}

function isUniqueViolation(err) {
  return err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''));
}

// GET /api/users
router.get('/', async (req, res) => {
  const r = await query(
    'SELECT id, username, role, phone, assigned_route, vehicle_no, vehicle_type, branch_id, is_active, pin_hash, created_at FROM users WHERE tenant_id = $1 ORDER BY id',
    [req.user.tenantId]
  );
  res.json(r.rows.map(publicUser));
});

// POST /api/users {username, password, role, pin?, branch_id?, phone?, assigned_route?, vehicle_no?, vehicle_type?}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { username, password, role, pin, branch_id, phone, assigned_route, vehicle_no, vehicle_type } = req.body || {};
  if (!username || !String(username).trim()) return res.status(400).json({ error: 'username is required' });
  if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `password must be at least ${MIN_PASSWORD_LENGTH} characters` });
  }
  if (!VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
  }
  if (pin && !validPinFormat(pin)) {
    return res.status(400).json({ error: 'PIN must be 4 to 6 digits' });
  }
  // Usernames are globally unique and login matches case-insensitively,
  // so 'Admin' must not shadow an existing 'admin'.
  const dup = await query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [String(username).trim()]);
  if (dup.rows[0]) return res.status(400).json({ error: 'username already exists' });
  let resolvedBranchId;
  try {
    resolvedBranchId = await resolveBranchId(tid, branch_id, req.user.branchId);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  }
  try {
    const pwV2 = makePasswordHashV2(String(password));
    const ir = await query(
      `INSERT INTO users (
        tenant_id, branch_id, username, password_hash, role, pin_hash,
        phone, assigned_route, vehicle_no, vehicle_type, is_active, created_at,
        pin_hash_v2, password_hash_v2, password_salt_v2
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, $12, $13, $14) RETURNING id`,
      [
        tid,
        resolvedBranchId,
        String(username).trim(),
        bcrypt.hashSync(String(password), 10),
        role,
        pin ? bcrypt.hashSync(String(pin), 10) : null,
        phone || null,
        assigned_route || null,
        vehicle_no || null,
        vehicle_type || null,
        nowIso(),
        pin ? pinHashV2(username, pin) : null,
        pwV2.password_hash_v2,
        pwV2.password_salt_v2
      ]
    );
    const newId = ir.rows[0].id;
    try { await logAudit(req.user.id, 'user.create', 'users', newId, { username, role }, tid); } catch {}
    const created = await query(
      'SELECT id, username, role, phone, assigned_route, vehicle_no, vehicle_type, branch_id, is_active, pin_hash, created_at FROM users WHERE tenant_id = $1 AND id = $2',
      [tid, newId]
    );
    res.status(201).json({ id: newId, user: created.rows[0] ? publicUser(created.rows[0]) : null });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(400).json({ error: 'username already exists' });
    }
    throw err;
  }
});

// PUT /api/users/:id {password?, role?, is_active?, pin?, branch_id?, phone?, assigned_route?, vehicle_no?, vehicle_type?}
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const ur = await query('SELECT id FROM users WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!ur.rows[0]) return res.status(404).json({ error: 'User not found' });
  const { password, role, is_active, pin, branch_id, phone, assigned_route, vehicle_no, vehicle_type } = req.body || {};
  // Never strand the tenant without an active admin.
  if (role !== undefined || is_active !== undefined) {
    const all = await query('SELECT id, role, is_active FROM users WHERE tenant_id = $1', [tid]);
    if (wouldRemoveLastAdmin(all.rows, id, { role, is_active })) {
      return res.status(400).json({ error: 'Cannot demote or deactivate the last active admin' });
    }
  }
  const sets = [];
  const vals = [];
  if (password !== undefined) {
    if (String(password).length < MIN_PASSWORD_LENGTH) return res.status(400).json({ error: `password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    sets.push(`password_hash = $${vals.length + 1}`); vals.push(bcrypt.hashSync(String(password), 10));
    const pwV2 = makePasswordHashV2(String(password));
    sets.push(`password_hash_v2 = $${vals.length + 1}`); vals.push(pwV2.password_hash_v2);
    sets.push(`password_salt_v2 = $${vals.length + 1}`); vals.push(pwV2.password_salt_v2);
  }
  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
    sets.push(`role = $${vals.length + 1}`); vals.push(role);
  }
  if (is_active !== undefined) { sets.push(`is_active = $${vals.length + 1}`); vals.push(!!is_active); }
  if (pin !== undefined) {
    if (pin && !validPinFormat(pin)) return res.status(400).json({ error: 'PIN must be 4 to 6 digits' });
    sets.push(`pin_hash = $${vals.length + 1}`); vals.push(pin ? bcrypt.hashSync(String(pin), 10) : null);
    // v2 hash needs the username; fetch it when a PIN is being set.
    if (pin) {
      const un = await query('SELECT username FROM users WHERE tenant_id = $1 AND id = $2', [tid, id]);
      sets.push(`pin_hash_v2 = $${vals.length + 1}`); vals.push(pinHashV2(un.rows[0]?.username || '', pin));
    } else {
      sets.push(`pin_hash_v2 = $${vals.length + 1}`); vals.push(null);
    }
  }
  if (phone !== undefined) { sets.push(`phone = $${vals.length + 1}`); vals.push(phone || null); }
  if (assigned_route !== undefined) { sets.push(`assigned_route = $${vals.length + 1}`); vals.push(assigned_route || null); }
  if (vehicle_no !== undefined) { sets.push(`vehicle_no = $${vals.length + 1}`); vals.push(vehicle_no || null); }
  if (vehicle_type !== undefined) { sets.push(`vehicle_type = $${vals.length + 1}`); vals.push(vehicle_type || null); }
  if (branch_id !== undefined) {
    try {
      vals.push(await resolveBranchId(tid, branch_id, null));
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.message });
      throw err;
    }
    sets.push(`branch_id = $${vals.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE users SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'user.update', 'users', id, { role, is_active }, tid); } catch {}
  // Return the saved public shape so the client can confirm has_pin
  // immediately instead of trusting a bare ok.
  const updated = await query(
    'SELECT id, username, role, phone, assigned_route, vehicle_no, vehicle_type, branch_id, is_active, pin_hash, created_at FROM users WHERE tenant_id = $1 AND id = $2',
    [tid, id]
  );
  res.json({ ok: true, user: updated.rows[0] ? publicUser(updated.rows[0]) : null });
});

export default router;

// ---- Role permission matrix (GET: any authed user; PUT: admin only) ----
rolesRouter.get('/permissions', async (req, res) => {
  res.json(await getPermissions(req.user.tenantId));
});

rolesRouter.put('/permissions', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const raw = (req.body && (req.body.matrix || req.body)) || {};
  const { matrix: normalized, errors } = sanitizePermissionMatrix(raw);
  if (errors.length) {
    return res.status(400).json({ error: `Invalid permissions matrix: ${errors.join('; ')}` });
  }
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'permissions', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tid, JSON.stringify(normalized)]
  );
  try { await logAudit(req.user.id, 'permissions.update', 'settings', null, { roles: Object.keys(normalized) }, tid); } catch {}
  res.json({ ok: true, permissions: await getPermissions(tid) });
});

export { rolesRouter };
