// Suppliers: list/create/update/soft-delete + payment recording (reduces balance).
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { businessTodayFor } from '../businessDate.js';
import { round2, ledgerPaymentResult } from '../money.js';
import { nextVoucherNo } from '../vouchers.js';
import { logAudit } from '../audit.js';
import { scheduleDueState, scheduleSummary, round2 } from '../advancedAnalytics.js';
import { businessTodayFor } from '../businessDate.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/suppliers — active suppliers
router.get('/', async (req, res) => {
  const r = await query('SELECT * FROM suppliers WHERE tenant_id = $1 AND is_active = true ORDER BY name', [req.user.tenantId]);
  res.json(r.rows.map(flags01));
});

// POST /api/suppliers {name, phone, address, opening_balance}
// opening_balance is the payable carried into the system (negative =
// advance already paid to the supplier); it seeds balance exactly, the
// same way the SaaS fallback does — dropping it here silently zeroed
// opening payables created from the Suppliers screen.
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, phone, address, opening_balance } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  const opening = opening_balance === undefined || opening_balance === null || opening_balance === '' ? 0 : Number(opening_balance);
  if (!Number.isFinite(opening)) return res.status(400).json({ error: 'opening_balance must be a number' });
  const ir = await query(
    'INSERT INTO suppliers (tenant_id, name, phone, address, balance, is_active, created_at) VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING id',
    [tid, String(name).trim(), phone || null, address || null, round2(opening), nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'supplier.create', 'suppliers', newId, { name: String(name).trim() }, tid); } catch {}
  res.status(201).json({ id: newId });
});

// GET /api/suppliers/:id -> {supplier, payments[], purchases[]}
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const sr = await query('SELECT * FROM suppliers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const supplier = sr.rows[0];
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
  const pr = await query('SELECT * FROM supplier_payments WHERE tenant_id = $1 AND supplier_id = $2 ORDER BY id DESC', [tid, id]);
  const pur = await query(
    `SELECT po.*, (SELECT COUNT(*) FROM purchase_order_items i WHERE i.tenant_id = $1 AND i.po_id = po.id) AS item_count
     FROM purchase_orders po WHERE po.tenant_id = $1 AND po.supplier_id = $2 ORDER BY po.id DESC`,
    [tid, id]
  );
  res.json({ supplier: flags01(supplier), payments: pr.rows, purchases: pur.rows });
});

// PUT /api/suppliers/:id
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const sr = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!sr.rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  const { name, phone, address, is_active } = req.body || {};
  const sets = [];
  const vals = [];
  if (name !== undefined) { sets.push(`name = $${vals.length + 1}`); vals.push(String(name).trim()); }
  if (phone !== undefined) { sets.push(`phone = $${vals.length + 1}`); vals.push(phone || null); }
  if (address !== undefined) { sets.push(`address = $${vals.length + 1}`); vals.push(address || null); }
  if (is_active !== undefined) { sets.push(`is_active = $${vals.length + 1}`); vals.push(!!is_active); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE suppliers SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'supplier.update', 'suppliers', id, { name, phone, address, is_active }, tid); } catch {}
  res.json({ ok: true });
});

// DELETE /api/suppliers/:id — soft delete
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const sr = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!sr.rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  await query('UPDATE suppliers SET is_active = false WHERE tenant_id = $1 AND id = $2', [tid, id]);
  try { await logAudit(req.user.id, 'supplier.delete', 'suppliers', id, {}, tid); } catch {}
  res.json({ ok: true });
});

