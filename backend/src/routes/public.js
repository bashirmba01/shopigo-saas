// Public (unauthenticated) endpoints: tenant self-signup.
// Rate-limited: 5 signups per hour per IP.
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { notify } from '../notify.js';
import { prepareSale, insertSaleTx } from '../saleService.js';
import { resolveStoreName } from '../storeName.js';
import {
  VALID_BUSINESS_TYPES,
  normalizeBusinessType,
  packForBusinessType,
  seedBusinessTypeDefaults,
} from '../businessTypes.js';

const router = newRouter();

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many signup attempts from this IP, please try again later' },
});

// POST /api/public/signup
// body: { business_name, business_type, owner_name, username, password, phone }
// Creates tenant (trial) + Main Branch + admin user + trial subscription in
// ONE transaction. No auto-login: the client must sign in at /login.
//
// NOTE (verification placeholder): phone/owner verification (OTP etc.) is
// not implemented yet — hook it in here before creating the tenant.
router.post('/signup', signupLimiter, async (req, res) => {
  const b = req.body || {};
  const business_name = (b.business_name || '').trim();
  const business_type = normalizeBusinessType(b.business_type);
  const owner_name = (b.owner_name || '').trim();
  const username = (b.username || '').trim();
  const password = b.password === undefined || b.password === null ? '' : String(b.password);
  const phone = (b.phone || '').trim();

  if (!business_name) return res.status(400).json({ error: 'business_name is required' });
  if (!business_type) {
    return res.status(400).json({ error: `business_type must be one of: ${VALID_BUSINESS_TYPES.join(', ')}` });
  }
  const pack = packForBusinessType(business_type);
  if (!owner_name) return res.status(400).json({ error: 'owner_name is required' });
  if (!username) return res.status(400).json({ error: 'username is required' });
  if (password.length < 6) return res.status(400).json({ error: 'password must be at least 6 characters' });

  const taken = await query('SELECT id FROM users WHERE username = $1', [username]);
  if (taken.rows[0]) {
    return res.status(409).json({ error: 'username already taken' });
  }

  const planR = await query("SELECT id FROM plans WHERE name = 'Starter' LIMIT 1");
  if (!planR.rows[0]) {
    return res.status(500).json({ error: 'Starter plan is not seeded — run npm run seed first' });
  }
  const planId = planR.rows[0].id;

  const trialEnds = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const passwordHash = bcrypt.hashSync(password, 10);

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const tenantR = await client.query(
      `INSERT INTO tenants (business_name, business_type, pack, contact, status, created_at)
       VALUES ($1, $2, $3, $4, 'trial', $5) RETURNING id`,
      [business_name, business_type, pack, phone || null, nowIso()]
    );
    const tenantId = tenantR.rows[0].id;

    // The shop's own name is its store name from day one — never a generic
    // product default.
    await client.query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'store_name', $2)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tenantId, business_name]
    );

    // Per-type defaults: business_pack/business_model settings + the
    // pack's default categories, so the first login opens on the right
    // suite instead of a generic empty store.
    await seedBusinessTypeDefaults(client, tenantId, business_type);

    const branchR = await client.query(
      'INSERT INTO branches (tenant_id, name) VALUES ($1, $2) RETURNING id',
      [tenantId, 'Main Branch']
    );
    const branchId = branchR.rows[0].id;

    await client.query(
      `INSERT INTO users (tenant_id, branch_id, username, password_hash, role, is_active, created_at)
       VALUES ($1, $2, $3, $4, 'admin', true, $5)`,
      [tenantId, branchId, username, passwordHash, nowIso()]
    );

    await client.query(
      `INSERT INTO subscriptions (tenant_id, plan_id, starts_at, expires_at, status, trial_ends_at)
       VALUES ($1, $2, $3, $4, 'trial', $4)`,
      [tenantId, planId, nowIso(), trialEnds]
    );

    // Seed the store-name setting from the signup business name so the
    // tenant's first login already shows its own name (never blank).
    await client.query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'store_name', $2)
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [tenantId, business_name]
    );

    await client.query('COMMIT');
    res.status(201).json({ ok: true, message: 'Tenant created — sign in at /login', business_type, pack });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err && err.code === '23505') {
      return res.status(409).json({ error: 'username already taken' });
    }
    throw err;
  } finally {
    client.release();
  }
});

