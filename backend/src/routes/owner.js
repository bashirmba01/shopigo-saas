// Platform-owner API — everything under /api/owner.
// All routes except POST /login require a platform-owner JWT
// (requireAuth resolves kind:'platform_owner' into req.platformOwner,
// then requirePlatformOwner enforces it).
//
// Endpoints:
//   POST /api/owner/login
//   GET  /api/owner/stats
//   GET  /api/owner/tenants[?status=]
//   POST /api/owner/tenants/:id/suspend
//   POST /api/owner/tenants/:id/unsuspend
//   POST /api/owner/tenants/:id/extend        { months }
//   PUT  /api/owner/tenants/:id/plan          { plan_id }
//   GET  /api/owner/plans                     (for the change-plan modal)
//   POST /api/owner/billing-requests/:id/approve
//   POST /api/owner/billing-requests/:id/reject
//
// There is intentionally NO tenant-delete endpoint: suspension (not deletion)
// is the enforcement tool — tenant data is never removed by the owner panel.
import bcrypt from 'bcryptjs';
import { query, getClient } from '../db.js';
import { newRouter } from '../http.js';
import { signToken, requireAuth, requirePlatformOwner } from '../auth.js';
import { extendSubscription } from '../subscription.js';

const router = newRouter();
const ownerOnly = [requireAuth, requirePlatformOwner];

// POST /api/owner/login — { username, password } -> platform JWT.
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const r = await query('SELECT id, username, password_hash, is_active FROM platform_users WHERE username = $1', [
    String(username).trim(),
  ]);
  const owner = r.rows[0];
  if (!owner || !owner.is_active) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const ok = bcrypt.compareSync(String(password), owner.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid username or password' });
  const token = signToken({ id: owner.id, username: owner.username, kind: 'platform_owner' });
  res.json({ token, user: { id: owner.id, username: owner.username, kind: 'platform_owner' } });
});

// GET /api/owner/stats — { mrr, activeTrials, expiringIn7Days, suspendedCount }
// MRR = sum of plans.price_monthly over tenants with status 'active'
// (trials excluded, suspended excluded).
router.get('/stats', ...ownerOnly, async (req, res) => {
  const [mrr, trials, expiring, suspended] = await Promise.all([
    query(
      `SELECT COALESCE(SUM(p.price_monthly), 0) AS mrr
       FROM subscriptions s
       JOIN tenants t ON t.id = s.tenant_id
       LEFT JOIN plans p ON p.id = s.plan_id
       WHERE t.status = 'active'`
    ),
    query(`SELECT COUNT(*)::int AS c FROM tenants WHERE status = 'trial'`),
    query(
      `SELECT COUNT(*)::int AS c
       FROM subscriptions s
       JOIN tenants t ON t.id = s.tenant_id
       WHERE t.status <> 'suspended'
         AND s.expires_at IS NOT NULL
         AND s.expires_at <= now() + interval '7 days'`
    ),
    query(`SELECT COUNT(*)::int AS c FROM tenants WHERE status = 'suspended'`),
  ]);
  res.json({
    mrr: Number(mrr.rows[0].mrr),
    activeTrials: trials.rows[0].c,
    expiringIn7Days: expiring.rows[0].c,
    suspendedCount: suspended.rows[0].c,
  });
});

// GET /api/owner/tenants[?status=trial|active|suspended]
router.get('/tenants', ...ownerOnly, async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const allowed = ['trial', 'active', 'suspended'];
  if (status && !allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid status filter' });
  }
  const r = await query(
    `SELECT t.id, t.business_name, t.business_type, t.pack, t.status, t.created_at,
            p.name AS plan_name, p.price_monthly, s.expires_at, s.status AS sub_status,
            (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = t.id) AS user_count,
            (SELECT COUNT(*)::int FROM branches b WHERE b.tenant_id = t.id) AS branch_count
     FROM tenants t
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     LEFT JOIN plans p ON p.id = s.plan_id
     ${status ? 'WHERE t.status = $1' : ''}
     ORDER BY t.created_at DESC`,
    status ? [status] : []
  );
  res.json(r.rows);
});

// GET /api/owner/plans — for the change-plan modal.
router.get('/plans', ...ownerOnly, async (req, res) => {
  const r = await query(
    'SELECT id, name, price_monthly, max_branches, max_users, features FROM plans ORDER BY price_monthly ASC'
  );
  res.json(r.rows);
});