// POST /api/suppliers/:id/pay {amount, note, payment_mode} — record a payment, reduce balance
router.post('/:id/pay', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const sr = await query('SELECT id, name FROM suppliers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!sr.rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  const amount = round2((req.body || {}).amount);
  const note = (req.body || {}).note || null;
  const payment_mode = (req.body || {}).payment_mode;
  if (!(amount > 0)) return res.status(400).json({ error: 'amount must be > 0' });
  const mode = ['cash', 'bank', 'transfer'].includes(payment_mode) ? payment_mode : 'cash';

  const client = await getClient();
  let paymentId, voucherNo, result;
  try {
    await client.query('BEGIN');
    // Lock the supplier row: balance moves by exactly the payment
    // amount; paying more than the payable leaves an advance with the
    // supplier (negative balance), never a silent truncation. The
    // payment date is the tenant business date so day-close counts
    // cash supplier payments on the right day.
    const sr2 = await client.query('SELECT balance FROM suppliers WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, id]);
    result = ledgerPaymentResult(Number(sr2.rows[0].balance) || 0, amount);
    voucherNo = await nextVoucherNo(client, tid);
    const ir = await client.query(
      'INSERT INTO supplier_payments (tenant_id, supplier_id, amount, date, note, voucher_no, payment_mode, by_user, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
      [tid, id, amount, await businessTodayFor(client, tid), note, voucherNo, mode, req.user.id, nowIso()]
    );
    await client.query('UPDATE suppliers SET balance = $1 WHERE tenant_id = $2 AND id = $3', [result.balance, tid, id]);
    paymentId = ir.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }

  try { await logAudit(req.user.id, 'supplier.pay', 'suppliers', id, { payment_id: paymentId, amount, voucher_no: voucherNo }, tid); } catch {}
  res.status(201).json({ id: paymentId, supplier_id: id, amount, voucher_no: voucherNo, balance: result.balance, advance: result.advance });
});

// ---- Payment schedules + due alerts ---------------------------------------
function shapeSchedule(r, today) {
  return { ...r, amount: round2(r.amount), due_state: scheduleDueState(r.due_date, today, r.status) };
}

// GET /api/suppliers/schedules?status=  (all suppliers, with due_state)
router.get('/schedules/all', async (req, res) => {
  const tid = req.user.tenantId;
  const today = await businessTodayFor({ query }, tid);
  const r = await query(
    `SELECT sc.*, s.name AS supplier_name FROM supplier_schedules sc
     JOIN suppliers s ON s.id = sc.supplier_id AND s.tenant_id = $1
     WHERE sc.tenant_id = $1 ORDER BY sc.due_date ASC, sc.id ASC`,
    [tid]
  );
  const rows = r.rows.map((x) => shapeSchedule(x, today));
  res.json({ today, summary: scheduleSummary(r.rows, today), data: rows });
});

// GET /api/suppliers/schedules/due — overdue + due within 7 days (alerts)
router.get('/schedules/due', async (req, res) => {
  const tid = req.user.tenantId;
  const today = await businessTodayFor({ query }, tid);
  const r = await query(
    `SELECT sc.*, s.name AS supplier_name FROM supplier_schedules sc
     JOIN suppliers s ON s.id = sc.supplier_id AND s.tenant_id = $1
     WHERE sc.tenant_id = $1 AND sc.status = 'pending' ORDER BY sc.due_date ASC`,
    [tid]
  );
  const due = r.rows.map((x) => shapeSchedule(x, today)).filter((x) => x.due_state === 'overdue' || x.due_state === 'due_soon');
  res.json({ today, summary: scheduleSummary(r.rows, today), data: due });
});

// POST /api/suppliers/:id/schedules { due_date, amount, note }
router.post('/:id/schedules', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const sr = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!sr.rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  const due = String(req.body?.due_date || '').slice(0, 10);
  const amount = round2(req.body?.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return res.status(400).json({ error: 'due_date (YYYY-MM-DD) required' });
  if (!(amount > 0)) return res.status(400).json({ error: 'amount must be > 0' });
  const r = await query(
    `INSERT INTO supplier_schedules (tenant_id, supplier_id, due_date, amount, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [tid, id, due, amount, req.body?.note ? String(req.body.note).slice(0, 200) : null, req.user.id || null]
  );
  const today = await businessTodayFor({ query }, tid);
  res.status(201).json(shapeSchedule(r.rows[0], today));
});

// POST /api/suppliers/schedules/:scheduleId/pay { payment_mode } — settle a
// scheduled payment: records supplier_payment + reduces balance atomically.
router.post('/schedules/:scheduleId/pay', async (req, res) => {
  const tid = req.user.tenantId;
  const sid = Number(req.params.scheduleId);
  const mode = ['cash', 'bank', 'transfer'].includes(req.body?.payment_mode) ? req.body.payment_mode : 'cash';
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const sr = await client.query(
      `SELECT * FROM supplier_schedules WHERE tenant_id = $1 AND id = $2 AND status = 'pending' FOR UPDATE`,
      [tid, sid]
    );
    if (!sr.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'pending schedule not found' });
    }
    const sc = sr.rows[0];
    const voucherNo = await nextVoucherNo(client, tid);
    const ir = await client.query(
      'INSERT INTO supplier_payments (tenant_id, supplier_id, amount, date, note, voucher_no, payment_mode, by_user, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [tid, sc.supplier_id, sc.amount, todayKey(), `Scheduled payment #${sid}${sc.note ? `: ${sc.note}` : ''}`, voucherNo, mode, req.user.id, nowIso()]
    );
    await client.query('UPDATE suppliers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3', [sc.amount, tid, sc.supplier_id]);
    const ur = await client.query(
      `UPDATE supplier_schedules SET status = 'paid', paid_at = now(), supplier_payment_id = $1, updated_at = now()
       WHERE tenant_id = $2 AND id = $3 RETURNING *`,
      [ir.rows[0].id, tid, sid]
    );
    await client.query('COMMIT');
    const today = await businessTodayFor({ query }, tid);
    res.json({ ok: true, payment_id: ir.rows[0].id, voucher_no: voucherNo, schedule: shapeSchedule(ur.rows[0], today) });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// POST /api/suppliers/schedules/:scheduleId/cancel
router.post('/schedules/:scheduleId/cancel', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `UPDATE supplier_schedules SET status = 'cancelled', updated_at = now()
     WHERE tenant_id = $1 AND id = $2 AND status = 'pending' RETURNING *`,
    [tid, Number(req.params.scheduleId)]
  );
  if (!r.rows.length) return res.status(404).json({ error: 'pending schedule not found' });
  res.json({ ok: true });
});

export default router;