// ---------- Public Restaurant & Hotel Online Food Ordering & Tracking ----------

async function resolvePublicTenant(req) {
  const reqTid = req.query.tenant_id || req.body?.tenant_id;
  if (reqTid) {
    const tr = await query('SELECT id, business_name, pack FROM tenants WHERE id = $1', [Number(reqTid)]);
    if (tr.rows[0]) return tr.rows[0].id;
  }
  const tr = await query(`
    SELECT id FROM tenants 
    ORDER BY CASE WHEN pack IN ('restaurant', 'hotel', 'all', 'campus') THEN 0 ELSE 1 END, id ASC 
    LIMIT 1
  `);
  return tr.rows[0]?.id || 1;
}

async function getNextFoodOrderNo(tid, prefix = 'FD') {
  const year = new Date().getFullYear();
  const fullPrefix = `${prefix}-${year}-`;
  const r = await query(
    `SELECT order_no FROM kot_orders WHERE tenant_id = $1 AND order_no LIKE $2 ORDER BY id DESC LIMIT 1`,
    [tid, `${fullPrefix}%`]
  );
  if (!r.rows[0] || !r.rows[0].order_no) return `${fullPrefix}0001`;
  const num = parseInt(r.rows[0].order_no.replace(fullPrefix, ''), 10) || 0;
  return `${fullPrefix}${String(num + 1).padStart(4, '0')}`;
}

// 1. GET /api/public/restaurant/menu
router.get('/restaurant/menu', async (req, res) => {
  try {
    const tid = await resolvePublicTenant(req);
    const [tenantRes, settingsRes, productsRes, tablesRes, roomsRes] = await Promise.all([
      query('SELECT id, business_name, pack, contact FROM tenants WHERE id = $1', [tid]),
      query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]),
      query(`
        SELECT p.id, p.name, p.name_ur, p.category AS category_name, p.category,
               p.sale_rate AS price, p.sale_rate AS sale_price, p.sale_rate, p.mrp,
               p.image_url, p.barcode, p.is_active, p.stock_qty
        FROM products p
        WHERE p.tenant_id = $1 AND p.is_active = true
        ORDER BY COALESCE(p.category, 'General') ASC, p.name ASC
      `, [tid]),
      query('SELECT id, name, zone, status FROM tables_r WHERE tenant_id = $1 ORDER BY name ASC', [tid]),
      query('SELECT id, number, type, rate, status FROM rooms WHERE tenant_id = $1 ORDER BY number ASC', [tid]),
    ]);

    const settingsMap = {};
    for (const r of settingsRes.rows) {
      settingsMap[r.key] = r.value;
    }

    const tenant = tenantRes.rows[0] || {};
    const store = {
      tenant_id: tid,
      name: resolveStoreName(settingsMap.store_name, tenant.business_name) || 'Food Palace & Hotel',
      address: settingsMap.store_address || 'Central Boulevard, City Center',
      phone: settingsMap.store_phone || tenant.contact || '0300-1234567',
      logo: settingsMap.logo_url || settingsMap.school_logo || '',
      currency: settingsMap.currency || 'PKR',
      pack: tenant.pack || 'restaurant',
      lat: Number(settingsMap.restaurant_lat) || 33.7167,
      lng: Number(settingsMap.restaurant_lng) || 73.0667,
      delivery_base_fee: Number(settingsMap.delivery_base_fee) || 120,
      free_delivery_threshold: Number(settingsMap.free_delivery_threshold) || 1500,
    };

    const categoriesSet = new Set();
    productsRes.rows.forEach(p => {
      categoriesSet.add(p.category_name || 'Special Dishes');
    });

    res.json({
      store,
      categories: Array.from(categoriesSet),
      products: productsRes.rows,
      tables: tablesRes.rows,
      rooms: roomsRes.rows,
    });
  } catch (err) {
    console.error('public menu error:', err);
    res.status(500).json({ error: 'Failed to load menu' });
  }
});

