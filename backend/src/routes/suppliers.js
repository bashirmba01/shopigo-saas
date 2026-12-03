// Suppliers: list/create/update/soft-delete + payment recording (reduces balance).
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { nextVoucherNo } from '../vouchers.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/suppliers — active suppliers
router.get('/', async (req, res) => {
  const r = await query('SELECT * FROM suppliers WHERE tenant_id = $1 AND is_active = true ORDER BY name', [req.user.tenantId]);
  res.json(r.rows.map(flags01));
});

// POST /api/suppliers {name, phone, address}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, phone, address } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  const ir = await query(
    'INSERT INTO suppliers (tenant_id, name, phone, address, balance, is_active, created_at) VALUES ($1, $2, $3, $4, 0, true, $5) RETURNING id',
    [tid, String(name).trim(), phone || null, address || null, nowIso()]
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
  const amount = Number((req.body || {}).amount);
  const note = (req.body || {}).note || null;
  const payment_mode = (req.body || {}).payment_mode;
  if (!(amount > 0)) return res.status(400).json({ error: 'amount must be > 0' });
  const mode = ['cash', 'bank', 'transfer'].includes(payment_mode) ? payment_mode : 'cash';

  const client = await getClient();
  let paymentId, voucherNo;
  try {
    await client.query('BEGIN');
    voucherNo = await nextVoucherNo(client, tid);
    const ir = await client.query(
      'INSERT INTO supplier_payments (tenant_id, supplier_id, amount, date, note, voucher_no, payment_mode, by_user, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
      [tid, id, amount, todayKey(), note, voucherNo, mode, req.user.id, nowIso()]
    );
    await client.query('UPDATE suppliers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3', [amount, tid, id]);
    paymentId = ir.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }

  try { await logAudit(req.user.id, 'supplier.pay', 'suppliers', id, { payment_id: paymentId, amount, voucher_no: voucherNo }, tid); } catch {}
  res.status(201).json({ id: paymentId, supplier_id: id, amount, voucher_no: voucherNo });
});

export default router;
