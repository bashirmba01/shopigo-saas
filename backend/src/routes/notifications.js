// Notifications: in-app event feed (KOT events, low stock, day-close).
// Rows are written by backend/src/notify.js from the relevant routes.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/notifications -> {data: latest 30, unread_count}
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    'SELECT * FROM notifications WHERE tenant_id = $1 ORDER BY id DESC LIMIT 30',
    [tid]
  );
  const cr = await query(
    'SELECT COUNT(*) AS c FROM notifications WHERE tenant_id = $1 AND is_read = false',
    [tid]
  );
  res.json({ data: r.rows, unread_count: Number(cr.rows[0].c) || 0 });
});

// POST /api/notifications/read-all
router.post('/read-all', async (req, res) => {
  await query('UPDATE notifications SET is_read = true WHERE tenant_id = $1', [req.user.tenantId]);
  res.json({ ok: true });
});

// POST /api/notifications/:id/read
router.post('/:id/read', async (req, res) => {
  const id = Number(req.params.id);
  await query('UPDATE notifications SET is_read = true WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, id]);
  res.json({ ok: true });
});

export default router;
