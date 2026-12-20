// Billing endpoints.
//   Tenant side:  POST /api/billing/renew-request  (admin files a manual payment claim)
//                 GET  /api/billing/status          (plan/expiry — exempt from the sub gate)
//   Owner side:   POST /api/billing/renew           (direct manual renewal)
//                 GET  /api/billing/requests        (list payment claims)
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant, requireRole, requirePlatformOwner } from '../auth.js';
import { extendSubscription, ensureSubscription, effectiveSubscriptionStatus } from '../subscription.js';

const router = newRouter();

function validMonths(months) {
  const n = Number(months);
  return Number.isInteger(n) && n >= 1 && n <= 36 ? n : null;
}

// POST /api/billing/renew — platform owner manually extends a tenant.
// Body: { tenant_id, months }
router.post(
  '/renew',
  requireAuth,
  requirePlatformOwner,
  async (req, res) => {
    const { tenant_id, months } = req.body || {};
    const t = await query('SELECT id FROM tenants WHERE id = $1', [Number(tenant_id)]);
    if (!t.rows[0]) return res.status(404).json({ error: 'Tenant not found' });
    try {
      const result = await extendSubscription(Number(tenant_id), months);
      res.json({ ok: true, tenant_id: Number(tenant_id), ...result });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message || 'Renewal failed' });
    }
  }
);

// POST /api/billing/renew-request — tenant ADMIN claims a manual payment
// (JazzCash/Easypaisa). Body: { months, ref }. Creates a 'pending'
// billing_requests row for the owner to approve after confirming the money.
// Exempt from the subscription gate so expired tenants can still file it.
router.post(
  '/renew-request',
  requireAuth,
  requireTenant,
  requireRole('admin'),
  async (req, res) => {
    const { months, ref } = req.body || {};
    const n = validMonths(months);
    if (!n) return res.status(400).json({ error: 'months must be an integer between 1 and 36' });
    const r = await query(
      `INSERT INTO billing_requests (tenant_id, months, ref, status)
       VALUES ($1, $2, $3, 'pending') RETURNING id, tenant_id, months, ref, status, created_at`,
      [req.user.tenantId, n, ref ? String(ref).slice(0, 120) : null]
    );
    res.status(201).json(r.rows[0]);
  }
);

// GET /api/billing/status — current tenant's plan/expiry. Auth'd but exempt
// from the subscription gate so the expired screen can show it.
router.get('/status', requireAuth, requireTenant, async (req, res) => {
  // Self-heal a missing subscriptions row (tenant provisioned outside
  // public signup) instead of 404ing into an Expired / — card.
  const sub = await ensureSubscription(req.user.tenantId);
  if (!sub) return res.status(404).json({ error: 'No subscription found' });
  const r = await query(
    `SELECT s.status, s.expires_at, s.trial_ends_at, p.name AS plan_name,
            p.price_monthly, t.status AS tenant_status, t.business_name
     FROM subscriptions s
     JOIN tenants t ON t.id = s.tenant_id
     LEFT JOIN plans p ON p.id = s.plan_id
     WHERE s.tenant_id = $1`,
    [req.user.tenantId]
  );
  const row = r.rows[0];
  if (!row) return res.status(404).json({ error: 'No subscription found' });
  // Display status is date-aware: an expired trial reports 'expired'
  // WITH its expiry date; the stored value rides along as raw_status.
  res.json({ ...row, raw_status: row.status, status: effectiveSubscriptionStatus(row) });
});

// GET /api/billing/requests — platform owner lists payment claims.
// ?status=pending|approved|rejected (default pending)
router.get('/requests', requireAuth, requirePlatformOwner, async (req, res) => {
  const status = String(req.query.status || 'pending');
  const allowed = ['pending', 'approved', 'rejected'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status filter' });
  const r = await query(
    `SELECT b.id, b.tenant_id, b.months, b.ref, b.status, b.created_at,
            t.business_name, t.business_type
     FROM billing_requests b
     JOIN tenants t ON t.id = b.tenant_id
     WHERE b.status = $1
     ORDER BY b.created_at DESC`,
    [status]
  );
  res.json(r.rows);
});

export default router;