// 2. POST /api/public/restaurant/order
router.post('/restaurant/order', async (req, res) => {
  try {
    const b = req.body || {};
    const tid = await resolvePublicTenant(req);
    const items = Array.isArray(b.items) ? b.items : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item' });
    }

    const orderType = b.order_type || 'delivery';
    let customerName = String(b.customer_name || '').trim();
    let customerPhone = String(b.customer_phone || '').trim();
    if (!customerName) {
      customerName = orderType === 'dinein' ? (b.table_name ? `Table ${b.table_name}` : 'Table Guest') : 'Valued Customer';
    }
    if (!customerPhone && orderType === 'dinein') {
      customerPhone = 'Dine-In';
    }
    const deliveryAddress = b.delivery_address ? String(b.delivery_address).trim() : null;
    const deliveryLat = b.delivery_lat !== undefined && b.delivery_lat !== null && b.delivery_lat !== '' ? Number(b.delivery_lat) : null;
    const deliveryLng = b.delivery_lng !== undefined && b.delivery_lng !== null && b.delivery_lng !== '' ? Number(b.delivery_lng) : null;
    const cookingNotes = b.cooking_notes ? String(b.cooking_notes).trim() : null;
    const paymentMethod = b.payment_method || 'cod';

    const tableId = b.table_id ? Number(b.table_id) : null;
    const roomId = b.room_id ? Number(b.room_id) : null;

    let subtotal = 0;
    const validatedItems = [];
    for (const it of items) {
      const pid = Number(it.product_id);
      const qty = Math.max(1, Number(it.qty) || 1);
      const pr = await query('SELECT id, name, sale_rate, mrp FROM products WHERE tenant_id = $1 AND id = $2 AND is_active = true', [tid, pid]);
      const p = pr.rows[0];
      if (!p) continue;
      const rate = Number(p.sale_rate || it.rate || 0);
      const lineTotal = rate * qty;
      subtotal += lineTotal;
      validatedItems.push({
        product_id: p.id,
        product_name: it.product_name || p.name,
        qty,
        rate,
        line_total: lineTotal,
        notes: it.notes || null,
      });
    }

    if (validatedItems.length === 0) {
      return res.status(400).json({ error: 'No valid products in order' });
    }

    let deliveryCharges = 0;
    if (orderType === 'delivery') {
      deliveryCharges = subtotal >= 1500 ? 0 : 120;
    }
    const totalAmount = subtotal + deliveryCharges;

    const prefix = orderType === 'room_service' ? 'RM' : orderType === 'dinein' ? 'TB' : 'FD';
    const orderNo = await getNextFoodOrderNo(tid, prefix);
    const trackingToken = 'tr_' + crypto.randomBytes(12).toString('hex');

    const client = await getClient();
    try {
      await client.query('BEGIN');

      const ir = await client.query(
        `INSERT INTO kot_orders (
          tenant_id, table_id, room_id, items, status, order_type,
          order_no, customer_name, customer_phone, delivery_address,
          delivery_lat, delivery_lng, delivery_charges, total_amount,
          cooking_notes, payment_method, paid_status, tracking_token, created_at
        ) VALUES (
          $1, $2, $3, $4, 'new', $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13,
          $14, $15, false, $16, $17
        ) RETURNING id`,
        [
          tid, tableId, roomId, JSON.stringify(validatedItems), orderType,
          orderNo, customerName, customerPhone, deliveryAddress,
          deliveryLat, deliveryLng, deliveryCharges, totalAmount,
          cookingNotes, paymentMethod, trackingToken, nowIso()
        ]
      );

      const kotId = ir.rows[0].id;

      if (tableId) {
        await client.query(
          "UPDATE tables_r SET status = 'occupied', occupied_since = COALESCE(occupied_since, now()) WHERE tenant_id = $1 AND id = $2",
          [tid, tableId]
        );
      }

      await client.query('COMMIT');

      const notifTitle = orderType === 'room_service'
        ? `🛎️ New Room Service Order: ${orderNo}`
        : orderType === 'dinein'
        ? `🍽️ New Table Order: ${orderNo}`
        : `🛵 New Food Delivery: ${orderNo}`;

      const notifBody = `${customerName} (${customerPhone || 'Direct'}) • ${validatedItems.length} items • Rs. ${totalAmount.toLocaleString()} • ${deliveryAddress || 'Order Placed'}`;

      await notify(tid, {
        type: 'online_food_order',
        title: notifTitle,
        body: notifBody,
        link: '/kds',
      });

      res.status(201).json({
        ok: true,
        order_id: kotId,
        order_no: orderNo,
        tracking_token: trackingToken,
        status: 'new',
        subtotal,
        delivery_charges: deliveryCharges,
        total_amount: totalAmount,
        order_type: orderType,
      });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch {}
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('public order error:', err);
    res.status(500).json({ error: err.message || 'Failed to place order' });
  }
});

