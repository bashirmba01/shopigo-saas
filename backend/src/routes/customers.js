// Customers: CRUD, ledger with running balance, payments, write-offs
// (write-off needs the 'write-off' permission).
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { requirePermission } from '../permissions.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';
import { validateProofUrl, validateProofType } from '../proof.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/customers — active customers
router.get('/', async (req, res) => {
  const r = await query('SELECT * FROM customers WHERE tenant_id = $1 AND is_active = true ORDER BY name', [req.user.tenantId]);
  res.json(r.rows.map(flags01));
});

const PRICE_TIERS = ['retail', 'wholesale', 'distributor'];
function validTier(v) {
  const t = String(v || '').trim().toLowerCase();
  return PRICE_TIERS.includes(t) ? t : null;
}

// POST /api/customers {name, phone, address, credit_limit, price_tier}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, phone, address, credit_limit, price_tier } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  if (price_tier !== undefined && price_tier !== null && price_tier !== '' && !validTier(price_tier)) {
    return res.status(400).json({ error: `price_tier must be one of: ${PRICE_TIERS.join(', ')}` });
  }
  const ir = await query(
    `INSERT INTO customers (tenant_id, name, phone, address, credit_limit, price_tier, balance, loyalty_points, is_active, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, 0, true, $7) RETURNING id`,
    [tid, String(name).trim(), phone || null, address || null, Number(credit_limit) || 0, validTier(price_tier) || 'retail', nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'customer.create', 'customers', newId, { name: String(name).trim() }, tid); } catch {}
  res.status(201).json({ id: newId });
});

// GET /api/customers/:id -> {customer, ledger[] with running balance}
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const cr = await query('SELECT * FROM customers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const customer = cr.rows[0];
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  const lr = await query('SELECT * FROM customer_ledger WHERE tenant_id = $1 AND customer_id = $2 ORDER BY id ASC', [tid, id]);
  let running = 0;
  const ledger = lr.rows.map((r) => {
    running += (Number(r.debit) || 0) - (Number(r.credit) || 0);
    return { ...r, running_balance: running };
  });
  res.json({ customer: flags01(customer), ledger });
});

// PUT /api/customers/:id
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const cr = await query('SELECT id FROM customers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!cr.rows[0]) return res.status(404).json({ error: 'Customer not found' });
  const { name, phone, address, credit_limit, is_active, price_tier } = req.body || {};
  if (price_tier !== undefined && price_tier !== null && price_tier !== '' && !validTier(price_tier)) {
    return res.status(400).json({ error: `price_tier must be one of: ${PRICE_TIERS.join(', ')}` });
  }
  const sets = [];
  const vals = [];
  if (name !== undefined) { sets.push(`name = $${vals.length + 1}`); vals.push(String(name).trim()); }
  if (phone !== undefined) { sets.push(`phone = $${vals.length + 1}`); vals.push(phone || null); }
  if (address !== undefined) { sets.push(`address = $${vals.length + 1}`); vals.push(address || null); }
  if (credit_limit !== undefined) { sets.push(`credit_limit = $${vals.length + 1}`); vals.push(Number(credit_limit) || 0); }
  if (price_tier !== undefined) { sets.push(`price_tier = $${vals.length + 1}`); vals.push(validTier(price_tier) || 'retail'); }
  if (is_active !== undefined) { sets.push(`is_active = $${vals.length + 1}`); vals.push(!!is_active); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE customers SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'customer.update', 'customers', id, { name, phone, address, credit_limit, is_active }, tid); } catch {}
  res.json({ ok: true });
});

// DELETE /api/customers/:id — soft delete
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const cr = await query('SELECT id FROM customers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!cr.rows[0]) return res.status(404).json({ error: 'Customer not found' });
  await query('UPDATE customers SET is_active = false WHERE tenant_id = $1 AND id = $2', [tid, id]);
  try { await logAudit(req.user.id, 'customer.delete', 'customers', id, {}, tid); } catch {}
  res.json({ ok: true });
});

