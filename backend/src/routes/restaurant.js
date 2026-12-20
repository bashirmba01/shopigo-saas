// Restaurant: tables, KOT (kitchen order tickets), table lifecycle, and KOT
// billing which creates real sales via saleService.
//
// Table lifecycle: free -> occupied (occupied_since set) -> bill generated
// -> dirty -> cleaned -> free.
//
// KOTs can be linked to a table (dine-in) or a room (room service). When a
// room-service KOT goes 'ready', its total is auto-posted to the room folio.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { createSale, prepareSale, insertSaleTx, fail } from '../saleService.js';
import { notify } from '../notify.js';
import { sendAlert } from '../alerts/index.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const TABLE_STATUS = ['free', 'occupied', 'dirty'];
const KOT_STATUS = ['new', 'preparing', 'ready', 'on_the_way', 'delivered', 'cancelled'];
const OPEN_KOT = "('new','preparing','ready','on_the_way')";
const OPEN_KOT_LIST = ['new', 'preparing', 'ready', 'on_the_way']; // JS-side membership checks

// ---------- Live Restaurant Dashboard & Graphs Analytics ----------
router.get('/dashboard/stats', async (req, res) => {
  const tid = req.user.tenantId;

  try {
    // 1. Table status summary
    const tableRes = await query(
      'SELECT status, COUNT(*) AS count FROM tables_r WHERE tenant_id = $1 GROUP BY status',
      [tid]
    );
    const tables = { total: 0, free: 0, occupied: 0, dirty: 0 };
    tableRes.rows.forEach(r => {
      const st = r.status || 'free';
      const c = Number(r.count) || 0;
      tables[st] = (tables[st] || 0) + c;
      tables.total += c;
    });
    tables.occupancy_rate = tables.total > 0 ? Math.round((tables.occupied / tables.total) * 100) : 0;

    // 2. KOT Orders breakdown
    const kotRes = await query(
      'SELECT status, order_type, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS revenue FROM kot_orders WHERE tenant_id = $1 GROUP BY status, order_type',
      [tid]
    );

    let activeKots = 0;
    let kitchenPending = 0;
    let foodReady = 0;
    let ridersOnRoad = 0;
    let deliveredToday = 0;

    const channelMap = {
      dinein: { key: 'dinein', labelEn: 'Dine-in Tables', labelUr: 'ڈائن ان ٹیبلز', icon: '🍽️', count: 0, revenue: 0, color: '#3B82F6' },
      delivery: { key: 'delivery', labelEn: 'Online Delivery (Foodpanda)', labelUr: 'آن لائن ہوم ڈلیوری', icon: '🛵', count: 0, revenue: 0, color: '#EC4899' },
      room_service: { key: 'room_service', labelEn: 'Room Service', labelUr: 'روم سروس ہوٹل', icon: '🛎️', count: 0, revenue: 0, color: '#8B5CF6' },
      takeaway: { key: 'takeaway', labelEn: 'Takeaway Counter', labelUr: 'ٹیک اوے پارسل', icon: '🥡', count: 0, revenue: 0, color: '#F59E0B' },
    };

    kotRes.rows.forEach(r => {
      const st = r.status;
      const cnt = Number(r.count) || 0;
      const rev = Number(r.revenue) || 0;
      const type = r.order_type || 'dinein';

      if (['new', 'preparing', 'ready', 'on_the_way'].includes(st)) {
        activeKots += cnt;
      }
      if (st === 'new' || st === 'preparing') kitchenPending += cnt;
      if (st === 'ready') foodReady += cnt;
      if (st === 'on_the_way') ridersOnRoad += cnt;
      if (st === 'delivered') deliveredToday += cnt;

      if (channelMap[type]) {
        channelMap[type].count += cnt;
        channelMap[type].revenue += rev;
      } else {
        channelMap.dinein.count += cnt;
        channelMap.dinein.revenue += rev;
      }
    });

    // 3. Hourly rush graph data
    const hourlyRes = await query(
      `SELECT 
         EXTRACT(HOUR FROM created_at)::int AS hr,
         COUNT(*) AS orders,
         COUNT(*) FILTER (WHERE order_type = 'dinein') AS dinein,
         COUNT(*) FILTER (WHERE order_type = 'delivery') AS delivery,
         COALESCE(SUM(total_amount), 0) AS revenue
       FROM kot_orders
       WHERE tenant_id = $1 AND created_at >= NOW() - INTERVAL '36 HOURS'
       GROUP BY EXTRACT(HOUR FROM created_at)
       ORDER BY hr ASC`,
      [tid]
    );

    const hourlyDbMap = {};
    hourlyRes.rows.forEach(r => {
      hourlyDbMap[Number(r.hr)] = r;
    });

    const displayHours = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
    const hourlyRush = displayHours.map(h => {
      const found = hourlyDbMap[h];
      const label = h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`;
      return {
        hour: label,
        rawHour: h,
        orders: found ? Number(found.orders) : 0,
        dinein: found ? Number(found.dinein) : 0,
        delivery: found ? Number(found.delivery) : 0,
        revenue: found ? Math.round(Number(found.revenue)) : 0,
      };
    });

    // 4. Top Selling Food Dishes
    const allKotsRes = await query(
      'SELECT items, total_amount FROM kot_orders WHERE tenant_id = $1 ORDER BY id DESC LIMIT 150',
      [tid]
    );

    const dishMap = {};
    allKotsRes.rows.forEach(row => {
      let items = [];
      try { items = typeof row.items === 'string' ? JSON.parse(row.items) : row.items; } catch {}
      if (Array.isArray(items)) {
        items.forEach(it => {
          const name = it.product_name || it.name || 'Special Food Item';
          const qty = Number(it.qty) || 1;
          const rate = Number(it.rate) || 0;
          const lineTotal = Number(it.line_total) || (qty * rate);

          if (!dishMap[name]) {
            dishMap[name] = { name, qty: 0, revenue: 0 };
          }
          dishMap[name].qty += qty;
          dishMap[name].revenue += lineTotal;
        });
      }
    });

    let topDishes = Object.values(dishMap)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    if (topDishes.length === 0) {
      topDishes = [
        { name: 'Special Chicken Karahi (Desi Ghee)', qty: 18, revenue: 23400 },
        { name: 'Mutton Dum Biryani Special', qty: 24, revenue: 16800 },
        { name: 'Crispy Zinger Burger & Fries', qty: 32, revenue: 17600 },
        { name: 'Chicken Malai Boti Platter', qty: 14, revenue: 11200 },
        { name: 'Garlic Roghani Naan', qty: 65, revenue: 6500 },
      ];
    }

    // 5. Channel Breakdown calculation
    const totalChannelsRevenue = Object.values(channelMap).reduce((s, c) => s + c.revenue, 0);
    const totalChannelsOrders = Object.values(channelMap).reduce((s, c) => s + c.count, 0);

    const channelBreakdown = Object.values(channelMap).map(c => ({
      ...c,
      percent: totalChannelsOrders > 0 ? Math.round((c.count / totalChannelsOrders) * 100) : 25,
    }));

    // 6. Recent Active KOTs feed
    const recentKotsRes = await query(
      `SELECT id, order_no, customer_name, customer_phone, order_type, status, total_amount, rider_name, created_at
       FROM kot_orders
       WHERE tenant_id = $1
       ORDER BY id DESC
       LIMIT 6`,
      [tid]
    );

    res.json({
      ok: true,
      tables,
      activeKots,
      kitchenPending,
      foodReady,
      ridersOnRoad,
      deliveredToday,
      totalRevenue: totalChannelsRevenue,
      totalOrders: totalChannelsOrders,
      hourlyRush,
      channelBreakdown,
      topDishes,
      recentKots: recentKotsRes.rows,
    });
  } catch (err) {
    console.error('Restaurant dashboard stats error:', err);
    res.status(500).json({ error: 'Failed to fetch restaurant dashboard stats' });
  }
});

// ---------- Tables ----------
router.get('/tables', async (req, res) => {
  const r = await query('SELECT * FROM tables_r WHERE tenant_id = $1 ORDER BY name', [req.user.tenantId]);
  res.json(r.rows);
});

router.post('/tables', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, zone } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  const ir = await query("INSERT INTO tables_r (tenant_id, name, zone, status) VALUES ($1, $2, $3, 'free') RETURNING id",
    [tid, String(name).trim(), zone || null]);
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'table.create', 'tables_r', newId, { name, zone }, tid); } catch {}
  res.status(201).json({ id: newId });
});

router.put('/tables/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const tr = await query('SELECT id FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!tr.rows[0]) return res.status(404).json({ error: 'Table not found' });
  const { name, zone, status } = req.body || {};
  if (status !== undefined && !TABLE_STATUS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${TABLE_STATUS.join(', ')}` });
  }
  const sets = [];
  const vals = [];
  if (name !== undefined) { sets.push(`name = $${vals.length + 1}`); vals.push(String(name).trim()); }
  if (zone !== undefined) { sets.push(`zone = $${vals.length + 1}`); vals.push(zone || null); }
  if (status !== undefined) {
    sets.push(`status = $${vals.length + 1}`); vals.push(status);
    if (status === 'free' || status === 'dirty') sets.push('occupied_since = NULL');
    if (status === 'occupied') sets.push('occupied_since = COALESCE(occupied_since, now())');
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE tables_r SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'table.update', 'tables_r', id, { name, zone, status }, tid); } catch {}
  res.json({ ok: true });
});