// 2b. POST /api/public/restaurant/call-waiter (Customer requests Waiter / Water / Bill from Table QR/Tablet)
router.post('/restaurant/call-waiter', async (req, res) => {
  try {
    const tid = await resolvePublicTenant(req);
    const { table_id, table_name, request_type, note } = req.body || {};
    if (!table_id && !table_name) return res.status(400).json({ error: 'table_id or table_name is required' });

    let tableName = table_name;
    if (!tableName && table_id) {
      const tr = await query('SELECT name FROM tables_r WHERE tenant_id = $1 AND id = $2', [tid, Number(table_id)]);
      tableName = tr.rows[0]?.name ? `Table ${tr.rows[0].name}` : `Table #${table_id}`;
    }

    const typeStr = request_type === 'bill' ? 'Bill Request (بل کی درخواست)' : request_type === 'water' ? 'Water Request (پانی کی درخواست)' : 'Call Waiter (ویٹر سروس)';
    const emoji = request_type === 'bill' ? '🧾' : request_type === 'water' ? '💧' : '🛎️';

    await notify(tid, {
      type: 'table_call_waiter',
      title: `${emoji} ${tableName}: ${typeStr}`,
      body: note || `Guest at ${tableName} requested ${typeStr}`,
      link: '/tables',
    });

    res.json({ ok: true, message: 'Waiter service requested successfully' });
  } catch (err) {
    console.error('call-waiter error:', err);
    res.status(500).json({ error: err.message || 'Failed to notify waiter' });
  }
});