async function flipTenantStatus(id, status, res) {
  const r = await query('UPDATE tenants SET status = $1 WHERE id = $2 RETURNING id, status', [status, id]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Tenant not found' });
  res.json({ ok: true, tenant_id: r.rows[0].id, status: r.rows[0].status });
}

// POST /api/owner/tenants/:id/suspend — flips status only; all business data
// stays untouched. Suspended tenants get 403 {suspended:true} on login and on
// every authed request (enforced in src/auth.js).
router.post('/tenants/:id/suspend', ...ownerOnly, async (req, res) => {
  await flipTenantStatus(req.params.id, 'suspended', res);
});

// POST /api/owner/tenants/:id/unsuspend — flips back to 'active'; data intact.
router.post('/tenants/:id/unsuspend', ...ownerOnly, async (req, res) => {
  await flipTenantStatus(req.params.id, 'active', res);
});

// POST /api/owner/tenants/:id/extend — { months } (same renewal as billing renew)
router.post('/tenants/:id/extend', ...ownerOnly, async (req, res) => {
  const t = await query('SELECT id FROM tenants WHERE id = $1', [req.params.id]);
  if (!t.rows[0]) return res.status(404).json({ error: 'Tenant not found' });
  try {
    const result = await extendSubscription(req.params.id, req.body && req.body.months);
    res.json({ ok: true, tenant_id: Number(req.params.id), ...result });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Extend failed' });
  }
});

// PUT /api/owner/tenants/:id/plan — { plan_id }. Changes the plan only;
// expiry is untouched (use extend to add time).
router.put('/tenants/:id/plan', ...ownerOnly, async (req, res) => {
  const { plan_id } = req.body || {};
  const p = await query('SELECT id, name FROM plans WHERE id = $1', [Number(plan_id)]);
  if (!p.rows[0]) return res.status(400).json({ error: 'Unknown plan_id' });
  const s = await query(
    'UPDATE subscriptions SET plan_id = $1 WHERE tenant_id = $2 RETURNING tenant_id',
    [p.rows[0].id, req.params.id]
  );
  if (!s.rows[0]) {
    const t = await query('SELECT id FROM tenants WHERE id = $1', [req.params.id]);
    if (!t.rows[0]) return res.status(404).json({ error: 'Tenant not found' });
    return res.status(404).json({ error: 'No subscription found for tenant' });
  }
  res.json({ ok: true, tenant_id: Number(req.params.id), plan_id: p.rows[0].id, plan_name: p.rows[0].name });
});

// POST /api/owner/billing-requests/:id/approve — extends the subscription like
// a renewal and marks the claim approved, in one transaction.
router.post('/billing-requests/:id/approve', ...ownerOnly, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const r = await client.query('SELECT * FROM billing_requests WHERE id = $1 FOR UPDATE', [req.params.id]);
    const br = r.rows[0];
    if (!br) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Billing request not found' });
    }
    if (br.status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Request is already ${br.status}` });
    }
    const n = Number(br.months);
    if (!Number.isInteger(n) || n < 1 || n > 36) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Billing request has invalid months' });
    }
    // Renewal logic inline in this transaction (same semantics as
    // extendSubscription): add months from the later of "now" / current
    // expiry, flip subscription to 'active', promote trial tenants.
    const s = await client.query('SELECT expires_at FROM subscriptions WHERE tenant_id = $1', [br.tenant_id]);
    if (!s.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No subscription found for tenant' });
    }
    const now = new Date();
    const current = s.rows[0].expires_at ? new Date(s.rows[0].expires_at) : now;
    const base = current > now ? current : now;
    const nextExpiry = new Date(base);
    nextExpiry.setMonth(nextExpiry.getMonth() + n);
    const iso = nextExpiry.toISOString();
    await client.query("UPDATE subscriptions SET expires_at = $1, status = 'active' WHERE tenant_id = $2", [
      iso,
      br.tenant_id,
    ]);
    await client.query("UPDATE tenants SET status = 'active' WHERE id = $1 AND status = 'trial'", [br.tenant_id]);
    await client.query("UPDATE billing_requests SET status = 'approved' WHERE id = $1", [req.params.id]);
    await client.query('COMMIT');
    res.json({ ok: true, request_id: Number(req.params.id), tenant_id: br.tenant_id, expires_at: iso, months: n });
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* noop */
    }
    res.status(e.status || 500).json({ error: e.message || 'Approve failed' });
  } finally {
    client.release();
  }
});

// POST /api/owner/billing-requests/:id/reject — closes a bogus/duplicate claim.
router.post('/billing-requests/:id/reject', ...ownerOnly, async (req, res) => {
  const r = await query(
    `UPDATE billing_requests SET status = 'rejected' WHERE id = $1 AND status = 'pending'
     RETURNING id`,
    [req.params.id]
  );
  if (!r.rows[0]) {
    const exists = await query('SELECT id FROM billing_requests WHERE id = $1', [req.params.id]);
    return res.status(exists.rows[0] ? 409 : 404).json({
      error: exists.rows[0] ? 'Request is no longer pending' : 'Billing request not found',
    });
  }
  res.json({ ok: true, request_id: Number(req.params.id), status: 'rejected' });
});

export default router;
