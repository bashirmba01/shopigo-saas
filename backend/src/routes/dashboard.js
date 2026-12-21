// GET /api/dashboard/stats
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { computeKhataAgeing } from '../khataAgeing.js';
import { businessTodayFor, businessDateSql, tenantTimezone, businessToday } from '../businessDate.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

function addDaysKey(key, delta) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

router.get('/stats', async (req, res) => {
  const tid = req.user.tenantId;
  const tz = await tenantTimezone({ query }, tid);
  const todayKey = await businessTodayFor({ query }, tid);
  const saleDate = businessDateSql('created_at', tz);
  const live = 'COALESCE(voided, false) = false';

  // Today's sales + transaction count (business day, voided excluded)
  const tr = await query(
    `SELECT COALESCE(SUM(total),0) AS todaySales, COUNT(*) AS transactions FROM sales WHERE tenant_id = $1 AND ${live} AND ${saleDate} = $2`,
    [tid, todayKey]
  );
  const today = tr.rows[0];
  const todaySales = Number(today.todaysales) || 0;
  const transactions = Number(today.transactions) || 0;
  const avgBill = transactions > 0 ? todaySales / transactions : 0;

  // Low-stock count: per-variant alerts survive (one empty size/weight
  // variant alerts even when the product total looks healthy) without
  // double-counting: products WITH variants contribute only their low
  // variants; products without variants contribute themselves.
  const lpr = await query(
    `SELECT COUNT(*) AS c FROM products p
     WHERE p.tenant_id = $1 AND p.is_active = true AND p.min_stock > 0 AND p.stock_qty <= p.min_stock
       AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.tenant_id = $1 AND v.product_id = p.id)`,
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
  const lowStockCount = lowProducts + lowVariants;

  // Trend: last 30 business days totals (fills missing days with 0).
  const days = [];
  for (let i = 29; i >= 0; i--) {
    days.push({ date: addDaysKey(todayKey, -i), total: 0, count: 0 });
  }
  const sr = await query(
    `SELECT ${saleDate} AS d, COALESCE(SUM(total),0) AS t, COUNT(*) AS c FROM sales WHERE tenant_id = $1 AND ${live} AND ${saleDate} >= $2 GROUP BY d`,
    [tid, days[0].date]
  );
  for (const r of sr.rows) {
    const key = String(r.d).slice(0, 10);
    const bucket = days.find((d) => d.date === key);
    if (bucket) { bucket.total += Number(r.t) || 0; bucket.count += Number(r.c) || 0; }
  }
  const trend30 = days.map(({ date, total, count }) => ({ date, total, count }));
  const trend = trend30.slice(-7);

  // Top 5 products by qty sold (all time, voided sales excluded)
  const tpr = await query(
    `SELECT p.name AS name, SUM(si.qty) AS qty
     FROM sale_items si JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1 AND COALESCE(s.voided, false) = false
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
      `SELECT sp.method, SUM(sp.amount) AS total FROM sale_payments sp
       JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = $1 AND COALESCE(s.voided, false) = false
       WHERE sp.tenant_id = $1 GROUP BY sp.method`,
      [tid]
    );
    paymentSplit = psr.rows.map((r) => ({ method: r.method, total: Number(r.total) || 0 }));
  } catch { paymentSplit = []; }
  if (!paymentSplit.length) {
    const psr = await query(
      'SELECT payment_method AS method, SUM(total) AS total FROM sales WHERE tenant_id = $1 AND COALESCE(voided, false) = false GROUP BY payment_method',
      [tid]
    );
    paymentSplit = psr.rows.map((r) => ({ method: r.method, total: Number(r.total) || 0 }));
  }

  // Drawer cash today: cash legs tendered on today's sales (refunds
  // ride as negative legs) + khata cash received today. Mirrors the
  // day-close breakdown filters so the dashboard liquidity card and
  // the Z-report agree.
  let cashInHand = 0;
  let bankInHand = 0;
  let khataCashToday = 0;
  try {
    const legDate = businessDateSql('s.created_at', tz);
    const lr2 = await query(
      `SELECT sp.method, COALESCE(SUM(sp.amount), 0) AS t
       FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = $1
       WHERE sp.tenant_id = $1 AND COALESCE(s.voided, false) = false AND ${legDate} = $2
       GROUP BY sp.method`,
      [tid, todayKey]
    );
    for (const r of lr2.rows) {
      if (r.method === 'cash') cashInHand += Number(r.t) || 0;
      if (r.method === 'card' || r.method === 'bank') bankInHand += Number(r.t) || 0;
    }
    const kr = await query(
      `SELECT COALESCE(SUM(credit), 0) AS t FROM customer_ledger
       WHERE tenant_id = $1 AND date = $2 AND credit > 0
         AND COALESCE(method, 'cash') = 'cash'
         AND COALESCE(note, '') NOT LIKE 'POS Payment%'
         AND COALESCE(note, '') NOT LIKE 'Write-off%'
         AND COALESCE(note, '') NOT LIKE 'Sale voided%'
         AND COALESCE(ref, '') NOT LIKE 'VOID-%'`,
      [tid, todayKey]
    );
    khataCashToday = Number(kr.rows[0].t) || 0;
    cashInHand += khataCashToday;
  } catch { /* older installs without sale_payments: card falls back to split */ }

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
      `SELECT EXTRACT(HOUR FROM (created_at AT TIME ZONE '${tz}'))::int AS h, COALESCE(SUM(total),0) AS t, COUNT(*) AS c
       FROM sales WHERE tenant_id = $1 AND ${live} AND ${saleDate} = $2 GROUP BY h`,
      [tid, todayKey]
    );
    for (const r of hr.rows) {
      const h = Number(r.h);
      if (h >= 0 && h < 24) { hourly[h].total += Number(r.t) || 0; hourly[h].count += Number(r.c) || 0; }
    }
  } catch { /* hourly stays zeroed */ }

  res.json({
    todaySales,
    transactions,
    avgBill,
    lowStockCount,
    trend,
    trend30,
    hourly,
    topProducts,
    paymentSplit,
    cashInHand: Math.round(cashInHand * 100) / 100,
    bankInHand: Math.round(bankInHand * 100) / 100,
    khataCashToday: Math.round(khataCashToday * 100) / 100,
    khataAgeing: ageingBuckets,
  });
});

export default router;
