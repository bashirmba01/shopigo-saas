// Day close: expected cash is the cash that should physically be in the
// drawer for the business day (tenant timezone):
//   + cash tendered on sales (sale_payments method='cash', non-voided)
//   + khata cash receipts (customer_ledger cash credits that are NOT the
//     POS-checkout credit rows — those already count via sale_payments)
//   − cash expenses (expenses.payment_mode = 'cash')
// Closing sets settings.last_close_date, which blocks new sales and voids.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { businessTodayFor, businessDateSql, tenantTimezone } from '../businessDate.js';
import { notify } from '../notify.js';
import { sendAlert } from '../alerts/index.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

async function expectedCash(clientOrQuery, tenantId, date) {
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
  // Khata cash received today, excluding POS-checkout credit rows
  // (note 'POS Payment (...)') and write-offs (method='writeoff').
  // Legacy rows have method NULL and are treated as cash.
  const kr = await clientOrQuery.query(
    `SELECT COALESCE(SUM(credit), 0) AS t FROM customer_ledger
     WHERE tenant_id = $1 AND date = $2 AND credit > 0
       AND COALESCE(method, 'cash') = 'cash'
       AND COALESCE(note, '') NOT LIKE 'POS Payment%'`,
    [tenantId, date]
  );
  const khataCash = Number(kr.rows[0].t) || 0;
  const er = await clientOrQuery.query(
    `SELECT COALESCE(SUM(amount), 0) AS t FROM expenses
     WHERE tenant_id = $1 AND date = $2 AND COALESCE(payment_mode, 'cash') = 'cash'`,
    [tenantId, date]
  );
  const expenses = Number(er.rows[0].t) || 0;
  return Math.round((cashSales + khataCash - expenses) * 100) / 100;
}

// GET /api/dayclose?date= — close record if closed, else a preview
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = req.query.date || (await businessTodayFor({ query }, tid));
  const r = await query('SELECT * FROM day_closes WHERE tenant_id = $1 AND date = $2', [tid, date]);
  const row = r.rows[0];
  if (row) return res.json({ ...row, closed: true });
  res.json({ date, expected_cash: await expectedCash({ query }, tid, date), closed: false });
});

// POST /api/dayclose {counted_cash}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = await businessTodayFor({ query }, tid);
  const counted = Number((req.body || {}).counted_cash);
  if (!(counted >= 0)) return res.status(400).json({ error: 'counted_cash must be >= 0' });
  const er = await query('SELECT id FROM day_closes WHERE tenant_id = $1 AND date = $2', [tid, date]);
  if (er.rows[0]) return res.status(400).json({ error: 'Day is already closed' });

  const expected = await expectedCash({ query }, tid, date);
  const difference = counted - expected;

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO day_closes (tenant_id, date, expected_cash, counted_cash, difference, closed_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [tid, date, expected, counted, difference, req.user.id, nowIso()]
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
  res.status(201).json({ ok: true, date, expected_cash: expected, counted_cash: counted, difference });
});

export default router;
