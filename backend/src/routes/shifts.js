// Multi-counter shifts + handover reports.
// A shift belongs to one counter + cashier. Ending a shift computes the
// expected drawer cash from cash tenders in the shift window (same money
// rules as dayclose) and records the handover difference.
import { query, getClient } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { shiftExpectedCash, shiftDifference, round2 } from '../advancedAnalytics.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

function shape(r) {
  return {
    ...r,
    opening_cash: round2(r.opening_cash),
    closing_cash: r.closing_cash === null ? null : round2(r.closing_cash),
    expected_cash: r.expected_cash === null ? null : round2(r.expected_cash),
    difference: r.difference === null ? null : round2(r.difference),
    total_sales: round2(r.total_sales),
    cash_sales: round2(r.cash_sales),
    sales_count: Number(r.sales_count) || 0,
  };
}

async function shiftMoney(client, tid, cashierId, fromIso, toIso) {
  const sr = await client.query(
    `SELECT COALESCE(SUM(sp.amount), 0) AS cash_sales,
            COALESCE(SUM(s.total), 0) AS total_sales, COUNT(DISTINCT s.id) AS sales_count
     FROM sales s LEFT JOIN sale_payments sp ON sp.sale_id = s.id AND sp.tenant_id = $1 AND sp.method = 'cash'
     WHERE s.tenant_id = $1 AND COALESCE(s.voided, false) = false
       AND ($2::int IS NULL OR s.cashier_id = $2)
       AND s.created_at >= $3 AND s.created_at <= $4`,
    [tid, cashierId || null, fromIso, toIso]
  );
  const er = await client.query(
    `SELECT COALESCE(SUM(amount), 0) AS t FROM expenses
     WHERE tenant_id = $1 AND COALESCE(payment_mode, 'cash') = 'cash' AND created_at >= $2 AND created_at <= $3`,
    [tid, fromIso, toIso]
  );
  return {
    cashSales: round2(sr.rows[0].cash_sales),
    totalSales: round2(sr.rows[0].total_sales),
    salesCount: Number(sr.rows[0].sales_count) || 0,
    cashExpenses: round2(er.rows[0].t),
  };
}

// POST /api/shifts/start { counter_name, opening_cash }
router.post('/start', async (req, res) => {
  const tid = req.user.tenantId;
  const counter = String(req.body?.counter_name || 'Counter 1').slice(0, 60);
  const open = await query(
    `SELECT id FROM shifts WHERE tenant_id = $1 AND counter_name = $2 AND status = 'open'`,
    [tid, counter]
  );
  if (open.rows.length) return res.status(409).json({ error: `shift already open on ${counter}`, shift_id: open.rows[0].id });
  const ur = await query('SELECT username FROM users WHERE tenant_id = $1 AND id = $2', [tid, req.user.id || null]);
  const r = await query(
    `INSERT INTO shifts (tenant_id, counter_name, cashier_id, cashier_name, opening_cash)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [tid, counter, req.user.id || null, ur.rows[0]?.username || req.user.username || null, round2(req.body?.opening_cash)]
  );
  res.status(201).json(shape(r.rows[0]));
});

// POST /api/shifts/:id/end { closing_cash, handover_to, note }
router.post('/:id/end', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const closing = req.body?.closing_cash;
  if (closing === undefined || closing === null || Number.isNaN(Number(closing))) {
    return res.status(400).json({ error: 'closing_cash required' });
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const sr = await client.query(
      `SELECT * FROM shifts WHERE tenant_id = $1 AND id = $2 AND status = 'open' FOR UPDATE`,
      [tid, id]
    );
    if (!sr.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'open shift not found' });
    }
    const shift = sr.rows[0];
    const endedAt = new Date().toISOString();
    const money = await shiftMoney(client, tid, shift.cashier_id, shift.started_at, endedAt);
    const expected = shiftExpectedCash({
      openingCash: shift.opening_cash,
      cashSales: money.cashSales,
      cashExpenses: money.cashExpenses,
    });
    const diff = shiftDifference(closing, expected);
    const r = await client.query(
      `UPDATE shifts SET status = 'closed', ended_at = $1, closing_cash = $2, expected_cash = $3,
              difference = $4, sales_count = $5, total_sales = $6, cash_sales = $7,
              handover_to = $8, note = $9
       WHERE tenant_id = $10 AND id = $11 RETURNING *`,
      [endedAt, round2(closing), expected, diff, money.salesCount, money.totalSales, money.cashSales,
        req.body?.handover_to ? String(req.body.handover_to).slice(0, 80) : null,
        req.body?.note ? String(req.body.note).slice(0, 300) : null, tid, id]
    );
    await client.query('COMMIT');
    res.json(shape(r.rows[0]));
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// GET /api/shifts?status=open|closed&limit=
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const status = ['open', 'closed'].includes(req.query.status) ? req.query.status : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const r = await query(
    `SELECT * FROM shifts WHERE tenant_id = $1 AND ($2::text IS NULL OR status = $2)
     ORDER BY id DESC LIMIT $3`,
    [tid, status, limit]
  );
  res.json({ data: r.rows.map(shape) });
});

// GET /api/shifts/report?from&to — handover summary per counter/cashier
router.get('/report', async (req, res) => {
  const tid = req.user.tenantId;
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';
  const r = await query(
    `SELECT counter_name, COALESCE(cashier_name, '—') AS cashier_name,
            COUNT(*) AS shifts, COALESCE(SUM(total_sales), 0) AS total_sales,
            COALESCE(SUM(cash_sales), 0) AS cash_sales,
            COALESCE(SUM(difference), 0) AS total_difference,
            COALESCE(SUM(sales_count), 0) AS sales_count
     FROM shifts WHERE tenant_id = $1 AND status = 'closed'
       AND started_at::date BETWEEN $2 AND $3
     GROUP BY counter_name, cashier_name ORDER BY total_sales DESC`,
    [tid, from, to]
  );
  res.json({
    from, to,
    data: r.rows.map((x) => ({
      ...x,
      shifts: Number(x.shifts) || 0,
      total_sales: round2(x.total_sales),
      cash_sales: round2(x.cash_sales),
      total_difference: round2(x.total_difference),
      sales_count: Number(x.sales_count) || 0,
    })),
  });
});

export default router;