// 3. GET /api/public/restaurant/track/:token
router.get('/restaurant/track/:token', async (req, res) => {
  try {
    const token = String(req.params.token).trim();
    const r = await query(
      `SELECT k.*, t.name AS table_name, rm.number AS room_number,
              ten.business_name, ten.contact AS store_phone
       FROM kot_orders k
       LEFT JOIN tables_r t ON t.id = k.table_id AND t.tenant_id = k.tenant_id
       LEFT JOIN rooms rm ON rm.id = k.room_id AND rm.tenant_id = k.tenant_id
       LEFT JOIN tenants ten ON ten.id = k.tenant_id
       WHERE k.tracking_token = $1 OR k.order_no = $1
       LIMIT 1`,
      [token]
    );

    const order = r.rows[0];
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    let items = [];
    try { items = JSON.parse(order.items || '[]'); } catch { items = []; }

    const sRes = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [order.tenant_id]);
    const settingsMap = {};
    for (const s of sRes.rows) {
      settingsMap[s.key] = s.value;
    }

    const store = {
      name: resolveStoreName(settingsMap.store_name, order.business_name) || 'Restaurant & Hotel',
      address: settingsMap.store_address || 'Central Boulevard, City Center',
      phone: settingsMap.store_phone || order.store_phone || '0300-1234567',
      lat: Number(settingsMap.restaurant_lat) || 33.7167,
      lng: Number(settingsMap.restaurant_lng) || 73.0667,
    };

    res.json({
      order_no: order.order_no,
      status: order.status,
      order_type: order.order_type,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      delivery_address: order.delivery_address,
      delivery_lat: order.delivery_lat ? Number(order.delivery_lat) : null,
      delivery_lng: order.delivery_lng ? Number(order.delivery_lng) : null,
      delivery_charges: Number(order.delivery_charges) || 0,
      total_amount: Number(order.total_amount) || 0,
      cooking_notes: order.cooking_notes,
      payment_method: order.payment_method,
      paid_status: !!order.paid_status,
      tracking_token: order.tracking_token,
      created_at: order.created_at,
      table_name: order.table_name,
      room_number: order.room_number,
      items,
      store,
      rider: (order.rider_name || order.rider_lat) ? {
        id: order.rider_id,
        name: order.rider_name || 'Delivery Partner',
        phone: order.rider_phone || '',
        vehicle: order.rider_vehicle || 'Motorcycle (Delivery Bike)',
        lat: order.rider_lat ? Number(order.rider_lat) : null,
        lng: order.rider_lng ? Number(order.rider_lng) : null,
        updated_at: order.rider_location_updated_at,
      } : null,
    });
  } catch (err) {
    console.error('track error:', err);
    res.status(500).json({ error: 'Failed to fetch order status' });
  }
});

