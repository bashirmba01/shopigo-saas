// GET /api/dashboard/stats
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { computeKhataAgeing } from '../khataAgeing.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

function todayRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  return { start, now: now.toISOString() };
}

function dateKey(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

router.get('/stats', async (req, res) => {
  const tid = req.user.tenantId;
  const { start, now } = todayRange();

  // Today's sales + transaction count
  const tr = await query(
    'SELECT COALESCE(SUM(total),0) AS todaySales, COUNT(*) AS transactions FROM sales WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3',
    [tid, start, now]
  );
  const today = tr.rows[0];
  const todaySales = Number(today.todaysales) || 0;
  const transactions = Number(today.transactions) || 0;
  const avgBill = transactions > 0 ? todaySales / transactions : 0;

  // Low-stock count: stock at or below min_stock (min_stock > 0), counted
  // per product and per variant so one empty size/weight variant alerts
  // even when the product total looks healthy.
  const lpr = await query(
    'SELECT COUNT(*) AS c FROM products WHERE tenant_id = $1 AND is_active = true AND min_stock > 0 AND stock_qty <= min_stock',
    [tid]
  );
  const lowProducts = Number(lpr.rows[0].c) || 0;
  const lvr = await query(
    `SELECT COUNT(*) AS c FROM product_variants v
     JOIN products p ON p.id = v.product_id AND p.tenant_id = $1
     WHERE v.tenant_id = $1 AND p.is_active = true AND p.min_stock > 0 AND v.stock_qty <= p.min_stock`,
    [tid]
  );
  const lowVariants = Number(lvr.rows[0].c) || 0;

  // Trend: last 30 days totals (fills missing days with 0); `trend`
  // keeps the last-7 slice for older clients, `trend30` is the full range.
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const dayStart = d.toISOString();
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    days.push({ date: dateKey(dayStart), start: dayStart, end: next.toISOString(), total: 0, count: 0 });
  }
  const sr = await query('SELECT created_at, total FROM sales WHERE tenant_id = $1 AND created_at >= $2', [tid, days[0].start]);
  for (const r of sr.rows) {
    const key = dateKey(r.created_at);
    const bucket = days.find((d) => d.date === key);
    if (bucket) { bucket.total += Number(r.total) || 0; bucket.count += 1; }
  }
  const trend30 = days.map(({ date, total, count }) => ({ date, total, count }));
  const trend = trend30.slice(-7);

  // Top 5 products by qty sold (all time)
  const tpr = await query(
    `SELECT p.name AS name, SUM(si.qty) AS qty
     FROM sale_items si JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     WHERE si.tenant_id = $1
     GROUP BY si.product_id, p.name ORDER BY qty DESC LIMIT 5`,
    [tid]
  );
  const topProducts = tpr.rows.map((r) => ({ name: r.name, qty: Number(r.qty) || 0 }));

  // Payment method split — from sale_payments legs (cash/card/credit
  // actually collected), falling back to the sale header method for
  // pre-split-history rows.
  let paymentSplit = [];
  try {
    const psr = await query(
      'SELECT method, SUM(amount) AS total FROM sale_payments WHERE tenant_id = $1 GROUP BY method',
      [tid]
    );
    paymentSplit = psr.rows.map((r) => ({ method: r.method, total: Number(r.total) || 0 }));
  } catch { paymentSplit = []; }
  if (!paymentSplit.length) {
    const psr = await query(
      'SELECT payment_method AS method, SUM(total) AS total FROM sales WHERE tenant_id = $1 GROUP BY payment_method',
      [tid]
    );
    paymentSplit = psr.rows.map((r) => ({ method: r.method, total: Number(r.total) || 0 }));
  }

  let ageingBuckets = computeKhataAgeing([]);
  try {
    const lr = await query(
      'SELECT customer_id, debit, credit, created_at FROM customer_ledger WHERE tenant_id = $1 ORDER BY customer_id, created_at, id',
      [tid]
    );
    // Reconcile against customers.balance (the KPI source) so seeded /
    // opening balances with no ledger rows still age correctly.
    const cr = await query(
      'SELECT id, balance, created_at FROM customers WHERE tenant_id = $1 AND COALESCE(balance, 0) > 0',
      [tid]
    ).catch(() => ({ rows: [] }));
    ageingBuckets = computeKhataAgeing(lr.rows, Date.now(), cr.rows);
  } catch { /* ledger table may not exist on very old installs */ }

  // Real hourly sales for today (from sale timestamps — no fabricated
  // distribution). Hours with no sales stay 0.
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, total: 0, count: 0 }));
  try {
    const hr = await query(
      'SELECT created_at, total FROM sales WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3',
      [tid, start, now]
    );
    for (const r of hr.rows) {
      const h = new Date(r.created_at).getHours();
      if (h >= 0 && h < 24) { hourly[h].total += Number(r.total) || 0; hourly[h].count += 1; }
    }
  } catch { /* hourly stays zeroed */ }

  res.json({
    todaySales,
    transactions,
    avgBill,
    lowStockCount: lowProducts + lowVariants,
    trend,
    trend30,
    hourly,
    topProducts,
    paymentSplit,
    khataAgeing: ageingBuckets,
  });
});

export default router;