async function runLedgerTx(tid, id, amount, ref, note, method = 'cash', proof = null) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, method, proof_url, proof_type, created_at) VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8, $9, $10)',
      [tid, id, todayKey(), ref, amount, note, method, proof?.url || null, proof?.type || null, nowIso()]
    );
    await client.query('UPDATE customers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3', [amount, tid, id]);
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

// POST /api/customers/:id/pay {amount, ref, note, method} — payment reduces balance.
// method (cash/card/transfer) is recorded so day-close counts only cash receipts.
router.post('/:id/pay', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const cr = await query('SELECT id, name FROM customers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!cr.rows[0]) return res.status(404).json({ error: 'Customer not found' });
  const amount = Number((req.body || {}).amount);
  const ref = (req.body || {}).ref || null;
  const note = (req.body || {}).note || null;
  const method = ['cash', 'card', 'transfer'].includes(String((req.body || {}).method || '').toLowerCase())
    ? String(req.body.method).toLowerCase()
    : 'cash';
  if (!(amount > 0)) return res.status(400).json({ error: 'amount must be > 0' });

  // Optional khata proof (cheque/bill photo) attached to this payment.
  const pv = validateProofUrl((req.body || {}).proof_url);
  if (!pv.ok) return res.status(400).json({ error: pv.error });
  const pt = validateProofType((req.body || {}).proof_type);
  if (!pt.ok) return res.status(400).json({ error: pt.error });
  const proof = pv.url ? { url: pv.url, type: pt.type || 'other' } : null;

  await runLedgerTx(tid, id, amount, ref, note, method, proof);

  try { await logAudit(req.user.id, 'customer.pay', 'customers', id, { amount, ref, proof_type: proof?.type || null }, tid); } catch {}
  res.status(201).json({ ok: true, customer_id: id, amount, proof_url: proof?.url || null });
});

// POST /api/customers/:id/ledger/:entryId/proof {proof_url, proof_type} —
// attach (or replace) the proof photo on an existing ledger entry, e.g. a
// cheque photo received after the payment was recorded.
router.post('/:id/ledger/:entryId/proof', async (req, res) => {
  const id = Number(req.params.id);
  const entryId = Number(req.params.entryId);
  const tid = req.user.tenantId;
  const pv = validateProofUrl((req.body || {}).proof_url);
  if (!pv.ok || !pv.url) return res.status(400).json({ error: pv.ok ? 'proof_url is required' : pv.error });
  const pt = validateProofType((req.body || {}).proof_type);
  if (!pt.ok) return res.status(400).json({ error: pt.error });

  const r = await query(
    'UPDATE customer_ledger SET proof_url = $1, proof_type = $2 WHERE tenant_id = $3 AND customer_id = $4 AND id = $5 RETURNING id',
    [pv.url, pt.type || 'other', tid, id, entryId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: 'Ledger entry not found' });
  try { await logAudit(req.user.id, 'customer.proof', 'customers', id, { entry_id: entryId, proof_type: pt.type || 'other' }, tid); } catch {}
  res.json({ ok: true, entry_id: entryId, proof_url: pv.url, proof_type: pt.type || 'other' });
});

// POST /api/customers/:id/write-off {amount, note} — forgive balance (permission-guarded)
router.post('/:id/write-off', requirePermission('write-off'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const cr = await query('SELECT id, name FROM customers WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!cr.rows[0]) return res.status(404).json({ error: 'Customer not found' });
  const amount = Number((req.body || {}).amount);
  const note = (req.body || {}).note || null;
  if (!(amount > 0)) return res.status(400).json({ error: 'amount must be > 0' });

  await runLedgerTx(tid, id, amount, 'WRITE-OFF', note ? `Write-off: ${note}` : 'Write-off', 'writeoff');

  try { await logAudit(req.user.id, 'customer.writeoff', 'customers', id, { amount, note }, tid); } catch {}
  res.json({ ok: true, customer_id: id, amount });
});

export default router;
