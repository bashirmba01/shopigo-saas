// Granular permissions: read from the tenant's settings key 'permissions'
// (JSON), falling back to the built-in defaults. Admins always have every
// permission. Settings are per-tenant, so each business has its own matrix.
import { query } from './db.js';

const DEFAULT_PERMISSIONS = {
  admin: ['*'],
  manager: ['discount', 'void', 'refund', 'reports', 'settings'],
  cashier: [],
};

export async function getPermissions(tenantId) {
  try {
    const r = await query('SELECT value FROM settings WHERE tenant_id = $1 AND key = $2', [tenantId, 'permissions']);
    const row = r.rows[0];
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...DEFAULT_PERMISSIONS, ...parsed };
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
