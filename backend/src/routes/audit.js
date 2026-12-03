// Audit trail viewer (admin only). Mounted at /api so the route is GET /api/audit.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/audit?limit=50 — newest first
router.get('/audit', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 50));
  const r = await query(
    `SELECT a.*, COALESCE(u.username, e.name) AS actor_name
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id AND u.tenant_id = $1
     LEFT JOIN employees e ON e.id = a.user_id AND e.tenant_id = $1
     WHERE a.tenant_id = $1
     ORDER BY a.id DESC LIMIT $2`,
    [tid, limit]
  );
  res.json(r.rows.map((row) => ({ ...row, details: row.details ? JSON.parse(row.details) : null })));
});

export default router;
