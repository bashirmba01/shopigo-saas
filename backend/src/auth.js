// Auth helpers + middleware: JWT verification, role guard, tenant guard,
// platform-owner guard.
//
// JWT payload shapes (locked contract):
//   user/employee: { id, username, role, kind: 'user'|'employee', tenant_id, branch_id }
//   platform owner: { id, username, kind: 'platform_owner' }   (no tenant)
import jwt from 'jsonwebtoken';
import { query } from './db.js';

// Fail closed: a missing/weak JWT_SECRET means anyone can forge tokens
// (including platform_owner). There is NO known fallback secret. The only
// escape hatch is an explicit ALLOW_INSECURE_JWT=1 for throwaway local
// dev — never set it on a real deployment.
const JWT_SECRET = (() => {
  const s = process.env.JWT_SECRET || '';
  if (s && s.length >= 32) return s;
  if (process.env.ALLOW_INSECURE_JWT === '1') {
    console.warn('\n⚠️  WARNING: ALLOW_INSECURE_JWT=1 — using a dev-only JWT secret. Never use this in production.\n');
    return 'dev-only-insecure-jwt-secret-do-not-use-in-prod';
  }
  throw new Error(
    'JWT_SECRET is missing or shorter than 32 characters. Refusing to start with a forgeable token secret. ' +
    'Set JWT_SECRET in the environment (e.g. `openssl rand -hex 32`). For throwaway local dev only, set ALLOW_INSECURE_JWT=1.'
  );
})();
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

// Manager approval tokens: minted by POST /api/auth/manager-approve after
// a manager/admin PIN verifies server-side. Short-lived, tenant-bound,
// and only ever authorizes discount/rate overrides on a sale.
export function signManagerApproval({ tenantId, approverId, approverRole }) {
  return jwt.sign(
    { kind: 'manager_approval', tenant_id: tenantId, approver_id: approverId, approver_role: approverRole },
    JWT_SECRET,
    { expiresIn: '5m' }
  );
}

export function verifyManagerApproval(token, tenantId) {
  if (!token) return null;
  try {
    const payload = jwt.verify(String(token), JWT_SECRET);
    if (payload.kind !== 'manager_approval') return null;
    if (String(payload.tenant_id) !== String(tenantId)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function signToken(subject) {
  if (subject.kind === 'platform_owner') {
    return jwt.sign(
      { id: subject.id, username: subject.username, kind: 'platform_owner' },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
  }
  return jwt.sign(
    {
      id: subject.id,
      username: subject.username,
      role: subject.role,
      kind: subject.kind || 'user',
      tenant_id: subject.tenant_id,
      branch_id: subject.branch_id ?? null,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

// Requires Authorization: Bearer <token> on every protected route.
// Resolves three token kinds:
//   'user'           -> users row (tenant-scoped, must be active)
//   'employee'       -> employees row (tenant-scoped, must be active)
//   'platform_owner' -> platform_users row (no tenant; sets req.platformOwner)
//
// Suspended tenants are blocked here too (403, {suspended: true}) so tokens
// minted before a suspension stop working immediately.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);

    if (payload.kind === 'platform_owner') {
      const r = await query('SELECT id, username, is_active FROM platform_users WHERE id = $1', [payload.id]);
      const owner = r.rows[0];
      if (!owner || !owner.is_active) {
        return res.status(401).json({ error: 'Account is inactive' });
      }
      req.platformOwner = { id: owner.id, username: owner.username, kind: 'platform_owner' };
      return next();
    }

    if (payload.kind === 'student') {
      const r = await query(
        `SELECT s.id, s.admission_no, s.full_name, s.status, s.tenant_id,
                t.status AS tenant_status
         FROM students s JOIN tenants t ON t.id = s.tenant_id
         WHERE s.id = $1 AND s.tenant_id = $2`,
        [payload.id, payload.tenant_id]
      );
      const std = r.rows[0];
      if (!std || std.status !== 'Active') {
        return res.status(401).json({ error: 'Student account is inactive or not found' });
      }
      if (std.tenant_status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended', suspended: true });
      }
      req.user = {
        id: std.id, username: std.admission_no, role: 'student', kind: 'student',
        tenantId: std.tenant_id, tenant_id: std.tenant_id,
      };
      return next();
    }

    if (payload.kind === 'employee') {
      const r = await query(
        `SELECT e.id, e.name AS username, e.role, e.is_active, e.tenant_id, e.branch_id,
                t.status AS tenant_status
         FROM employees e JOIN tenants t ON t.id = e.tenant_id
         WHERE e.id = $1 AND e.tenant_id = $2`,
        [payload.id, payload.tenant_id]
      );
      const emp = r.rows[0];
      if (!emp || !emp.is_active) {
        return res.status(401).json({ error: 'Account is inactive' });
      }
      if (emp.tenant_status === 'suspended') {
        return res.status(403).json({ error: 'Tenant account is suspended', suspended: true });
      }
      req.user = {
        id: emp.id, username: emp.username, role: emp.role, kind: 'employee',
        tenantId: emp.tenant_id, tenant_id: emp.tenant_id, branchId: emp.branch_id,
      };
      return next();
    }

    // Re-check the user is still active on each request.
    const r = await query(
      `SELECT u.id, u.username, u.role, u.phone, u.assigned_route, u.vehicle_no, u.vehicle_type, u.is_active, u.tenant_id, u.branch_id,
              t.status AS tenant_status
       FROM users u JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = $1 AND u.tenant_id = $2`,
      [payload.id, payload.tenant_id]
    );
    const user = r.rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account is inactive' });
    }
    if (user.tenant_status === 'suspended') {
      return res.status(403).json({ error: 'Tenant account is suspended', suspended: true });
    }
    req.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      kind: 'user',
      phone: user.phone || null,
      assigned_route: user.assigned_route || null,
      vehicle_no: user.vehicle_no || null,
      vehicle_type: user.vehicle_type || null,
      tenantId: user.tenant_id,
      tenant_id: user.tenant_id,
      branchId: user.branch_id,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Usage: router.put('/settings', requireAuth, requireRole('admin'), handler)
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

// Tenant guard: the tenant always comes from the verified token, never from
// client input. If the client *does* send tenant_id / tenantId (body, query
// or params) and it disagrees with the token, reject with 403.
export function requireTenant(req, res, next) {
  if (!req.user || req.user.tenantId === undefined || req.user.tenantId === null) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const b = req.body || {};
  const q = req.query || {};
  const p = req.params || {};
  const claimed = b.tenant_id ?? b.tenantId ?? q.tenant_id ?? q.tenantId ?? p.tenant_id ?? p.tenantId;
  if (claimed !== undefined && claimed !== null && claimed !== '' && String(claimed) !== String(req.user.tenantId)) {
    return res.status(403).json({ error: 'Tenant mismatch' });
  }
  next();
}

// Platform-owner guard for the owner panel (separate worker). Mounted routes
// must use requireAuth first so req.platformOwner is populated.
export function requirePlatformOwner(req, res, next) {
  if (!req.platformOwner) {
    return res.status(403).json({ error: 'Platform owner access required' });
  }
  next();
}