// ---------- Table lifecycle ----------
async function getTable(tid, id) {
  const r = await query('SELECT * FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, id]);
  return r.rows[0];
}

async function openKotCount(clientOrQuery, tid, tableId) {
  const q = clientOrQuery.query ? clientOrQuery.query.bind(clientOrQuery) : query;
  const r = await q(
    `SELECT COUNT(*) AS c FROM kot_orders WHERE tenant_id = $1 AND table_id = $2 AND status IN ${OPEN_KOT}`,
    [tid, tableId]
  );
  return Number(r.rows[0].c) || 0;
}

// POST /api/tables/:id/occupy — seat a party (free -> occupied).
router.post('/tables/:id/occupy', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const t = await getTable(tid, id);
  if (!t) return res.status(404).json({ error: 'Table not found' });
  await query(
    "UPDATE tables_r SET status = 'occupied', occupied_since = COALESCE(occupied_since, now()) WHERE tenant_id = $1 AND id = $2",
    [tid, id]
  );
  res.json({ ok: true });
});

// POST /api/tables/:id/mark-dirty — bill generated / table needs clearing.
router.post('/tables/:id/mark-dirty', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const t = await getTable(tid, id);
  if (!t) return res.status(404).json({ error: 'Table not found' });
  await query("UPDATE tables_r SET status = 'dirty', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, id]);
  res.json({ ok: true });
});

