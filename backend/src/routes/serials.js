// IMEI / serial registry (electronics pack): register units, sell them
// once, warranty lookups. Sale flow (saleService) marks units sold.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

function shape(r) {
  return {
    id: r.id, product_id: r.product_id, product_name: r.product_name || '',
    serial_no: r.serial_no, status: r.status, warehouse_id: r.warehouse_id || '',
    warranty_months: Number(r.warranty_months) || 0,
    invoice_no: r.invoice_no || '', customer_name: r.customer_name || '',
    sold_at: r.sold_at || null, created_at: r.created_at,
  };
}

// GET /api/serials?status=&product_id=&q=
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const conds = ['s.tenant_id = $1'];
  const params = [tid];
  if (req.query.status) { params.push(String(req.query.status)); conds.push(`s.status = $${params.length}`); }
  if (req.query.product_id) { params.push(Number(req.query.product_id)); conds.push(`s.product_id = $${params.length}`); }
  if (req.query.q) { params.push(`%${String(req.query.q)}%`); conds.push(`s.serial_no ILIKE $${params.length}`); }
  const r = await query(
    `SELECT s.*, p.name AS product_name FROM imei_serials s
     LEFT JOIN products p ON p.id = s.product_id AND p.tenant_id = $1
     WHERE ${conds.join(' AND ')} ORDER BY s.created_at DESC`,
    params
  );
  res.json(r.rows.map(shape));
});

// POST /api/serials { product_id, serial_no, warranty_months?, warehouse_id? }
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};
  const serialNo = String(b.serial_no || '').trim();
  const productId = Number(b.product_id);
  if (!serialNo || !productId) return res.status(400).json({ error: 'product_id and serial_no are required' });
  const pr = await query('SELECT id, name, warranty_months FROM products WHERE tenant_id = $1 AND id = $2', [tid, productId]);
  if (!pr.rows[0]) return res.status(404).json({ error: 'Product not found' });
  try {
    const r = await query(
      `INSERT INTO imei_serials (tenant_id, product_id, serial_no, status, warranty_months, warehouse_id)
       VALUES ($1, $2, $3, 'in_stock', $4, $5) RETURNING *`,
      [tid, productId, serialNo, b.warranty_months != null ? Math.max(0, Number(b.warranty_months) || 0) : (Number(pr.rows[0].warranty_months) || 0), b.warehouse_id || null]
    );
    res.status(201).json(shape({ ...r.rows[0], product_name: pr.rows[0].name }));
  } catch (err) {
    if (err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''))) {
      return res.status(409).json({ error: `Serial already registered: ${serialNo}` });
    }
    throw err;
  }
});

// DELETE /api/serials/:id — only in-stock units (sold history stays)
router.delete('/:id', async (req, res) => {
  const r = await query('SELECT id, status FROM imei_serials WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, Number(req.params.id)]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Serial not found' });
  if (r.rows[0].status !== 'in_stock') return res.status(400).json({ error: 'Sold serials cannot be deleted' });
  await query('DELETE FROM imei_serials WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, Number(req.params.id)]);
  res.json({ ok: true });
});

export default router;
