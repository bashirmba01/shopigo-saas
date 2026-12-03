// Purchasing: purchase orders (draft -> sent -> partial -> received) and GRN
// receiving. Receiving runs in ONE transaction: GRN rows, stock increments,
// batch creation, supplier balance increase, PO status rollup.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { fail, todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const VALID_STATUS = ['draft', 'sent', 'partial', 'received'];

function dayCompact() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

async function nextNo(client, tenantId, prefix, table, col) {
  const day = dayCompact();
  const like = `${prefix}-${day}-`;
  const r = await client.query(
    `SELECT ${col} AS n FROM ${table} WHERE tenant_id = $1 AND ${col} LIKE $2 ORDER BY ${col} DESC LIMIT 1`,
    [tenantId, like + '%']
  );
  const row = r.rows[0];
  let seq = 1;
  if (row && row.n) {
    const n = parseInt(String(row.n).slice(like.length), 10);
    if (Number.isFinite(n)) seq = n + 1;
  }
  return `${like}${String(seq).padStart(4, '0')}`;
}

async function lockNumberSeq(client, tenantId, prefix) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`numseq:${prefix}:${tenantId}`]);
}

// GET /api/purchase — POs with supplier name
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT po.*, s.name AS supplier_name,
       (SELECT COUNT(*) FROM purchase_order_items i WHERE i.tenant_id = $1 AND i.po_id = po.id) AS item_count
     FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id AND s.tenant_id = $1
     WHERE po.tenant_id = $1
     ORDER BY po.id DESC`,
    [tid]
  );
  res.json(r.rows);
});

// POST /api/purchase {supplier_id, expected_date, items:[{product_id,qty,rate}]}
router.post('/', async (req, res) => {
  const b = req.body || {};
  const tid = req.user.tenantId;
  const supplierId = Number(b.supplier_id);
  const items = b.items;
  if (!supplierId) return res.status(400).json({ error: 'supplier_id is required' });
  const sr = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND id = $2 AND is_active = true', [tid, supplierId]);
  if (!sr.rows[0]) return res.status(400).json({ error: 'Supplier not found or inactive' });
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const validated = [];
  for (const it of items) {
    const productId = Number(it.product_id);
    const qty = Number(it.qty);
    const rate = Number(it.rate);
    if (!productId || !(qty > 0) || !(rate >= 0)) {
      return res.status(400).json({ error: 'Each item needs product_id, qty > 0 and rate >= 0' });
    }
    const pr = await query('SELECT id, name FROM products WHERE tenant_id = $1 AND id = $2', [tid, productId]);
    const p = pr.rows[0];
    if (!p) return res.status(400).json({ error: `Product #${productId} not found` });
    validated.push({ product_id: productId, product_name: p.name, qty, rate, total: qty * rate });
  }
  const subtotal = validated.reduce((s, i) => s + i.total, 0);

  const client = await getClient();
  let poId;
  try {
    await client.query('BEGIN');
    await lockNumberSeq(client, tid, 'PO');
    const poNo = await nextNo(client, tid, 'PO', 'purchase_orders', 'po_no');
    const ir = await client.query(
      `INSERT INTO purchase_orders (tenant_id, po_no, supplier_id, status, expected_date, subtotal, created_by, created_at)
       VALUES ($1, $2, $3, 'draft', $4, $5, $6, $7) RETURNING id`,
      [tid, poNo, supplierId, b.expected_date || null, subtotal, req.user.id, nowIso()]
    );
    poId = ir.rows[0].id;
    for (const it of validated) {
      await client.query(
        'INSERT INTO purchase_order_items (tenant_id, po_id, product_id, qty, rate, received_qty, total) VALUES ($1, $2, $3, $4, $5, 0, $6)',
        [tid, poId, it.product_id, it.qty, it.rate, it.total]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }

  try { await logAudit(req.user.id, 'po.create', 'purchase_orders', poId, { supplier_id: supplierId, subtotal }, tid); } catch {}
  const por = await query('SELECT * FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, poId]);
  res.status(201).json({ ...por.rows[0], items: validated });
});

// GET /api/purchase/:id -> {po, items with product_name}
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const por = await query(
    `SELECT po.*, s.name AS supplier_name
     FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id AND s.tenant_id = $1
     WHERE po.tenant_id = $1 AND po.id = $2`,
    [tid, id]
  );
  const po = por.rows[0];
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  const ir = await query(
    `SELECT i.*, p.name AS product_name
     FROM purchase_order_items i LEFT JOIN products p ON p.id = i.product_id AND p.tenant_id = $1
     WHERE i.tenant_id = $1 AND i.po_id = $2 ORDER BY i.id`,
    [tid, id]
  );
  po.items = ir.rows;
  res.json({ po, items: po.items });
});