// 4. POST /api/public/restaurant/rider/location
router.post('/restaurant/rider/location', async (req, res) => {
  try {
    const { tracking_token, order_no, lat, lng } = req.body || {};
    if (!lat || !lng) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }
    const token = tracking_token || order_no;
    if (!token) {
      return res.status(400).json({ error: 'tracking_token or order_no is required' });
    }

    await query(
      `UPDATE kot_orders 
       SET rider_lat = $1, rider_lng = $2, rider_location_updated_at = now()
       WHERE tracking_token = $3 OR order_no = $3`,
      [Number(lat), Number(lng), token]
    );

    res.json({ ok: true, lat: Number(lat), lng: Number(lng), updated_at: new Date().toISOString() });
  } catch (err) {
    console.error('rider location error:', err);
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// 5. GET /api/public/restaurant/riders
router.get('/restaurant/riders', async (req, res) => {
  try {
    const tid = await resolvePublicTenant(req);
    const empRes = await query(
      `SELECT id, name, phone, designation, cnic, vehicle_type, vehicle_no
       FROM employees
       WHERE tenant_id = $1 AND is_active = true AND (LOWER(designation) LIKE '%driver%' OR LOWER(designation) LIKE '%rider%' OR LOWER(designation) LIKE '%delivery%' OR vehicle_no IS NOT NULL)
       ORDER BY name ASC`,
      [tid]
    );
    const userRes = await query(
      `SELECT id, username AS name, role, phone, vehicle_no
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
  } catch (err) {
    console.error('riders error:', err);
    res.status(500).json({ error: 'Failed to fetch riders' });
  }
});

// 6. GET /api/public/restaurant/rider/orders
router.get('/restaurant/rider/orders', async (req, res) => {
  try {
    const tid = await resolvePublicTenant(req);
    const riderId = req.query.rider_id ? Number(req.query.rider_id) : null;
    const phone = req.query.phone ? String(req.query.phone).trim() : null;

    const conds = ['k.tenant_id = $1'];
    const params = [tid];

    if (riderId) {
      conds.push(`k.rider_id = $${params.length + 1}`);
      params.push(riderId);
    } else if (phone) {
      conds.push(`k.rider_phone = $${params.length + 1}`);
      params.push(phone);
    } else {
      conds.push(`(k.status IN ('ready', 'on_the_way') OR (k.status = 'delivered' AND k.created_at >= (now() - interval '24 hours')))`);
    }

    const r = await query(
      `SELECT k.*, t.name AS table_name, rm.number AS room_number,
              ten.business_name, ten.contact AS store_phone
       FROM kot_orders k
       LEFT JOIN tables_r t ON t.id = k.table_id AND t.tenant_id = k.tenant_id
       LEFT JOIN rooms rm ON rm.id = k.room_id AND rm.tenant_id = k.tenant_id
       LEFT JOIN tenants ten ON ten.id = k.tenant_id
       WHERE ${conds.join(' AND ')}
       ORDER BY 
         CASE WHEN k.status = 'on_the_way' THEN 1 WHEN k.status = 'ready' THEN 2 ELSE 3 END,
         k.id DESC`,
      params
    );

    const orders = r.rows.map(row => {
      let items = [];
      try { items = JSON.parse(row.items || '[]'); } catch { items = []; }
      return {
        ...row,
        items,
        delivery_charges: Number(row.delivery_charges) || 0,
        total_amount: Number(row.total_amount) || 0,
      };
    });

    res.json(orders);
  } catch (err) {
    console.error('rider orders error:', err);
    res.status(500).json({ error: 'Failed to fetch rider orders' });
  }
});

// 7. POST /api/public/restaurant/rider/deliver
router.post('/restaurant/rider/deliver', async (req, res) => {
  try {
    const { order_id, order_no, tracking_token, payment_method } = req.body || {};
    const key = tracking_token || order_no || order_id;
    if (!key) return res.status(400).json({ error: 'order identification required' });

    const kr = await query(
      `SELECT * FROM kot_orders WHERE tracking_token = $1 OR order_no = $1 OR id = $2 LIMIT 1`,
      [String(key), Number(order_id) || -1]
    );
    const kot = kr.rows[0];
    if (!kot) return res.status(404).json({ error: 'Order not found' });
    if (kot.status === 'delivered') {
      return res.json({ ok: true, status: 'delivered', already: true });
    }

    const tid = kot.tenant_id;
    const client = await getClient();
    try {
      await client.query('BEGIN');

      let saleId = kot.sale_id;
      let items = [];
      try { items = JSON.parse(kot.items || '[]'); } catch { items = []; }

      // Auto-record sale if not yet recorded and not room_service
      if (!saleId && items.length > 0 && kot.order_type !== 'room_service') {
        const saleItems = items.map(it => ({
          product_id: it.product_id,
          variant_id: it.variant_id,
          qty: it.qty,
          rate: it.rate,
          line_discount: 0
        }));

        const brR = await client.query('SELECT id FROM branches WHERE tenant_id = $1 LIMIT 1', [tid]);
        const branchId = brR.rows[0]?.id || null;
        const usR = await client.query("SELECT id FROM users WHERE tenant_id = $1 AND role IN ('admin', 'cashier') LIMIT 1", [tid]);
        const cashierId = usR.rows[0]?.id || null;

        const prep = await prepareSale(client, tid, {
          items: saleItems,
          discount: 0,
          tax: 0,
          payment_method: payment_method || kot.payment_method || 'cash',
          customer_name: kot.customer_name || 'Online Customer',
          branch_id: branchId,
          cashier_id: cashierId,
        });

        const sale = await insertSaleTx(client, prep, {});
        saleId = sale.id;
      }

      // Room service charges to hotel room folio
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
        [saleId, tid, kot.id]
      );

      await client.query('COMMIT');

      await notify(tid, {
        type: 'kot_delivered',
        title: `✅ Delivered: ${kot.order_no || `#${kot.id}`}`,
        body: `Delivered by ${kot.rider_name || 'Rider'}. Payment collected.`,
        link: '/kds',
      });

      res.json({ ok: true, status: 'delivered', sale_id: saleId });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch {}
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('rider deliver error:', err);
    res.status(500).json({ error: err.message || 'Failed to complete delivery' });
  }
});

export default router;