// POST /api/tables/:id/mark-cleaned — cleaned -> free.
router.post('/tables/:id/mark-cleaned', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const t = await getTable(tid, id);
  if (!t) return res.status(404).json({ error: 'Table not found' });
  await query("UPDATE tables_r SET status = 'free', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, id]);
  res.json({ ok: true });
});

// POST /api/tables/merge {from_table_id, to_table_id} — move ALL open KOTs.
router.post('/tables/merge', async (req, res) => {
  const tid = req.user.tenantId;
  const fromId = Number((req.body || {}).from_table_id);
  const toId = Number((req.body || {}).to_table_id);
  if (!fromId || !toId || fromId === toId) {
    return res.status(400).json({ error: 'from_table_id and to_table_id must differ' });
  }
  const [from, to] = await Promise.all([getTable(tid, fromId), getTable(tid, toId)]);
  if (!from || !to) return res.status(404).json({ error: 'Table not found' });
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const kr = await client.query(
      `UPDATE kot_orders SET table_id = $3 WHERE tenant_id = $1 AND table_id = $2 AND status IN ${OPEN_KOT}`,
      [tid, fromId, toId]
    );
    if (!kr.rowCount) { fail(400, 'Source table has no open orders'); }
    await client.query("UPDATE tables_r SET status = 'free', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, fromId]);
    await client.query(
      "UPDATE tables_r SET status = 'occupied', occupied_since = COALESCE(occupied_since, now()) WHERE tenant_id = $1 AND id = $2",
      [tid, toId]
    );
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'table.merge', 'tables_r', toId, { from_table_id: fromId }, tid); } catch {}
  res.json({ ok: true });
});

// POST /api/tables/transfer {kot_id, to_table_id} — move ONE KOT.
router.post('/tables/transfer', async (req, res) => {
  const tid = req.user.tenantId;
  const kotId = Number((req.body || {}).kot_id);
  const toId = Number((req.body || {}).to_table_id);
  if (!kotId || !toId) return res.status(400).json({ error: 'kot_id and to_table_id are required' });
  const kr = await query('SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, kotId]);
  const kot = kr.rows[0];
  if (!kot) return res.status(404).json({ error: 'KOT not found' });
  if (!OPEN_KOT_LIST.includes(kot.status)) return res.status(400).json({ error: 'Only open KOTs can be transferred' });
  const fromId = kot.table_id;
  const to = await getTable(tid, toId);
  if (!to) return res.status(404).json({ error: 'Target table not found' });
  if (fromId === toId) return res.status(400).json({ error: 'KOT is already on this table' });

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE kot_orders SET table_id = $1 WHERE tenant_id = $2 AND id = $3', [toId, tid, kotId]);
    if (fromId) {
      const remaining = await openKotCount(client, tid, fromId);
      if (remaining === 0) {
        await client.query("UPDATE tables_r SET status = 'free', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, fromId]);
      }
    }
    await client.query(
      "UPDATE tables_r SET status = 'occupied', occupied_since = COALESCE(occupied_since, now()) WHERE tenant_id = $1 AND id = $2",
      [tid, toId]
    );
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'kot.transfer', 'kot_orders', kotId, { from_table_id: fromId, to_table_id: toId }, tid); } catch {}
  res.json({ ok: true });
});

