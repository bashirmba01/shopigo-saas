// Loyalty points: balance + ledger history + admin adjustments.
// Earn/redeem happen inside saleService (same transaction as the sale);
// this router exposes read + manual adjust with full audit trail.
import { query, getClient } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { round2 } from '../advancedAnalytics.js';
import { isLoyaltyEnabledSetting } from '../settingsUtil.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

async function loyaltySettings(tid) {
  const r = await query(
    `SELECT key, value FROM settings WHERE tenant_id = $1 AND key IN
     ('loyalty_enabled','loyalty_rate','loyalty_point_value','loyalty_min_redeem','loyalty_expiry_days')`,
    [tid]
  );
  const m = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  return {
    enabled: isLoyaltyEnabledSetting(m.loyalty_enabled),
    rate: Number(m.loyalty_rate) || 100,
    point_value: Number(m.loyalty_point_value) || 1,
    min_redeem: Number(m.loyalty_min_redeem) || 0,
    expiry_days: Number(m.loyalty_expiry_days) || 0,
  };
}

// GET /api/loyalty/summary
router.get('/summary', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT COUNT(*) AS customers, COALESCE(SUM(loyalty_points), 0) AS points_outstanding
     FROM customers WHERE tenant_id = $1 AND is_active = true AND loyalty_points > 0`,
    [tid]
  );
  const settings = await loyaltySettings(tid);
  res.json({
    customers_with_points: Number(r.rows[0].customers) || 0,
    points_outstanding: round2(r.rows[0].points_outstanding),
    points_value: round2((Number(r.rows[0].points_outstanding) || 0) * settings.point_value),
    settings,
  });
});

// GET /api/loyalty/:customerId — balance + history (latest 100)
router.get('/:customerId', async (req, res) => {
  const tid = req.user.tenantId;
  const cid = Number(req.params.customerId);
  const cr = await query('SELECT id, name, loyalty_points FROM customers WHERE tenant_id = $1 AND id = $2', [tid, cid]);
  if (!cr.rows.length) return res.status(404).json({ error: 'customer not found' });
  const hr = await query(
    `SELECT id, type, points, balance_after, sale_id, invoice_no, note, expires_at, created_at
     FROM loyalty_transactions WHERE tenant_id = $1 AND customer_id = $2 ORDER BY id DESC LIMIT 100`,
    [tid, cid]
  );
  res.json({
    customer_id: cid,
    name: cr.rows[0].name,
    balance: round2(cr.rows[0].loyalty_points),
    settings: await loyaltySettings(tid),
    history: hr.rows.map((x) => ({ ...x, points: round2(x.points), balance_after: round2(x.balance_after) })),
  });
});

// POST /api/loyalty/:customerId/adjust { points, note } — admin/manager only.
// Positive adds, negative deducts (never below zero).
router.post('/:customerId/adjust', async (req, res) => {
  const role = req.user.role;
  if (role !== 'admin' && role !== 'manager' && role !== 'owner') {
    return res.status(403).json({ error: 'only admin/manager can adjust loyalty points' });
  }
  const tid = req.user.tenantId;
  const cid = Number(req.params.customerId);
  // Programme OFF freezes point mutations: balance/history stay readable,
  // but no adjust rows may be written until loyalty is switched back on.
  const settings = await loyaltySettings(tid);
  if (!settings.enabled) {
    return res.status(400).json({ error: 'Loyalty programme is off — enable it in Settings to adjust points' });
  }
  const delta = Math.trunc(Number(req.body?.points) || 0);
  if (!delta) return res.status(400).json({ error: 'points (non-zero) required' });
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const cr = await client.query(
      'SELECT loyalty_points FROM customers WHERE tenant_id = $1 AND id = $2 FOR UPDATE',
      [tid, cid]
    );
    if (!cr.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'customer not found' });
    }
    const next = Math.max(0, round2((Number(cr.rows[0].loyalty_points) || 0) + delta));
    await client.query('UPDATE customers SET loyalty_points = $1 WHERE tenant_id = $2 AND id = $3', [next, tid, cid]);
    await client.query(
      `INSERT INTO loyalty_transactions (tenant_id, customer_id, type, points, balance_after, note, created_by)
       VALUES ($1,$2,'adjust',$3,$4,$5,$6)`,
      [tid, cid, delta, next, String(req.body?.note || 'Manual adjustment').slice(0, 200), req.user.id || null]
    );
    await client.query('COMMIT');
    res.json({ ok: true, balance: next });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

export default router;