// PUT /api/purchase/:id {status}
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const por = await query('SELECT id FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!por.rows[0]) return res.status(404).json({ error: 'Purchase order not found' });
  const status = (req.body || {}).status;
  if (!VALID_STATUS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUS.join(', ')}` });
  }
  await query('UPDATE purchase_orders SET status = $1 WHERE tenant_id = $2 AND id = $3', [status, tid, id]);
  try { await logAudit(req.user.id, 'po.status', 'purchase_orders', id, { status }, tid); } catch {}
  res.json({ ok: true, status });
});

// POST /api/purchase/:id/receive {items:[{product_id, qty, batch_no?, expiry_date?}]}
router.post('/:id/receive', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const b = req.body || {};
  const items = b.items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const por = await client.query('SELECT * FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
    const po = por.rows[0];
    if (!po) fail(404, 'Purchase order not found');
    if (po.status === 'received') fail(400, 'Purchase order is already fully received');

    const pir = await client.query('SELECT * FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2', [tid, id]);
    const byProduct = new Map(pir.rows.map((i) => [i.product_id, i]));

    // Validate everything first.
    const validated = [];
    for (const it of items) {
      const productId = Number(it.product_id);
      const qty = Number(it.qty);
      if (!productId || !(qty > 0)) fail(400, 'Each item needs product_id and qty > 0');
      const poi = byProduct.get(productId);
      if (!poi) fail(400, `Product #${productId} is not on this purchase order`);
      if (Number(poi.received_qty) + qty > Number(poi.qty)) {
        fail(400, `Cannot receive ${qty} of product #${productId}: ordered ${poi.qty}, already received ${poi.received_qty}`);
      }
      validated.push({
        product_id: productId, qty, rate: Number(poi.rate),
        batch_no: it.batch_no || null, expiry_date: it.expiry_date || null,
      });
    }

    await lockNumberSeq(client, tid, 'GRN');
    const grnNo = await nextNo(client, tid, 'GRN', 'grn', 'grn_no');
    const gr = await client.query(
      'INSERT INTO grn (tenant_id, po_id, grn_no, received_by, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [tid, id, grnNo, req.user.id, nowIso()]
    );
    const grnId = gr.rows[0].id;

    let receivedValue = 0;
    for (const it of validated) {
      await client.query('INSERT INTO grn_items (tenant_id, grn_id, product_id, qty) VALUES ($1, $2, $3, $4)',
        [tid, grnId, it.product_id, it.qty]);
      await client.query('UPDATE purchase_order_items SET received_qty = received_qty + $1 WHERE tenant_id = $2 AND po_id = $3 AND product_id = $4',
        [it.qty, tid, id, it.product_id]);
      await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3',
        [it.qty, tid, it.product_id]);
      if (it.batch_no || it.expiry_date) {
        await client.query(
          'INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [tid, it.product_id, it.batch_no, it.expiry_date, it.qty, nowIso()]
        );
      }
      receivedValue += it.qty * it.rate;
    }

    // Supplier owes more: balance increases by received value.
    await client.query('UPDATE suppliers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3',
      [receivedValue, tid, po.supplier_id]);

    // Roll up PO status.
    const rem = await client.query(
      'SELECT COUNT(*) AS c FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2 AND received_qty < qty',
      [tid, id]
    );
    const newStatus = Number(rem.rows[0].c) === 0 ? 'received' : 'partial';
    await client.query('UPDATE purchase_orders SET status = $1 WHERE tenant_id = $2 AND id = $3', [newStatus, tid, id]);

    await client.query('COMMIT');

    const result = { grn_id: grnId, grn_no: grnNo, status: newStatus, received_value: receivedValue };
    try { await logAudit(req.user.id, 'po.receive', 'purchase_orders', id, result, tid); } catch {}
    res.status(201).json(result);
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    if (err.status === 404) return res.status(404).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
});

export default router;