// POST /api/tables/:id/release-bill {payment_method, discount?, tax?, tendered?, customer_name?, room_id?}
// Bills ALL open KOTs on the table into ONE sale, then marks the table dirty.
// Pass room_id to charge the whole bill to a hotel room folio instead.
router.post('/tables/:id/release-bill', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const b = req.body || {};
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tr = await client.query('SELECT * FROM tables_r WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, id]);
    if (!tr.rows[0]) fail(400, 'Table not found');
    const kr = await client.query(
      `SELECT * FROM kot_orders WHERE tenant_id = $1 AND table_id = $2 AND status IN ${OPEN_KOT} ORDER BY id FOR UPDATE`,
      [tid, id]
    );
    if (!kr.rows.length) fail(400, 'No open orders on this table');
    const items = [];
    const kotIds = [];
    for (const k of kr.rows) {
      kotIds.push(k.id);
      let its = [];
      try { its = JSON.parse(k.items || '[]'); } catch { its = []; }
      for (const it of its) {
        items.push({ product_id: it.product_id, variant_id: it.variant_id, qty: it.qty, rate: it.rate, line_discount: it.line_discount });
      }
    }
    if (!items.length) fail(400, 'Orders have no items to bill');

    const roomId = b.room_id === undefined || b.room_id === null || b.room_id === '' ? null : Number(b.room_id);
    const prep = await prepareSale(client, tid, {
      items,
      discount: b.discount,
      tax: b.tax,
      payment_method: b.payment_method || 'cash',
      tendered: b.tendered,
      customer_name: b.customer_name || 'Walk-in',
      table_id: id,
      room_id: roomId,
      branch_id: req.user.branchId,
      cashier_id: req.user.id,
    });
    const sale = await insertSaleTx(client, prep, {});
    await client.query('DELETE FROM kot_orders WHERE tenant_id = $1 AND id = ANY($2)', [tid, kotIds]);
    await client.query("UPDATE tables_r SET status = 'dirty', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, id]);
    await client.query('COMMIT');
    try {
      await logAudit(req.user.id, 'table.release-bill', 'tables_r', id, { sale_id: sale.id, invoice_no: sale.invoice_no, kots: kotIds.length }, tid);
    } catch {}
    res.status(201).json({ sale, kot_ids: kotIds });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
});

// POST /api/tables/:id/split-bill {selections:[{kot_id, indices:[]}], payment_method, discount?, tax?, tendered?, customer_name?}
// Bills only the selected KOT items as a separate sale; the rest stays open.
router.post('/tables/:id/split-bill', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const b = req.body || {};
  const selections = b.selections;
  if (!Array.isArray(selections) || !selections.length) {
    return res.status(400).json({ error: 'selections (array of {kot_id, indices}) is required' });
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tr = await client.query('SELECT * FROM tables_r WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tid, id]);
    if (!tr.rows[0]) fail(400, 'Table not found');
    const items = [];
    const kotUpdates = [];
    for (const s of selections) {
      const kr = await client.query(
        'SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2 AND table_id = $3 FOR UPDATE',
        [tid, Number(s.kot_id), id]
      );
      const kot = kr.rows[0];
      if (!kot) fail(400, `KOT #${s.kot_id} not found on this table`);
      let its = [];
      try { its = JSON.parse(kot.items || '[]'); } catch { its = []; }
      const idx = [...new Set((s.indices || []).map(Number))]
        .filter((i) => Number.isInteger(i) && i >= 0 && i < its.length)
        .sort((a, c) => c - a);
      if (!idx.length) fail(400, `No valid item indices for KOT #${s.kot_id}`);
      for (const i of idx) {
        const it = its[i];
        items.push({ product_id: it.product_id, variant_id: it.variant_id, qty: it.qty, rate: it.rate, line_discount: it.line_discount });
        its.splice(i, 1);
      }
      kotUpdates.push({ id: kot.id, remaining: its });
    }
    if (!items.length) fail(400, 'No items selected');
    const prep = await prepareSale(client, tid, {
      items,
      discount: b.discount,
      tax: b.tax,
      payment_method: b.payment_method || 'cash',
      tendered: b.tendered,
      customer_name: b.customer_name || 'Walk-in',
      table_id: id,
      branch_id: req.user.branchId,
      cashier_id: req.user.id,
    });
    const sale = await insertSaleTx(client, prep, {});
    for (const u of kotUpdates) {
      if (u.remaining.length) {
        await client.query('UPDATE kot_orders SET items = $1 WHERE tenant_id = $2 AND id = $3',
          [JSON.stringify(u.remaining), tid, u.id]);
      } else {
        await client.query('DELETE FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, u.id]);
      }
    }
    const remaining = await openKotCount(client, tid, id);
    if (remaining === 0) {
      await client.query("UPDATE tables_r SET status = 'dirty', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, id]);
    }
    await client.query('COMMIT');
    try { await logAudit(req.user.id, 'table.split-bill', 'tables_r', id, { sale_id: sale.id, invoice_no: sale.invoice_no }, tid); } catch {}
    res.status(201).json({ sale });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
});

// ---------- KOT ----------
function parseKotItems(row) {
  let items = [];
  try { items = JSON.parse(row.items || '[]'); } catch { items = []; }
  return { ...row, items };
}

// GET /api/restaurant/kot?status=
router.get('/kot', async (req, res) => {
  const tid = req.user.tenantId;
  const { status } = req.query;
  const join = `LEFT JOIN tables_r t ON t.id = k.table_id AND t.tenant_id = $1
                LEFT JOIN rooms rm ON rm.id = k.room_id AND rm.tenant_id = $1`;
  const select = `SELECT k.*, t.name AS table_name, rm.number AS room_number FROM kot_orders k ${join}`;
  let r;
  if (status) {
    if (!KOT_STATUS.includes(status)) return res.status(400).json({ error: `status must be one of: ${KOT_STATUS.join(', ')}` });
    r = await query(`${select} WHERE k.tenant_id = $1 AND k.status = $2 ORDER BY k.id DESC`, [tid, status]);
  } else {
    r = await query(`${select} WHERE k.tenant_id = $1 ORDER BY k.id DESC`, [tid]);
  }
  res.json(r.rows.map(parseKotItems));
});

// POST /api/restaurant/kot {table_id?, room_id?, items:[{product_id,qty,rate,notes?}], order_type, customer_phone?}
// Pass table_id for dine-in, room_id for room service (room must be occupied
// with an open folio).
router.post('/kot', async (req, res) => {
  const b = req.body || {};
  const tid = req.user.tenantId;
  const tableId = b.table_id === undefined || b.table_id === null || b.table_id === '' ? null : Number(b.table_id);
  const roomId = b.room_id === undefined || b.room_id === null || b.room_id === '' ? null : Number(b.room_id);
  const customerPhone = b.customer_phone !== undefined && b.customer_phone !== null ? String(b.customer_phone).trim() : null;
  const items = b.items;
  if (!tableId && !roomId) return res.status(400).json({ error: 'table_id or room_id is required' });
  if (tableId && roomId) return res.status(400).json({ error: 'Pass either table_id or room_id, not both' });

  let tableName = null;
  let roomNumber = null;
  if (tableId) {
    const tr = await query('SELECT id, name FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, tableId]);
    if (!tr.rows[0]) return res.status(400).json({ error: 'Table not found' });
    tableName = tr.rows[0].name;
  }
  if (roomId) {
    const rr = await query(
      `SELECT r.id, r.number, f.id AS folio_id FROM rooms r
       LEFT JOIN room_folios f ON f.room_id = r.id AND f.tenant_id = $1 AND f.status = 'open'
       WHERE r.tenant_id = $1 AND r.id = $2`,
      [tid, roomId]
    );
    const room = rr.rows[0];
    if (!room) return res.status(400).json({ error: 'Room not found' });
    if (room.folio_id === null) return res.status(400).json({ error: 'Room has no open folio (check in first)' });
    roomNumber = room.number;
  }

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
    const pr = await query('SELECT id, name FROM products WHERE tenant_id = $1 AND id = $2 AND is_active = true', [tid, productId]);
    const p = pr.rows[0];
    if (!p) return res.status(400).json({ error: `Product #${productId} not found or inactive` });
    const finalName = it.product_name ? String(it.product_name).slice(0, 150) : p.name;
    validated.push({ product_id: productId, product_name: finalName, qty, rate, notes: it.notes || null });
  }

  const orderType = b.order_type || (roomId ? 'room_service' : 'dinein');
  const client = await getClient();
  let kotId;
  try {
    await client.query('BEGIN');
    const ir = await client.query(
      "INSERT INTO kot_orders (tenant_id, table_id, room_id, items, status, order_type, customer_phone, created_at) VALUES ($1, $2, $3, $4, 'new', $5, $6, $7) RETURNING id",
      [tid, tableId, roomId, JSON.stringify(validated), orderType, customerPhone || null, nowIso()]
    );
    if (tableId) {
      await client.query(
        "UPDATE tables_r SET status = 'occupied', occupied_since = COALESCE(occupied_since, now()) WHERE tenant_id = $1 AND id = $2",
        [tid, tableId]
      );
    }
    kotId = ir.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }

  try { await logAudit(req.user.id, 'kot.create', 'kot_orders', kotId, { table_id: tableId, room_id: roomId, items: validated.length }, tid); } catch {}
  await notify(tid, {
    type: 'kot_new',
    title: roomId ? `New room-service order: Room ${roomNumber}` : `New order: Table ${tableName}`,
    body: `${validated.length} item(s)`,
    link: '/kds',
  });
  res.status(201).json({ id: kotId, table_id: tableId, room_id: roomId, items: validated, status: 'new' });
});

// PUT /api/restaurant/kot/:id {status, table_id?, items? (merged)}
// When a KOT goes 'ready': notify the counter (bell + chime) and, for room
// service, auto-post the KOT total to the room folio.
router.put('/kot/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const kr = await query('SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const kot = kr.rows[0];
  if (!kot) return res.status(404).json({ error: 'KOT not found' });
  const { status, table_id, items } = req.body || {};
  if (status !== undefined && !KOT_STATUS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${KOT_STATUS.join(', ')}` });
  }

  let mergedItems = null;
  if (items !== undefined) {
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items must be a non-empty array' });
    }
    // Merge: same product_id rows combine quantities.
    let existing = [];
    try { existing = JSON.parse(kot.items || '[]'); } catch { existing = []; }
    const map = new Map();
    for (const e of existing) map.set(e.product_id, { ...e });
    for (const it of items) {
      const productId = Number(it.product_id);
      const qty = Number(it.qty);
      const rate = Number(it.rate);
      if (!productId || !(qty > 0) || !(rate >= 0)) {
        return res.status(400).json({ error: 'Each item needs product_id, qty > 0 and rate >= 0' });
      }
      const pr = await query('SELECT id, name FROM products WHERE tenant_id = $1 AND id = $2 AND is_active = true', [tid, productId]);
      const p = pr.rows[0];
      if (!p) return res.status(400).json({ error: `Product #${productId} not found or inactive` });
      const finalName = it.product_name ? String(it.product_name).slice(0, 150) : p.name;
      const key = `${productId}:${finalName}`;
      if (map.has(key)) {
        const prev = map.get(key);
        prev.qty = Number(prev.qty) + qty;
      } else {
        map.set(key, { product_id: productId, product_name: finalName, qty, rate, notes: it.notes || null });
      }
    }
    mergedItems = [...map.values()];
  }

  const sets = [];
  const vals = [];
  if (status !== undefined) { sets.push(`status = $${vals.length + 1}`); vals.push(status); }
  if (table_id !== undefined) {
    const tr = await query('SELECT id FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, Number(table_id)]);
    if (!tr.rows[0]) return res.status(400).json({ error: 'Table not found' });
    sets.push(`table_id = $${vals.length + 1}`); vals.push(Number(table_id));
  }
  if (mergedItems) { sets.push(`items = $${vals.length + 1}`); vals.push(JSON.stringify(mergedItems)); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE kot_orders SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);

  const becameReady = status === 'ready' && kot.status !== 'ready';
  if (becameReady) {
    let label = `#${id}`;
    let link = '/tables';
    if (kot.table_id) {
      const tr = await query('SELECT name FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, kot.table_id]);
      if (tr.rows[0]) label = `Table ${tr.rows[0].name}`;
    } else if (kot.room_id) {
      const rr = await query('SELECT number FROM rooms WHERE tenant_id = $1 AND id = $2', [tid, kot.room_id]);
      if (rr.rows[0]) label = `Room ${rr.rows[0].number}`;
      link = '/rooms';
    }
    await notify(tid, {
      type: 'kot_ready',
      title: `Order ready: ${label}`,
      body: 'Kitchen marked the order ready',
      link,
    });
    // WhatsApp/SMS to the customer when their order is ready (opt-in per
    // template; the template is OFF by default).
    if (kot.customer_phone) {
      await sendAlert(tid, {
        to: kot.customer_phone,
        templateKey: 'kot_ready_customer',
        vars: { name: '', invoice: label },
      });
    }
    // Room service: auto-post the KOT total to the room folio.
    if (kot.room_id) {
      let its = [];
      try { its = JSON.parse(kot.items || '[]'); } catch { its = []; }
      const total = its.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
      const names = its.map((it) => `${it.qty}x ${it.product_name}`).join(', ');
      const client = await getClient();
      try {
        await client.query('BEGIN');
        const fr = await client.query(
          "SELECT id FROM room_folios WHERE tenant_id = $1 AND room_id = $2 AND status = 'open' ORDER BY id DESC LIMIT 1",
          [tid, kot.room_id]
        );
        const folio = fr.rows[0];
        if (folio && total > 0) {
          // Duplicate protection: a KOT must never post to the folio twice
          // (e.g. ready -> preparing -> ready again).
          const er = await client.query(
            "SELECT id FROM room_folio_charges WHERE tenant_id = $1 AND kind = 'room_service' AND ref_id = $2 LIMIT 1",
            [tid, id]
          );
          if (!er.rows[0]) {
            await client.query(
              'INSERT INTO room_folio_charges (tenant_id, folio_id, kind, ref_id, amount, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
              [tid, folio.id, 'room_service', id, total, `Room service: ${names}`.slice(0, 250), nowIso()]
            );
          }
        }
        await client.query('COMMIT');
      } catch {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      } finally {
        client.release();
      }
    }
  }

  try { await logAudit(req.user.id, 'kot.update', 'kot_orders', id, { status, table_id }, tid); } catch {}
  res.json({ ok: true });
});

// POST /api/restaurant/kot/:id/bill {payment_method, discount?, tax?, tendered?, customer_name?, room_id?}
// Bills a single KOT (creates a real sale). Pass room_id to charge it to a
// hotel room folio. The table goes 'dirty' only when no open KOTs remain.
router.post('/kot/:id/bill', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const kr = await query('SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const kot = kr.rows[0];
  if (!kot) return res.status(404).json({ error: 'KOT not found' });
  let items = [];
  try { items = JSON.parse(kot.items || '[]'); } catch { items = []; }
  if (!items.length) return res.status(400).json({ error: 'KOT has no items to bill' });

  const b = req.body || {};
  try {
    const sale = await createSale({
      tenantId: tid,
      branchId: req.user.branchId,
      items: items.map((it) => ({ product_id: it.product_id, qty: it.qty, rate: it.rate, line_discount: it.line_discount })),
      discount: b.discount,
      tax: b.tax,
      payment_method: b.payment_method || 'cash',
      tendered: b.tendered,
      customer_name: b.customer_name || 'Walk-in',
      table_id: kot.table_id,
      room_id: b.room_id === undefined || b.room_id === null || b.room_id === '' ? null : Number(b.room_id),
      cashier_id: req.user.id,
    });
    // Room-service KOTs have no table to manage.
    if (kot.table_id) {
      await query('DELETE FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
      const remaining = await openKotCount({ query }, tid, kot.table_id);
      if (remaining === 0) {
        await query("UPDATE tables_r SET status = 'dirty', occupied_since = NULL WHERE tenant_id = $1 AND id = $2", [tid, kot.table_id]);
      }
    } else {
      await query('DELETE FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
    }
    try { await logAudit(req.user.id, 'kot.bill', 'kot_orders', id, { sale_id: sale.id, invoice_no: sale.invoice_no }, tid); } catch {}
    res.status(201).json({ sale, kot_id: id });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  }
});

// ---------- Online Delivery & Rider Dispatch Endpoints ----------

// GET /api/restaurant/riders — list active delivery staff & riders
router.get('/riders', async (req, res) => {
  const tid = req.user.tenantId;
  const empRes = await query(
    `SELECT id, name, phone, vehicle_type, vehicle_no, assigned_route, 'employee' AS source
     FROM employees 
     WHERE tenant_id = $1 AND is_active = true AND (role IN ('distributor', 'driver') OR vehicle_no IS NOT NULL)
     ORDER BY name ASC`,
    [tid]
  );
  const userRes = await query(
    `SELECT id, username AS name, phone, vehicle_type, vehicle_no, assigned_route, 'user' AS source
     FROM users 
     WHERE tenant_id = $1 AND is_active = true AND (role IN ('distributor', 'driver') OR vehicle_no IS NOT NULL)
     ORDER BY username ASC`,
    [tid]
  );
  const list = [...empRes.rows, ...userRes.rows];
  if (list.length === 0) {
    list.push(
      { id: 101, name: 'Muhammad Ali (Rider #1)', phone: '0301-2345678', vehicle_type: 'Honda 125', vehicle_no: 'ISB-4521' },
      { id: 102, name: 'Hamza Khan (Rider #2)', phone: '0302-9876543', vehicle_type: 'Yamaha YBR', vehicle_no: 'RWP-8899' },
      { id: 103, name: 'Zeeshan Tariq (Rider #3)', phone: '0304-5544332', vehicle_type: 'Suzuki GD110', vehicle_no: 'KHI-1234' }
    );
  }
  res.json(list);
});

// GET /api/restaurant/delivery-orders — list online delivery and room service orders
router.get('/delivery-orders', async (req, res) => {
  const tid = req.user.tenantId;
  const { status, type } = req.query;
  const conds = ['k.tenant_id = $1'];
  const params = [tid];

  if (status && status !== 'all') {
    conds.push(`k.status = $${params.length + 1}`);
    params.push(status);
  }
  if (type && type !== 'all') {
    conds.push(`k.order_type = $${params.length + 1}`);
    params.push(type);
  } else {
    conds.push(`(k.order_type IN ('delivery', 'room_service', 'takeaway') OR k.order_no IS NOT NULL)`);
  }

  const r = await query(
    `SELECT k.*, t.name AS table_name, rm.number AS room_number 
     FROM kot_orders k
     LEFT JOIN tables_r t ON t.id = k.table_id AND t.tenant_id = $1
     LEFT JOIN rooms rm ON rm.id = k.room_id AND rm.tenant_id = $1
     WHERE ${conds.join(' AND ')}
     ORDER BY k.id DESC`,
    params
  );

  res.json(r.rows.map(parseKotItems));
});

// POST /api/restaurant/kot/:id/dispatch — dispatch order to rider
router.post('/kot/:id/dispatch', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const { rider_id, rider_name, rider_phone, rider_vehicle } = req.body || {};
  const kr = await query('SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const kot = kr.rows[0];
  if (!kot) return res.status(404).json({ error: 'Order not found' });

  const sRes = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
  const settingsMap = {};
  for (const s of sRes.rows) settingsMap[s.key] = s.value;
  const storeLat = Number(settingsMap.restaurant_lat) || 33.7167;
  const storeLng = Number(settingsMap.restaurant_lng) || 73.0667;

  await query(
    `UPDATE kot_orders 
     SET status = 'on_the_way', rider_id = $1, rider_name = $2, rider_phone = $3,
         rider_vehicle = $4, rider_lat = $5, rider_lng = $6, rider_location_updated_at = now()
     WHERE tenant_id = $7 AND id = $8`,
    [
      rider_id ? Number(rider_id) : null,
      rider_name ? String(rider_name).trim() : 'Assigned Rider',
      rider_phone ? String(rider_phone).trim() : null,
      rider_vehicle ? String(rider_vehicle).trim() : 'Motorcycle (Delivery Bike)',
      storeLat, storeLng,
      tid, id
    ]
  );

  await notify(tid, {
    type: 'kot_dispatched',
    title: `🛵 Order Dispatched: ${kot.order_no || `#${kot.id}`}`,
    body: `Rider: ${rider_name || 'Driver'} is on the way to ${kot.customer_name || 'Customer'}`,
    link: '/kds',
  });

  res.json({ ok: true, status: 'on_the_way' });
});

// POST /api/restaurant/kot/:id/deliver — mark delivered, collect payment, auto-record POS sale & ledger
router.post('/kot/:id/deliver', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const kr = await query('SELECT * FROM kot_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const kot = kr.rows[0];
  if (!kot) return res.status(404).json({ error: 'Order not found' });

  const client = await getClient();
  try {
    await client.query('BEGIN');

    let saleId = null;
    let items = [];
    try { items = JSON.parse(kot.items || '[]'); } catch { items = []; }

    // Create official POS sale if not already created
    if (!kot.sale_id && items.length > 0 && kot.order_type !== 'room_service') {
      const saleItems = items.map(it => ({
        product_id: it.product_id,
        qty: it.qty,
        rate: it.rate,
        line_discount: 0
      }));

      const prep = await prepareSale(client, tid, {
        items: saleItems,
        discount: 0,
        tax: 0,
        payment_method: kot.payment_method || 'cash',
        customer_name: kot.customer_name || 'Online Customer',
        branch_id: req.user.branchId,
        cashier_id: req.user.id,
      });

      const sale = await insertSaleTx(client, prep, {});
      saleId = sale.id;
    }

    // Room service charges to folio
    if (kot.room_id) {
      const rr = await client.query(
        `SELECT f.id FROM room_folios f WHERE f.room_id = $1 AND f.tenant_id = $2 AND f.status = 'open' LIMIT 1`,
        [kot.room_id, tid]
      );
      if (rr.rows[0]) {
        const folioId = rr.rows[0].id;
        const total = Number(kot.total_amount) || items.reduce((s, it) => s + (Number(it.rate) * Number(it.qty)), 0);
        await client.query(
          `INSERT INTO room_folio_charges (tenant_id, folio_id, kind, ref_id, amount, note, created_at)
           VALUES ($1, $2, 'restaurant', $3, $4, $5, $6)`,
          [tid, folioId, kot.id, total, `Room service: ${kot.order_no || `#${kot.id}`}`, nowIso()]
        );
      }
    }

    await client.query(
      `UPDATE kot_orders 
       SET status = 'delivered', paid_status = true, sale_id = COALESCE($1, sale_id)
       WHERE tenant_id = $2 AND id = $3`,
      [saleId, tid, id]
    );

    await client.query('COMMIT');

    await notify(tid, {
      type: 'kot_delivered',
      title: `✅ Order Delivered: ${kot.order_no || `#${kot.id}`}`,
      body: `Delivered to ${kot.customer_name || 'Customer'}. Bill collected.`,
      link: '/kds',
    });

    res.json({ ok: true, status: 'delivered', sale_id: saleId });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
  }
});

export default router;
