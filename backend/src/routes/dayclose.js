// Day close: expected cash is the cash that should physically be in the
// drawer for the business day (tenant timezone):
//   + cash tendered on sales (sale_payments method='cash', non-voided)
//   + khata cash receipts (customer_ledger cash credits that are NOT the
//     POS-checkout credit rows — those already count via sale_payments)
//   + chakki peesai cash charges (payment_type='Cash')
//   − cash expenses (expenses.payment_mode = 'cash')
//   − cash supplier payments (supplier_payments.payment_mode = 'cash')
// Credit sales, card/transfer tenders and non-cash payments never enter
// expected cash. Closing sets settings.last_close_date, which blocks
// new sales and voids.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { businessTodayFor, businessDateSql, tenantTimezone } from '../businessDate.js';
import { round2, expectedCashBreakdown } from '../money.js';
import { notify } from '../notify.js';
import { sendAlert } from '../alerts/index.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

async function cashBreakdown(clientOrQuery, tenantId, date) {
  const tz = await tenantTimezone(clientOrQuery, tenantId);
  const saleDate = businessDateSql('s.created_at', tz);
  // Cash tendered at checkout (includes the cash leg of split payments).
  const sr = await clientOrQuery.query(
    `SELECT COALESCE(SUM(sp.amount), 0) AS t
     FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id AND s.tenant_id = $1
     WHERE sp.tenant_id = $1 AND sp.method = 'cash'
       AND COALESCE(s.voided, false) = false AND ${saleDate} = $2`,
    [tenantId, date]
  );
  const cashSales = Number(sr.rows[0].t) || 0;
  // Khata cash received today, excluding rows that are not cash in hand:
  // POS-checkout credits (note 'POS Payment%'; the cash already counted
  // via sale_payments), write-offs (method='writeoff', or legacy
  // NULL-method rows noted 'Write-off%') and sale-void reversals
  // (ref 'VOID-%' — a voided credit sale puts no cash in the drawer).
  // Legacy rows have method NULL and are otherwise treated as cash.
  const kr = await clientOrQuery.query(
    `SELECT COALESCE(SUM(credit), 0) AS t FROM customer_ledger
     WHERE tenant_id = $1 AND date = $2 AND credit > 0
       AND COALESCE(method, 'cash') = 'cash'
       AND COALESCE(note, '') NOT LIKE 'POS Payment%'
       AND COALESCE(note, '') NOT LIKE 'Write-off%'
       AND COALESCE(note, '') NOT LIKE 'Sale voided%'
       AND COALESCE(ref, '') NOT LIKE 'VOID-%'`,
    [tenantId, date]
  );
  const khataCash = Number(kr.rows[0].t) || 0;
  // Chakki peesai: Cash-paid milling charges are drawer cash the same
  // day. Khata peesai settles later through khata receipts above;
  // Wheat_Katai is paid in wheat. Tolerate shops without the table.
  let peesaiCash = 0;
  try {
    const pr = await clientOrQuery.query(
      `SELECT COALESCE(SUM(total_charges), 0) AS t FROM chakki_peesai_orders
       WHERE tenant_id = $1 AND payment_type = 'Cash' AND ${businessDateSql('created_at', tz)} = $2`,
      [tenantId, date]
    );
    peesaiCash = Number(pr.rows[0].t) || 0;
  } catch (err) {
    if (err?.code !== '42P01') throw err;
  }
  const er = await clientOrQuery.query(
    `SELECT COALESCE(SUM(amount), 0) AS t FROM expenses
     WHERE tenant_id = $1 AND date = $2 AND COALESCE(payment_mode, 'cash') = 'cash'`,
    [tenantId, date]
  );
  const cashExpenses = Number(er.rows[0].t) || 0;
  // Cash paid out to suppliers leaves the drawer the same day.
  const spr = await clientOrQuery.query(
    `SELECT COALESCE(SUM(amount), 0) AS t FROM supplier_payments
     WHERE tenant_id = $1 AND date = $2 AND COALESCE(payment_mode, 'cash') = 'cash'`,
    [tenantId, date]
  );
  const supplierCashPayments = Number(spr.rows[0].t) || 0;
  return expectedCashBreakdown({ cashSales, khataCash, peesaiCash, cashExpenses, supplierCashPayments });
}

// GET /api/dayclose?date= — close record if closed, else a preview
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = req.query.date || (await businessTodayFor({ query }, tid));
  const r = await query('SELECT * FROM day_closes WHERE tenant_id = $1 AND date = $2', [tid, date]);
  const row = r.rows[0];
  if (row) return res.json({ ...row, closed: true });
  const breakdown = await cashBreakdown({ query }, tid, date);
  res.json({ date, ...breakdown, closed: false });
});

// POST /api/dayclose {counted_cash}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = await businessTodayFor({ query }, tid);
  const counted = round2((req.body || {}).counted_cash);
  if (!(counted >= 0)) return res.status(400).json({ error: 'counted_cash must be >= 0' });

  const client = await getClient();
  let breakdown;
  let difference;
  try {
    await client.query('BEGIN');
    const er = await client.query('SELECT id FROM day_closes WHERE tenant_id = $1 AND date = $2', [tid, date]);
    if (er.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Day is already closed' });
    }
    // Expected cash is computed INSIDE the close transaction so a sale
    // that committed just before the close is never missing from it.
    breakdown = await cashBreakdown(client, tid, date);
    difference = round2(counted - breakdown.expected_cash);
    await client.query(
      'INSERT INTO day_closes (tenant_id, date, expected_cash, counted_cash, difference, closed_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [tid, date, breakdown.expected_cash, counted, difference, req.user.id, nowIso()]
    );
    await client.query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'last_close_date', $2)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, date]
    );
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
  const expected = breakdown.expected_cash;

  try { await logAudit(req.user.id, 'day.close', 'day_closes', null, { date, expected_cash: expected, counted_cash: counted, difference }, tid); } catch {}
  await notify(tid, {
    type: 'dayclose',
    title: `Day closed (${date})`,
    body: `Expected Rs ${expected.toLocaleString('en-PK')}, counted Rs ${counted.toLocaleString('en-PK')}`,
    link: '/day-close',
  });
  // WhatsApp/SMS day-close summary to the owner (best-effort, opt-in).
  await sendAlert(tid, {
    templateKey: 'dayclose_summary',
    vars: {
      date,
      expected: expected.toLocaleString('en-PK'),
      counted: counted.toLocaleString('en-PK'),
      difference: difference.toLocaleString('en-PK'),
    },
  });
  res.status(201).json({ ok: true, date, ...breakdown, counted_cash: counted, difference, closed: true });
});

export default router;
