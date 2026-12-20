// Granular permissions: read from the tenant's settings key 'permissions'
// (JSON), falling back to the built-in defaults. Admins always have every
// permission. Settings are per-tenant, so each business has its own matrix.
import { query } from './db.js';

export const DEFAULT_PERMISSIONS = {
  admin: ['*'],
  manager: ['discount', 'void', 'refund', 'reports', 'settings'],
  cashier: [],
};

// Every permission name the codebase checks. Stored matrices may only
// reference these (plus never '*': wildcard grants are admin-implicit
// and must not be storable for other roles).
export const KNOWN_PERMISSIONS = ['discount', 'void', 'refund', 'reports', 'settings', 'write-off'];

export const KNOWN_ROLES = ['admin', 'manager', 'cashier', 'chef', 'teacher', 'order_booker', 'distributor'];

// Validate + normalize a client-supplied permission matrix. Accepts the
// array form ({cashier: ['discount']}) and the object form
// ({cashier: {discount: true}}). Returns {matrix, errors}: on any error
// the caller must reject the write instead of storing a partial matrix.
export function sanitizePermissionMatrix(raw) {
  const errors = [];
  const matrix = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { matrix, errors: ['permissions matrix must be an object keyed by role'] };
  }
  for (const [role, perms] of Object.entries(raw)) {
    if (!KNOWN_ROLES.includes(role)) {
      errors.push(`unknown role: ${role}`);
      continue;
    }
    let list;
    if (Array.isArray(perms)) list = perms;
    else if (perms && typeof perms === 'object') list = Object.keys(perms).filter((k) => !!perms[k]);
    else {
      errors.push(`permissions for role ${role} must be an array or object`);
      continue;
    }
    const clean = [];
    for (const p of list) {
      const name = String(p);
      if (name === '*') {
        errors.push(`wildcard '*' cannot be stored for role ${role} (admins already have every permission)`);
      } else if (!KNOWN_PERMISSIONS.includes(name)) {
        errors.push(`unknown permission: ${name}`);
      } else if (!clean.includes(name)) {
        clean.push(name);
      }
    }
    matrix[role] = clean;
  }
  return { matrix, errors };
}

export async function getPermissions(tenantId) {
  try {
    const r = await query('SELECT value FROM settings WHERE tenant_id = $1 AND key = $2', [tenantId, 'permissions']);
    const row = r.rows[0];
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // Only string arrays are honored: a hand-edited settings value
        // like {"cashier":"discount"} must not turn String.includes
        // into a substring permission check.
        const clean = {};
        for (const [role, perms] of Object.entries(parsed)) {
          clean[role] = Array.isArray(perms) ? perms.filter((p) => typeof p === 'string') : [];
        }
        return { ...DEFAULT_PERMISSIONS, ...clean };
      }
    }
  } catch {
    // fall through to defaults
  }
  return { ...DEFAULT_PERMISSIONS };
}

export async function hasPermission(role, perm, tenantId) {
  if (role === 'admin') return true;
  const list = (await getPermissions(tenantId))[role] || [];
  return list.includes('*') || list.includes(perm);
}

// Usage: router.post('/x', requireAuth, requireTenant, requirePermission('void'), handler)
export function requirePermission(perm) {
  return async (req, res, next) => {
    if (!req.user || !(await hasPermission(req.user.role, perm, req.user.tenantId))) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}
