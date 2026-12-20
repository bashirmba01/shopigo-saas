// Hotel: rooms, folios, folio charges, check-in / check-out.
// Checkout closes the folio, posts the total as a real sale (shared sale
// logic) and marks the room dirty — all in ONE transaction.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { prepareSale, insertSaleTx, fail } from '../saleService.js';
import { logAudit } from '../audit.js';
import { businessTodayFor } from '../businessDate.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const ROOM_STATUS = ['vacant', 'occupied', 'dirty'];

async function roomChargesProductId(clientOrQuery, tenantId) {
  const r = await clientOrQuery.query("SELECT id FROM products WHERE tenant_id = $1 AND sku = 'HOT-001'", [tenantId]);
  return r.rows[0] ? r.rows[0].id : null;
}

function isUniqueViolation(err) {
  return err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''));
}

// GET /api/hotel/rooms
router.get('/rooms', async (req, res) => {
  const r = await query('SELECT * FROM rooms WHERE tenant_id = $1 ORDER BY number', [req.user.tenantId]);
  res.json(r.rows);
});

// POST /api/hotel/rooms {number, type, rate}
router.post('/rooms', async (req, res) => {
  const tid = req.user.tenantId;
  const { number, type, rate } = req.body || {};
  if (!number || !String(number).trim()) return res.status(400).json({ error: 'number is required' });
  try {
    const ir = await query(
      "INSERT INTO rooms (tenant_id, number, type, status, rate) VALUES ($1, $2, $3, 'vacant', $4) RETURNING id",
      [tid, String(number).trim(), type || null, Number(rate) || 0]
    );
    const newId = ir.rows[0].id;
    try { await logAudit(req.user.id, 'room.create', 'rooms', newId, { number }, tid); } catch {}
    res.status(201).json({ id: newId });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(400).json({ error: 'Room number already exists' });
    }
    throw err;
  }
});

// PUT /api/hotel/rooms/:id {status, number?, type?, rate?}
router.put('/rooms/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const rr = await query('SELECT id FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!rr.rows[0]) return res.status(404).json({ error: 'Room not found' });
  const { status, number, type, rate } = req.body || {};
  if (status !== undefined && !ROOM_STATUS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${ROOM_STATUS.join(', ')}` });
  }
  const sets = [];
  const vals = [];
  if (status !== undefined) { sets.push(`status = $${vals.length + 1}`); vals.push(status); }
  if (number !== undefined) { sets.push(`number = $${vals.length + 1}`); vals.push(String(number).trim()); }
  if (type !== undefined) { sets.push(`type = $${vals.length + 1}`); vals.push(type || null); }
  if (rate !== undefined) { sets.push(`rate = $${vals.length + 1}`); vals.push(Number(rate) || 0); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  try {
    await query(`UPDATE rooms SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(400).json({ error: 'Room number already exists' });
    }
    throw err;
  }
  try { await logAudit(req.user.id, 'room.update', 'rooms', id, { status, number, type, rate }, tid); } catch {}
  res.json({ ok: true });
});

async function openFolio(clientOrQuery, tenantId, roomId) {
  const r = await clientOrQuery.query(
    "SELECT * FROM room_folios WHERE tenant_id = $1 AND room_id = $2 AND status = 'open' ORDER BY id DESC LIMIT 1",
    [tenantId, roomId]
  );
  return r.rows[0] || null;
}

// POST /api/hotel/rooms/:id/checkin {customer_name}
router.post('/rooms/:id/checkin', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const rr = await query('SELECT * FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const room = rr.rows[0];
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (room.status !== 'vacant') return res.status(400).json({ error: `Room is ${room.status}, only vacant rooms can be checked in` });
  const customerName = (req.body || {}).customer_name || 'Walk-in';

  const client = await getClient();
  let folioId;
  try {
    await client.query('BEGIN');
    const ir = await client.query(
      "INSERT INTO room_folios (tenant_id, room_id, customer_name, status, created_at) VALUES ($1, $2, $3, 'open', $4) RETURNING id",
      [tid, id, customerName, nowIso()]
    );
    await client.query("UPDATE rooms SET status = 'occupied' WHERE tenant_id = $1 AND id = $2", [tid, id]);
    folioId = ir.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }

  try { await logAudit(req.user.id, 'room.checkin', 'rooms', id, { folio_id: folioId, customer_name: customerName }, tid); } catch {}
  res.status(201).json({ ok: true, folio_id: folioId, room_id: id });
});

// GET /api/hotel/rooms/:id/folio -> {folio, charges, total}
router.get('/rooms/:id/folio', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const rr = await query('SELECT id FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!rr.rows[0]) return res.status(404).json({ error: 'Room not found' });
  const folio = await openFolio({ query }, tid, id);
  if (!folio) return res.status(404).json({ error: 'No open folio for this room' });
  const cr = await query('SELECT * FROM room_folio_charges WHERE tenant_id = $1 AND folio_id = $2 ORDER BY id', [tid, folio.id]);
  const total = cr.rows.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  res.json({ folio, charges: cr.rows, total });
});

