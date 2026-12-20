// Purchasing: purchase orders (draft -> sent -> partial -> received) and GRN
// receiving. Receiving runs in ONE transaction: GRN rows, stock increments,
// batch creation, supplier balance increase, PO status rollup.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { fail } from '../saleService.js';
import { businessTodayFor } from '../businessDate.js';
import {
  round2, aggregateReceive, aggregateReturn, rollupPoStatus, poTransitionAllowed,
  weightedAverageCost, costAfterReturn,
} from '../money.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const VALID_STATUS = ['draft', 'sent', 'partial', 'received'];

// PO/GRN/RTN numbers carry the tenant's business date (PKT), not the
// server's UTC date — a 00:30 PKT receipt belongs to that PKT day.
async function dayCompact(client, tenantId) {
  return (await businessTodayFor(client, tenantId)).replace(/-/g, '');
}

async function nextNo(client, tenantId, prefix, table, col) {
  const day = await dayCompact(client, tenantId);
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

  // A PO may be saved as draft or sent; partial/received are earned by
  // GRN receiving only, never declared at creation.
  const status = b.status === 'sent' ? 'sent' : 'draft';

  const validated = [];
  const seenProducts = new Set();
  for (const it of items) {
    const productId = Number(it.product_id);
    const qty = Number(it.qty);
    const rate = Number(it.rate);
    if (!productId || !(qty > 0) || !(rate >= 0)) {
      return res.status(400).json({ error: 'Each item needs product_id, qty > 0 and rate >= 0' });
    }
    // One line per product: duplicate lines would make receive-time
    // rate/qty lookup ambiguous (last line wins) and misprice stock.
    if (seenProducts.has(productId)) {
      return res.status(400).json({ error: `Duplicate line for product #${productId} — combine the quantities into one line` });
    }
    seenProducts.add(productId);
    const pr = await query('SELECT id, name FROM products WHERE tenant_id = $1 AND id = $2', [tid, productId]);
    const p = pr.rows[0];
    if (!p) return res.status(400).json({ error: `Product #${productId} not found` });
    validated.push({ product_id: productId, product_name: p.name, qty, rate: round2(rate), total: round2(qty * rate) });
  }
  const subtotal = round2(validated.reduce((s, i) => s + i.total, 0));

  const client = await getClient();
  let poId;
  try {
    await client.query('BEGIN');
    await lockNumberSeq(client, tid, 'PO');
    const poNo = await nextNo(client, tid, 'PO', 'purchase_orders', 'po_no');
    const ir = await client.query(
      `INSERT INTO purchase_orders (tenant_id, po_no, supplier_id, status, expected_date, subtotal, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [tid, poNo, supplierId, status, b.expected_date || null, subtotal, req.user.id, nowIso()]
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

// GET /api/purchase/:id -> {po, items with product_name, returns[]}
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
  // Purchase returns are GRN rows numbered RTN-* (no separate table).
  const rr = await query(
    `SELECT g.id, g.grn_no, g.created_at, gi.product_id, gi.qty, p.name AS product_name
     FROM grn g JOIN grn_items gi ON gi.grn_id = g.id AND gi.tenant_id = $1
     LEFT JOIN products p ON p.id = gi.product_id AND p.tenant_id = $1
     WHERE g.tenant_id = $1 AND g.po_id = $2 AND g.grn_no LIKE 'RTN-%' ORDER BY g.id DESC`,
    [tid, id]
  );
  res.json({ po, items: po.items, returns: rr.rows });
});

// PUT /api/purchase/:id {status} — manual moves are draft<->sent only.
// partial/received are derived from received quantities by GRN receive
// and purchase return; setting them by hand would mark goods received
// with no stock or payable movement (or reopen a received PO and let
// it be received — and charged — twice).
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const por = await query('SELECT id, status FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!por.rows[0]) return res.status(404).json({ error: 'Purchase order not found' });
  const status = (req.body || {}).status;
  if (!VALID_STATUS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUS.join(', ')}` });
  }
  const from = por.rows[0].status;
  if (!poTransitionAllowed(from, status)) {
    return res.status(400).json({ error: `Cannot move a ${from} purchase order to ${status} manually — partial/received are set by receiving or returning goods` });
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

    // Validate everything first, aggregating duplicate product rows so
    // split-batch receipts cannot slip past the over-receive guard.
    let validated;
    try {
      validated = aggregateReceive(items, pir.rows).rows;
    } catch (e) {
      fail(e.status || 400, e.message);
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
      const lineValue = round2(it.qty * it.rate);
      await client.query('INSERT INTO grn_items (tenant_id, grn_id, product_id, qty) VALUES ($1, $2, $3, $4)',
        [tid, grnId, it.product_id, it.qty]);
      await client.query('UPDATE purchase_order_items SET received_qty = received_qty + $1 WHERE tenant_id = $2 AND po_id = $3 AND product_id = $4',
        [it.qty, tid, id, it.product_id]);
      // Stock AND cost move together: purchase_rate becomes the
      // weighted-average cost, so profit COGS and stock value price
      // the new units at what they actually cost.
      const pr = await client.query('SELECT stock_qty, purchase_rate FROM products WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, it.product_id]);
      const prod = pr.rows[0];
      const newCost = weightedAverageCost({
        stockQty: Number(prod?.stock_qty) || 0, costRate: Number(prod?.purchase_rate) || 0,
        addUnits: it.qty, addValue: lineValue,
      });
      await client.query('UPDATE products SET stock_qty = stock_qty + $1, purchase_rate = $2 WHERE tenant_id = $3 AND id = $4',
        [it.qty, newCost, tid, it.product_id]);
      if (it.batch_no || it.expiry_date) {
        await client.query(
          'INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [tid, it.product_id, it.batch_no, it.expiry_date, it.qty, nowIso()]
        );
      }
      receivedValue = round2(receivedValue + lineValue);
    }

    // Supplier owes more: balance increases by received value.
    await client.query('UPDATE suppliers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3',
      [receivedValue, tid, po.supplier_id]);

    // Roll up PO status from the fresh received quantities.
    const fresh = await client.query('SELECT qty, received_qty FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2', [tid, id]);
    const newStatus = rollupPoStatus(fresh.rows, po.status);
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

// POST /api/purchase/:id/return {items:[{product_id, qty}]} — send
// received goods back to the supplier. One transaction: RTN record
// (grn row numbered RTN-*), received_qty and stock decrease, batch
// quantities decrease, supplier payable decreases by qty × PO rate,
// average cost re-pools without the returned value, status re-rolls.
router.post('/:id/return', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const items = (req.body || {}).items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const por = await client.query('SELECT * FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
    const po = por.rows[0];
    if (!po) fail(404, 'Purchase order not found');
    if (po.status !== 'partial' && po.status !== 'received') {
      fail(400, 'Only a partially or fully received purchase order can be returned');
    }

    const pir = await client.query('SELECT * FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2', [tid, id]);
    let validated;
    try {
      validated = aggregateReturn(items, pir.rows).rows;
    } catch (e) {
      fail(e.status || 400, e.message);
    }

    // Stock guard: goods already sold cannot be returned.
    const totals = new Map();
    for (const it of validated) totals.set(it.product_id, (totals.get(it.product_id) || 0) + it.qty);
    for (const [productId, qty] of totals) {
      const pr = await client.query('SELECT stock_qty FROM products WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, productId]);
      const onHand = Number(pr.rows[0]?.stock_qty) || 0;
      if (qty > onHand) {
        fail(400, `Cannot return ${qty} of product #${productId}: only ${onHand} in stock (the rest is already sold)`);
      }
    }

    await lockNumberSeq(client, tid, 'RTN');
    const rtnNo = await nextNo(client, tid, 'RTN', 'grn', 'grn_no');
    const gr = await client.query(
      'INSERT INTO grn (tenant_id, po_id, grn_no, received_by, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [tid, id, rtnNo, req.user.id, nowIso()]
    );
    const rtnId = gr.rows[0].id;

    let returnedValue = 0;
    for (const it of validated) {
      const lineValue = round2(it.qty * it.rate);
      await client.query('INSERT INTO grn_items (tenant_id, grn_id, product_id, qty) VALUES ($1, $2, $3, $4)',
        [tid, rtnId, it.product_id, it.qty]);
      await client.query('UPDATE purchase_order_items SET received_qty = received_qty - $1 WHERE tenant_id = $2 AND po_id = $3 AND product_id = $4',
        [it.qty, tid, id, it.product_id]);
      const pr = await client.query('SELECT stock_qty, purchase_rate FROM products WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, it.product_id]);
      const prod = pr.rows[0];
      const newCost = costAfterReturn({
        stockQty: Number(prod?.stock_qty) || 0, costRate: Number(prod?.purchase_rate) || 0,
        returnUnits: it.qty, returnValue: lineValue,
      });
      await client.query('UPDATE products SET stock_qty = stock_qty - $1, purchase_rate = $2 WHERE tenant_id = $3 AND id = $4',
        [it.qty, newCost, tid, it.product_id]);
      // Batch rows leave with the goods: drain latest-expiry batches
      // first so FEFO selling order for what remains is undisturbed.
      const br = await client.query(
        `SELECT id, qty FROM product_batches
         WHERE tenant_id = $1 AND product_id = $2 AND qty > 0
         ORDER BY CASE WHEN expiry_date IS NULL THEN 0 ELSE 1 END, expiry_date DESC, id DESC FOR UPDATE`,
        [tid, it.product_id]
      );
      let need = it.qty;
      for (const b of br.rows) {
        if (need <= 0) break;
        const take = Math.min(need, Number(b.qty));
        await client.query('UPDATE product_batches SET qty = qty - $1 WHERE tenant_id = $2 AND id = $3', [take, tid, b.id]);
        need -= take;
      }
      returnedValue = round2(returnedValue + lineValue);
    }

    // Supplier is owed less by the returned value.
    await client.query('UPDATE suppliers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3',
      [returnedValue, tid, po.supplier_id]);

    const fresh = await client.query('SELECT qty, received_qty FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2', [tid, id]);
    const newStatus = rollupPoStatus(fresh.rows, po.status);
    await client.query('UPDATE purchase_orders SET status = $1 WHERE tenant_id = $2 AND id = $3', [newStatus, tid, id]);

    await client.query('COMMIT');

    const result = { return_id: rtnId, return_no: rtnNo, status: newStatus, returned_value: returnedValue };
    try { await logAudit(req.user.id, 'po.return', 'purchase_orders', id, result, tid); } catch {}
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

// DELETE /api/purchase/:id — only an unreceived draft/sent PO can be
// deleted; deleting a received PO would orphan the stock it added and
// the payable it created (return the goods instead).
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const por = await client.query('SELECT id, status FROM purchase_orders WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, id]);
    const po = por.rows[0];
    if (!po) fail(404, 'Purchase order not found');
    const rr = await client.query(
      'SELECT COALESCE(SUM(received_qty), 0) AS t FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2',
      [tid, id]
    );
    if ((po.status !== 'draft' && po.status !== 'sent') || Number(rr.rows[0].t) > 0) {
      fail(400, 'Only an unreceived draft/sent purchase order can be deleted — return received goods instead');
    }
    await client.query('DELETE FROM purchase_order_items WHERE tenant_id = $1 AND po_id = $2', [tid, id]);
    await client.query('DELETE FROM purchase_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    if (err.status === 404) return res.status(404).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'po.delete', 'purchase_orders', id, {}, tid); } catch {}
  res.json({ ok: true });
});

export default router;
