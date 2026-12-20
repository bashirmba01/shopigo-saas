// Product batches: batch/expiry tracking with FEFO-aware expiry reporting.
// expiryReport(tenantId, days) is shared with the reports router.
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

export function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// GET /api/batches/expiry?days=90 -> {expired, near30, near90} with value
export async function expiryReport(tenantId, days = 90) {
  const today = todayKey();
  const d30 = addDays(today, 30);
  const dN = addDays(today, days);
  const base = `
    SELECT b.*, p.name AS product_name, p.purchase_rate,
           (b.qty * COALESCE(p.purchase_rate, 0)) AS value
    FROM product_batches b JOIN products p ON p.id = b.product_id AND p.tenant_id = $1
    WHERE b.tenant_id = $1 AND b.qty > 0 AND b.expiry_date IS NOT NULL`;
  const er = await query(`${base} AND b.expiry_date < $2 ORDER BY b.expiry_date`, [tenantId, today]);
  const n30 = await query(`${base} AND b.expiry_date >= $2 AND b.expiry_date <= $3 ORDER BY b.expiry_date`, [tenantId, today, d30]);
  const n90 = await query(`${base} AND b.expiry_date > $2 AND b.expiry_date <= $3 ORDER BY b.expiry_date`, [tenantId, d30, dN]);
  return { expired: er.rows, near30: n30.rows, near90: n90.rows, days };
}

router.get('/expiry', async (req, res) => {
  const days = Math.max(1, Number(req.query.days) || 90);
  res.json(await expiryReport(req.user.tenantId, days));
});

// GET /api/batches?product_id=
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { product_id } = req.query;
  let r;
  if (product_id) {
    r = await query(
      `SELECT b.*, p.name AS product_name FROM product_batches b JOIN products p ON p.id = b.product_id AND p.tenant_id = $1
       WHERE b.tenant_id = $1 AND b.product_id = $2 ORDER BY b.expiry_date`,
      [tid, Number(product_id)]
    );
  } else {
    r = await query(
      `SELECT b.*, p.name AS product_name FROM product_batches b JOIN products p ON p.id = b.product_id AND p.tenant_id = $1
       WHERE b.tenant_id = $1 ORDER BY b.expiry_date`,
      [tid]
    );
  }
  res.json(r.rows);
});

function validBatchInput(qty, expiry_date) {
  const q = Number(qty);
  if (!Number.isFinite(q) || q < 0) return 'qty must be a non-negative number';
  if (expiry_date && !/^\d{4}-\d{2}(-\d{2})?$/.test(String(expiry_date))) return 'expiry_date must be YYYY-MM or YYYY-MM-DD';
  return null;
}

// POST /api/batches {product_id, batch_no, expiry_date, qty}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { product_id, batch_no, expiry_date, qty } = req.body || {};
  const pid = Number(product_id);
  if (!pid) return res.status(400).json({ error: 'product_id is required' });
  const bad = validBatchInput(qty ?? 0, expiry_date);
  if (bad) return res.status(400).json({ error: bad });
  const pr = await query('SELECT id FROM products WHERE tenant_id = $1 AND id = $2', [tid, pid]);
  if (!pr.rows[0]) return res.status(400).json({ error: 'Product not found' });
  const ir = await query(
    'INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [tid, pid, batch_no || null, expiry_date || null, Number(qty) || 0, nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'batch.create', 'product_batches', newId, { product_id: pid, batch_no, expiry_date, qty }, tid); } catch {}
  res.status(201).json({ id: newId });
});

// PUT /api/batches/:id {qty, batch_no?, expiry_date?}
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const br = await query('SELECT id FROM product_batches WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!br.rows[0]) return res.status(404).json({ error: 'Batch not found' });
  const { qty, batch_no, expiry_date } = req.body || {};
  const bad = validBatchInput(qty ?? 0, expiry_date);
  if (bad) return res.status(400).json({ error: bad });
  const sets = [];
  const vals = [];
  if (qty !== undefined) { sets.push(`qty = $${vals.length + 1}`); vals.push(Number(qty) || 0); }
  if (batch_no !== undefined) { sets.push(`batch_no = $${vals.length + 1}`); vals.push(batch_no || null); }
  if (expiry_date !== undefined) { sets.push(`expiry_date = $${vals.length + 1}`); vals.push(expiry_date || null); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE product_batches SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'batch.update', 'product_batches', id, { qty, batch_no, expiry_date }, tid); } catch {}
  res.json({ ok: true });
});

// DELETE /api/batches/:id — admin only
router.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const br = await query('SELECT id FROM product_batches WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!br.rows[0]) return res.status(404).json({ error: 'Batch not found' });
  await query('DELETE FROM product_batches WHERE tenant_id = $1 AND id = $2', [tid, id]);
  try { await logAudit(req.user.id, 'batch.delete', 'product_batches', id, {}, tid); } catch {}
  res.json({ ok: true });
});

export default router;
