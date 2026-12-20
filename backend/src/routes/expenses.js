// Expenses: record/list business expenses. Deleting is admin-only.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { businessTodayFor } from '../businessDate.js';
import { round2 } from '../money.js';
import { nextVoucherNo } from '../vouchers.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/expenses?date=&from=&to=
router.get('/', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const { date, from, to } = req.query;
  const conds = ['e.tenant_id = $1'];
  const vals = [tid];
  if (date) { conds.push(`e.date = $${vals.length + 1}`); vals.push(date); }
  if (from) { conds.push(`e.date >= $${vals.length + 1}`); vals.push(from); }
  if (to) { conds.push(`e.date <= $${vals.length + 1}`); vals.push(to); }
  const where = `WHERE ${conds.join(' AND ')}`;
  const r = await query(
    `SELECT e.*, u.username AS by_username FROM expenses e LEFT JOIN users u ON u.id = e.by_user AND u.tenant_id = $1 ${where} ORDER BY e.date DESC, e.id DESC`,
    vals
  );
  const total = round2(r.rows.reduce((s, row) => s + (Number(row.amount) || 0), 0));
  res.json({ data: r.rows, total });
});

// POST /api/expenses {date, category, amount, note, payment_mode, paid_to}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const { date, category, amount, note, payment_mode, paid_to } = req.body || {};
  const amt = round2(amount);
  if (!(amt > 0)) return res.status(400).json({ error: 'amount must be > 0' });
  if (date !== undefined && date !== null && date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }
  const mode = ['cash', 'bank', 'transfer'].includes(payment_mode) ? payment_mode : 'cash';
  const client = await getClient();
  let newId, voucherNo;
  try {
    await client.query('BEGIN');
    voucherNo = await nextVoucherNo(client, tid);
    const ir = await client.query(
      'INSERT INTO expenses (tenant_id, date, category, amount, note, by_user, voucher_no, payment_mode, paid_to, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id',
      [tid, date || (await businessTodayFor(client, tid)), category || null, amt, note || null, req.user.id, voucherNo, mode, paid_to || category || null, nowIso()]
    );
    newId = ir.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'expense.create', 'expenses', newId, { category, amount: amt, voucher_no: voucherNo }, tid); } catch {}
  res.status(201).json({ id: newId, voucher_no: voucherNo });
});

// DELETE /api/expenses/:id — admin or manager
router.delete('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId || req.user.tenant_id;
  const er = await query('SELECT id FROM expenses WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!er.rows[0]) return res.status(404).json({ error: 'Expense not found' });
  await query('DELETE FROM expenses WHERE tenant_id = $1 AND id = $2', [tid, id]);
  try { await logAudit(req.user.id, 'expense.delete', 'expenses', id, {}, tid); } catch {}
  res.json({ ok: true });
});

export default router;