// POST /api/hotel/rooms/:id/charge {kind, amount, note, ref_id?}
router.post('/rooms/:id/charge', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const rr = await query('SELECT id FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!rr.rows[0]) return res.status(404).json({ error: 'Room not found' });
  const folio = await openFolio({ query }, tid, id);
  if (!folio) return res.status(400).json({ error: 'No open folio for this room' });
  const { kind, amount, note, ref_id } = req.body || {};
  const amt = Number(amount);
  if (!(amt > 0)) return res.status(400).json({ error: 'amount must be > 0' });
  const ir = await query(
    'INSERT INTO room_folio_charges (tenant_id, folio_id, kind, ref_id, amount, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [tid, folio.id, kind || 'misc', ref_id ?? null, amt, note || null, nowIso()]
  );
  try { await logAudit(req.user.id, 'folio.charge', 'room_folios', folio.id, { kind, amount: amt }, tid); } catch {}
  res.status(201).json({ id: ir.rows[0].id, folio_id: folio.id });
});

// POST /api/hotel/rooms/:id/checkout {payment_method}
// ONE transaction: close folio -> create sale for the folio total -> room dirty.
router.post('/rooms/:id/checkout', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const rr = await query('SELECT * FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const room = rr.rows[0];
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const folio = await openFolio(client, tid, id);
    if (!folio) { fail(400, 'No open folio for this room'); }

    const cr = await client.query('SELECT * FROM room_folio_charges WHERE tenant_id = $1 AND folio_id = $2', [tid, folio.id]);
    const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const total = round2(cr.rows.reduce((s, c) => s + (Number(c.amount) || 0), 0));
    if (!(total > 0)) fail(400, 'Folio has no charges to bill');

    // Revenue must be counted ONCE. Charges with kind='sale' are POS
    // room sales that ALREADY exist as sales (revenue counted, due
    // outstanding). Billing the full folio total as a new sale counted
    // them twice. Settlement instead:
    //  1. non-sale charges (room rent, misc) -> ONE new settlement sale;
    //  2. each kind='sale' charge -> settle its existing sale's due
    //     with a payment leg dated now (cash/card reaches day-close;
    //     credit moves the due onto the customer's khata).
    const saleCharges = cr.rows.filter((c) => c.kind === 'sale' && c.ref_id);
    const otherCharges = cr.rows.filter((c) => !(c.kind === 'sale' && c.ref_id));
    const otherTotal = round2(otherCharges.reduce((s, c) => s + (Number(c.amount) || 0), 0));
    const payMethod = String((req.body || {}).payment_method || 'cash').toLowerCase();
    if (!['cash', 'card', 'credit'].includes(payMethod)) fail(400, 'payment_method must be cash, card or credit');

    // Load the POS room sales to settle (must exist, not voided).
    const settleSales = [];
    for (const c of saleCharges) {
      const sr = await client.query('SELECT * FROM sales WHERE tenant_id = $1 AND id = $2', [tid, c.ref_id]);
      const s = sr.rows[0];
      if (!s || s.voided) continue; // voided sales already removed their charge; stale rows settle nothing
      settleSales.push(s);
    }
    if (payMethod === 'credit' && settleSales.some((s) => !s.customer_id && Number(s.due_amount) > 0)) {
      fail(400, 'Credit checkout needs a customer on the room sales (khata) — collect cash/card or attach a customer first');
    }

    let sale = null;
    if (otherTotal > 0) {
      const chargeProductId = await roomChargesProductId(client, tid);
      if (!chargeProductId) fail(500, 'Room Charges product (HOT-001) is not seeded');
      const prep = await prepareSale(client, tid, {
        items: [{ product_id: chargeProductId, qty: 1, rate: otherTotal }],
        payment_method: payMethod,
        customer_name: folio.customer_name || 'Walk-in',
        room_id: id,
        branch_id: req.user.branchId,
        cashier_id: req.user.id,
      });
      // skipRoomCharge: the folio is being closed; no new folio charge.
      sale = await insertSaleTx(client, prep, { skipRoomCharge: true });
    }

    // Settle each POS room sale: payment leg for its outstanding due.
    const settledSaleIds = [];
    for (const s of settleSales) {
      const due = round2(s.due_amount);
      if (due > 0) {
        await client.query(
          'INSERT INTO sale_payments (tenant_id, sale_id, method, amount, created_at) VALUES ($1, $2, $3, $4, $5)',
          [tid, s.id, payMethod, due, nowIso()]
        );
        await client.query(
          'UPDATE sales SET paid_amount = $1, due_amount = 0 WHERE tenant_id = $2 AND id = $3',
          [round2(Number(s.paid_amount || 0) + due), tid, s.id]
        );
        if (payMethod === 'credit' && s.customer_id) {
          await client.query('UPDATE customers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3', [due, tid, s.customer_id]);
          const today = await businessTodayFor(client, tid);
          await client.query(
            'INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at) VALUES ($1, $2, $3, $4, $5, 0, $6, $7)',
            [tid, s.customer_id, today, s.invoice_no || `SALE-${s.id}`, due, 'Hotel checkout (room folio settled to khata)', nowIso()]
          );
        }
      }
      settledSaleIds.push(s.id);
    }

    await client.query("UPDATE room_folios SET status = 'closed', closed_at = $1 WHERE tenant_id = $2 AND id = $3",
      [nowIso(), tid, folio.id]);
    await client.query("UPDATE rooms SET status = 'dirty' WHERE tenant_id = $1 AND id = $2", [tid, id]);

    await client.query('COMMIT');
    try { await logAudit(req.user.id, 'room.checkout', 'rooms', id, { folio_id: folio.id, sale_id: sale ? sale.id : null, settled_sale_ids: settledSaleIds, total }, tid); } catch {}
    res.status(201).json({ sale, settled_sale_ids: settledSaleIds, total, folio_id: folio.id });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    if (err.status === 500) return res.status(500).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
});

export default router;
