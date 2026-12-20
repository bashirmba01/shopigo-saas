// Distribution, Reseller & Field Order Booker (DSR) Router
// Full workflow: Field Order Booking -> Admin Confirmation & Packing -> Van Dispatch -> Delivery Challan -> Khata Settlement
import bcrypt from 'bcryptjs';
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';
import { notify } from '../notify.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// Server-side distribution money recompute (exported for tests): line
// totals derive from units × trade price × (1 − discount%), order
// discounts are capped at the subtotal, total never goes negative.
export function computeDistributionTotals(items, b = {}) {
  const round2 = (n) => Math.round(n * 100) / 100;
  const normItems = (Array.isArray(items) ? items : []).map((item) => {
    const packSize = Math.max(1, Number(item.pack_size) || 1);
    const cartons = Math.max(0, Number(item.qty_cartons) || 0);
    const pieces = Math.max(0, Number(item.qty_pieces) || 0);
    const units = item.total_units !== undefined && item.total_units !== null
      ? Math.max(0, Number(item.total_units) || 0)
      : cartons * packSize + pieces;
    const unitTp = Math.max(0, Number(item.unit_tp) || 0);
    const discPct = Math.min(100, Math.max(0, Number(item.discount_percent) || 0));
    const freeUnits = Math.max(0, Number(item.scheme_free_units) || 0);
    const lineTotal = round2(units * unitTp * (1 - discPct / 100));
    return { item, packSize, cartons, pieces, units, unitTp, discPct, freeUnits, lineTotal };
  });
  const subtotal = round2(normItems.reduce((s, n) => s + n.lineTotal, 0));
  const discount = Math.min(subtotal, Math.max(0, Number(b.discount) || 0));
  const schemeDiscount = Math.min(subtotal - discount, Math.max(0, Number(b.scheme_discount) || 0));
  const tax = Math.max(0, Number(b.tax) || 0);
  const total = round2(Math.max(0, subtotal - discount - schemeDiscount + tax));
  return { normItems, subtotal, discount, schemeDiscount, tax, total };
}

// Helper to generate next sequential Order Number
async function getNextOrderNo(tid) {
  const currentYear = new Date().getFullYear();
  const prefix = `DO-${currentYear}-`;
  const r = await query(
    `SELECT order_no FROM distribution_orders WHERE tenant_id = $1 AND order_no LIKE $2 ORDER BY id DESC LIMIT 1`,
    [tid, `${prefix}%`]
  );
  if (!r.rows[0]) return `${prefix}0001`;
  const lastNum = parseInt(r.rows[0].order_no.replace(prefix, ''), 10) || 0;
  return `${prefix}${String(lastNum + 1).padStart(4, '0')}`;
}

// Helper to generate next sequential Challan Number
async function getNextChallanNo(tid) {
  const currentYear = new Date().getFullYear();
  const prefix = `CH-${currentYear}-`;
  const r = await query(
    `SELECT challan_no FROM distribution_orders WHERE tenant_id = $1 AND challan_no LIKE $2 ORDER BY id DESC LIMIT 1`,
    [tid, `${prefix}%`]
  );
  if (!r.rows[0]) return `${prefix}0001`;
  const lastNum = parseInt(r.rows[0].challan_no.replace(prefix, ''), 10) || 0;
  return `${prefix}${String(lastNum + 1).padStart(4, '0')}`;
}

// Helper to generate next sequential Van Trip Number
async function getNextTripNo(tid) {
  const currentYear = new Date().getFullYear();
  const prefix = `TRIP-${currentYear}-`;
  const r = await query(
    `SELECT trip_no FROM distribution_van_trips WHERE tenant_id = $1 AND trip_no LIKE $2 ORDER BY id DESC LIMIT 1`,
    [tid, `${prefix}%`]
  );
  if (!r.rows[0]) return `${prefix}0001`;
  const lastNum = parseInt(r.rows[0].trip_no.replace(prefix, ''), 10) || 0;
  return `${prefix}${String(lastNum + 1).padStart(4, '0')}`;
}

// Auto-seed demo FMCG data if tenant has no distribution data
async function ensureDistributionSeed(tid) {
  try {
    const prodCountRes = await query(`SELECT COUNT(*) AS c FROM products WHERE tenant_id = $1 AND company IS NOT NULL`, [tid]);
    if (Number(prodCountRes.rows[0]?.c || 0) === 0) {
      const demoProducts = [
        { name: 'Sooper Biscuit Family Pack', name_ur: 'سوپر بسکٹ فیملی پیک', sku: 'EBM-SOP-01', barcode: '89610111', category: 'Biscuits & Bakery', company: 'Peek Freans (EBM)', carton_qty: 24, trade_price: 1850, sale_rate: 2160, mrp: 2160, stock_qty: 120, scheme: '24+1 Free Ctn' },
        { name: 'Rio Strawberry Cream Box', name_ur: 'ریو اسٹرابیری بسکٹ', sku: 'EBM-RIO-02', barcode: '89610112', category: 'Biscuits & Bakery', company: 'Peek Freans (EBM)', carton_qty: 36, trade_price: 1440, sale_rate: 1800, mrp: 1800, stock_qty: 180, scheme: '5% Special Scheme' },
        { name: 'Chocolatto Center Filled Box', name_ur: 'چاکلیٹو سینٹر فِلڈ', sku: 'BSC-CHO-01', barcode: '89610113', category: 'Biscuits & Bakery', company: 'Bisconni', carton_qty: 24, trade_price: 1920, sale_rate: 2400, mrp: 2400, stock_qty: 90, scheme: '12+1 Free' },
        { name: 'Coca-Cola 1.5L PET Pack', name_ur: 'کوکا کولا 1.5 لیٹر پیٹ پیک', sku: 'CCB-COK-15', barcode: '89610114', category: 'Cold Drinks & Beverages', company: 'Coca-Cola Beverages', carton_qty: 6, trade_price: 950, sale_rate: 1080, mrp: 1080, stock_qty: 250, scheme: '10 Ctn + 1 Free' },
        { name: 'Sprite 1.5L PET Pack', name_ur: 'اسپرائٹ 1.5 لیٹر پیٹ پیک', sku: 'CCB-SPR-15', barcode: '89610115', category: 'Cold Drinks & Beverages', company: 'Coca-Cola Beverages', carton_qty: 6, trade_price: 950, sale_rate: 1080, mrp: 1080, stock_qty: 200, scheme: 'Regular TP' },
        { name: 'Gourmet Cola Cans 250ml', name_ur: 'گورمے کولا کین 250 ملی', sku: 'GRM-CAN-25', barcode: '89610116', category: 'Cold Drinks & Beverages', company: 'Gourmet Foods', carton_qty: 24, trade_price: 1550, sale_rate: 1920, mrp: 1920, stock_qty: 140, scheme: '24+2 Free Cans' },
        { name: 'National Recipe Masala Mix', name_ur: 'نیشنل بریانی مصالحہ ڈبہ', sku: 'NAT-REC-01', barcode: '89610117', category: 'Spices & Grocery', company: 'National Foods', carton_qty: 12, trade_price: 1100, sale_rate: 1320, mrp: 1320, stock_qty: 300, scheme: '5% Scheme Discount' },
        { name: 'Tapal Danedar Tea 400g Ctn', name_ur: 'ٹپال دانہ دار چائے 400 گرام', sku: 'TPL-DAN-40', barcode: '89610118', category: 'Tea & Coffee', company: 'Tapal Tea', carton_qty: 12, trade_price: 6800, sale_rate: 7440, mrp: 7440, stock_qty: 80, scheme: 'Rs. 50/ctn Cash Scheme' },
      ];
      for (const p of demoProducts) {
        await query(
          `INSERT INTO products (tenant_id, name, name_ur, sku, barcode, category, company, brand, carton_qty, trade_price, unit, purchase_rate, sale_rate, mrp, stock_qty, min_stock, scheme, pack, is_active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, 'ctn', $9 * 0.9, $10, $11, $12, 10, $13, 'all', true, $14)
           ON CONFLICT DO NOTHING`,
          [tid, p.name, p.name_ur, p.sku, p.barcode, p.category, p.company, p.carton_qty, p.trade_price, p.sale_rate, p.mrp, p.stock_qty, p.scheme, nowIso()]
        );
      }
    }

    const custCountRes = await query(`SELECT COUNT(*) AS c FROM customers WHERE tenant_id = $1 AND shop_name IS NOT NULL`, [tid]);
    if (Number(custCountRes.rows[0]?.c || 0) === 0) {
      const demoShops = [
        { name: 'Al-Madina Super Store', shop_name: 'Al-Madina Super Store', shopkeeper: 'Haji Abdul Rasheed', phone: '0300-1122334', address: 'Shop #12, Main Bazaar Chowk, Near Markazi Masjid', route: 'Main Bazaar Route', credit_limit: 100000, balance: 15500 },
        { name: 'Bismillah Karyana Store', shop_name: 'Bismillah Karyana Store', shopkeeper: 'Muhammad Aslam', phone: '0301-5544332', address: 'Shop #4, Gali #2, Saddar Bazaar Market', route: 'Saddar Market Route', credit_limit: 60000, balance: 8400 },
        { name: 'Subhan Allah Mini Mart', shop_name: 'Subhan Allah Mini Mart', shopkeeper: 'Tariq Mehmood', phone: '0302-8877665', address: 'Opposite District Hospital, Civil Lines Road', route: 'Civil Lines Route', credit_limit: 80000, balance: 0 },
        { name: 'Khan Karyana & Cold Corner', shop_name: 'Khan Karyana & Cold Corner', shopkeeper: 'Imran Khan', phone: '0303-9988776', address: 'Stop #5, G.T Road Near Toll Plaza', route: 'G.T Road Market Route', credit_limit: 50000, balance: 5200 },
        { name: 'Rajput Super Mart', shop_name: 'Rajput Super Mart', shopkeeper: 'Rana Zahid', phone: '0304-4433221', address: 'Commercial Market, Model Town Block B', route: 'Model Town Route', credit_limit: 120000, balance: 22000 },
      ];
      for (const s of demoShops) {
        await query(
          `INSERT INTO customers (tenant_id, name, shop_name, shopkeeper_name, phone, address, route_area, credit_limit, balance, is_active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10)`,
          [tid, s.name, s.shop_name, s.shopkeeper, s.phone, s.address, s.route, s.credit_limit, s.balance, nowIso()]
        );
      }
    }

    const empCountRes = await query(`SELECT COUNT(*) AS c FROM employees WHERE tenant_id = $1 AND role = 'order_booker'`, [tid]);
    if (Number(empCountRes.rows[0]?.c || 0) === 0) {
      const demoBookers = [
        { name: 'Muhammad Usman (Booker-01)', phone: '0300-9876543', route: 'Main Bazaar Route', commission: 2.5, target: 800000, pin: '1001' },
        { name: 'Kamran Tariq (Booker-02)', phone: '0302-1234567', route: 'Saddar Market Route', commission: 2.0, target: 600000, pin: '1002' },
        { name: 'Bilal Ahmad (Booker-03)', phone: '0304-7788990', route: 'Model Town Route', commission: 2.5, target: 750000, pin: '1003' },
      ];
      for (const eb of demoBookers) {
        await query(
          `INSERT INTO employees (tenant_id, name, role, phone, branch, assigned_route, commission_rate, monthly_target, login_pin, is_active, created_at)
           VALUES ($1, $2, 'order_booker', $3, 'Head Office', $4, $5, $6, $7, true, $8)`,
          [tid, eb.name, eb.phone, eb.route, eb.commission, eb.target, eb.pin, nowIso()]
        );
      }
    }

    const distCountRes = await query(`SELECT COUNT(*) AS c FROM employees WHERE tenant_id = $1 AND role = 'distributor'`, [tid]);
    if (Number(distCountRes.rows[0]?.c || 0) === 0) {
      const demoDrivers = [
        { name: 'Muhammad Asif (Driver-01)', phone: '0301-7766554', vehicle_type: 'Suzuki Ravi (Van #1)', vehicle_no: 'LEA-4521', route: 'Main Bazaar Route' },
        { name: 'Tariq Mehmood (Distributor-02)', phone: '0303-4455667', vehicle_type: 'Suzuki Bolan (Van #2)', vehicle_no: 'KHI-8910', route: 'Saddar Market Route' },
        { name: 'Shahid Khan (Loader-03)', phone: '0304-9988112', vehicle_type: 'Shahzore Truck (Route 3)', vehicle_no: 'RWP-3344', route: 'G.T Road Market Route' },
      ];
      for (const d of demoDrivers) {
        await query(
          `INSERT INTO employees (tenant_id, name, role, phone, branch, assigned_route, vehicle_type, vehicle_no, is_active, created_at)
           VALUES ($1, $2, 'distributor', $3, 'Distribution Center', $4, $5, $6, true, $7)`,
          [tid, d.name, d.phone, d.route, d.vehicle_type, d.vehicle_no, nowIso()]
        );
      }
    }

    // Ensure demo user login accounts for Order Booker & Distributor
    const bookerUserRes = await query(`SELECT COUNT(*) AS c FROM users WHERE tenant_id = $1 AND role = 'order_booker'`, [tid]);
    if (Number(bookerUserRes.rows[0]?.c || 0) === 0) {
      await query(
        `INSERT INTO users (tenant_id, username, password_hash, role, phone, assigned_route, is_active, created_at)
         VALUES ($1, 'booker1', $2, 'order_booker', '0300-9876543', 'Main Bazaar Route', true, $3)
         ON CONFLICT (username) DO NOTHING`,
        [tid, bcrypt.hashSync('booker123', 10), nowIso()]
      );
    }

    const distUserRes = await query(`SELECT COUNT(*) AS c FROM users WHERE tenant_id = $1 AND role = 'distributor'`, [tid]);
    if (Number(distUserRes.rows[0]?.c || 0) === 0) {
      await query(
        `INSERT INTO users (tenant_id, username, password_hash, role, phone, assigned_route, vehicle_type, vehicle_no, is_active, created_at)
         VALUES ($1, 'distributor1', $2, 'distributor', '0301-7766554', 'Main Bazaar Route', 'Suzuki Ravi', 'LEA-4521', true, $3)
         ON CONFLICT (username) DO NOTHING`,
        [tid, bcrypt.hashSync('dist123', 10), nowIso()]
      );
    }
  } catch (err) {
    console.error('ensureDistributionSeed error:', err);
  }
}

// GET /api/distribution/orders — list with filters
router.get('/orders', async (req, res) => {
  const tid = req.user.tenantId;
  await ensureDistributionSeed(tid);
  const { status, booker_id, distributor_id, route, q, date, page = 1, limit = 50 } = req.query;

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
  const offset = (pageNum - 1) * limitNum;

  const conds = ['o.tenant_id = $1'];
  const params = [tid];

  if (status && status !== 'all') {
    conds.push(`o.status = $${params.length + 1}`);
    params.push(status);
  }
  if (booker_id && booker_id !== 'all') {
    conds.push(`(o.booker_id = $${params.length + 1} OR o.booker_name ILIKE $${params.length + 2})`);
    params.push(Number(booker_id), `%${booker_id}%`);
  }
  if (distributor_id && distributor_id !== 'all') {
    conds.push(`(o.distributor_id = $${params.length + 1} OR o.driver_name ILIKE $${params.length + 2})`);
    params.push(Number(distributor_id), `%${distributor_id}%`);
  }
  // Role scoping: if distributor, default to their deliveries unless all=1
  if (req.user.role === 'distributor' && req.query.all !== '1') {
    conds.push(`(o.distributor_id = $${params.length + 1} OR o.driver_name ILIKE $${params.length + 2} OR o.driver_phone = $${params.length + 3})`);
    params.push(req.user.id, `%${req.user.username}%`, req.user.phone || '');
  }
  // Role scoping: if order_booker, default to their bookings unless all=1
  if (req.user.role === 'order_booker' && req.query.all !== '1') {
    conds.push(`(o.booker_id = $${params.length + 1} OR o.booker_name ILIKE $${params.length + 2})`);
    params.push(req.user.id, `%${req.user.username}%`);
  }
  if (route && route !== 'all') {
    conds.push(`o.route_area ILIKE $${params.length + 1}`);
    params.push(`%${route}%`);
  }
  if (date) {
    conds.push(`DATE(o.created_at) = $${params.length + 1}`);
    params.push(date);
  }
  if (q) {
    conds.push(`(o.order_no ILIKE $${params.length + 1} OR o.shop_name ILIKE $${params.length + 1} OR o.shopkeeper_name ILIKE $${params.length + 1} OR o.phone ILIKE $${params.length + 1} OR o.address ILIKE $${params.length + 1} OR o.booker_name ILIKE $${params.length + 1} OR o.driver_name ILIKE $${params.length + 1} OR o.vehicle_no ILIKE $${params.length + 1} OR o.challan_no ILIKE $${params.length + 1})`);
    params.push(`%${q}%`);
  }

  const whereClause = conds.join(' AND ');

  const countRes = await query(`SELECT COUNT(*) AS total FROM distribution_orders o WHERE ${whereClause}`, params);
  const total = Number(countRes.rows[0]?.total || 0);

  const ordersRes = await query(
    `SELECT o.*,
       (SELECT COUNT(*) FROM distribution_order_items oi WHERE oi.tenant_id = $1 AND oi.order_id = o.id) AS item_count
     FROM distribution_orders o
     WHERE ${whereClause}
     ORDER BY o.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limitNum, offset]
  );

  res.json({
    data: ordersRes.rows.map(flags01),
    total,
    page: pageNum,
    limit: limitNum,
  });
});

// GET /api/distribution/orders/:id — order details with line items
router.get('/orders/:id', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);

  const orderRes = await query(
    `SELECT o.*, c.balance AS customer_current_balance, c.credit_limit AS customer_credit_limit
     FROM distribution_orders o
     LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = $1
     WHERE o.tenant_id = $1 AND o.id = $2`,
    [tid, id]
  );

  const order = orderRes.rows[0];
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const itemsRes = await query(
    `SELECT oi.*, p.stock_qty AS current_stock, p.image_url, p.barcode
     FROM distribution_order_items oi
     LEFT JOIN products p ON p.id = oi.product_id AND p.tenant_id = $1
     WHERE oi.tenant_id = $1 AND oi.order_id = $2
     ORDER BY oi.id ASC`,
    [tid, id]
  );

  order.items = itemsRes.rows.map(flags01);
  res.json(flags01(order));
});

// POST /api/distribution/orders — create new order from Field Booker app
router.post('/orders', async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};

  const visitType = b.visit_type || 'order'; // 'order' | 'no_order' | 'shop_closed'
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0 && visitType === 'order') {
    return res.status(400).json({ error: 'Order must contain at least one item' });
  }
  if (!b.shop_name || !String(b.shop_name).trim()) {
    return res.status(400).json({ error: 'Shop Name is required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const orderNo = await getNextOrderNo(tid);
    // Server-side money recompute: never trust client totals.
    const { normItems, subtotal, discount, schemeDiscount, tax, total } = computeDistributionTotals(items, b);
    if (visitType === 'order' && normItems.some((n) => n.units <= 0)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Each order item needs a positive quantity' });
    }

    // Auto-resolve or create customer record if needed
    let customerId = b.customer_id ? Number(b.customer_id) : null;
    if (!customerId && b.shop_name) {
      const existingCust = await client.query(
        `SELECT id FROM customers WHERE tenant_id = $1 AND (name ILIKE $2 OR shop_name ILIKE $2) LIMIT 1`,
        [tid, String(b.shop_name).trim()]
      );
      if (existingCust.rows[0]) {
        customerId = existingCust.rows[0].id;
      } else {
        const newCustRes = await client.query(
          `INSERT INTO customers (tenant_id, name, shop_name, shopkeeper_name, phone, address, route_area, credit_limit, balance, is_active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 50000, 0, true, $8) RETURNING id`,
          [
            tid,
            String(b.shop_name).trim(),
            String(b.shop_name).trim(),
            b.shopkeeper_name || null,
            b.phone || null,
            b.address || 'Market Route',
            b.route_area || null,
            nowIso()
          ]
        );
        customerId = newCustRes.rows[0].id;
      }
    }

    const initialStatus = (visitType === 'shop_closed' || visitType === 'no_order') ? 'visit_recorded' : 'booked';

    const orderInsertRes = await client.query(
      `INSERT INTO distribution_orders (
         tenant_id, branch_id, order_no, booker_id, booker_name, booker_phone,
         customer_id, shop_name, shopkeeper_name, phone, address, route_area, company_brand,
         subtotal, discount, scheme_discount, tax, total, payment_type, credit_days, delivery_date,
         status, booking_notes,
         shop_photo_url, shop_photo_lat, shop_photo_lng, shop_photo_time, visit_type,
         created_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11, $12, $13,
         $14, $15, $16, $17, $18, $19, $20, $21,
         $22, $23,
         $24, $25, $26, $27, $28,
         $29
       ) RETURNING id, order_no`,
      [
        tid,
        req.user.branchId || null,
        orderNo,
        b.booker_id ? Number(b.booker_id) : null,
        b.booker_name || req.user.username || 'Field Booker',
        b.booker_phone || null,
        customerId,
        String(b.shop_name).trim(),
        b.shopkeeper_name || null,
        b.phone || null,
        b.address || 'Market Route',
        b.route_area || null,
        b.company_brand || null,
        subtotal,
        discount,
        schemeDiscount,
        tax,
        total,
        b.payment_type || 'cash_on_delivery',
        Number(b.credit_days) || 0,
        b.delivery_date || todayKey(),
        initialStatus,
        b.booking_notes || null,
        b.shop_photo_url || null,
        b.shop_photo_lat ? Number(b.shop_photo_lat) : null,
        b.shop_photo_lng ? Number(b.shop_photo_lng) : null,
        b.shop_photo_time || nowIso(),
        visitType,
        nowIso()
      ]
    );

    const orderId = orderInsertRes.rows[0].id;

    for (const n of normItems) {
      const item = n.item;
      await client.query(
        `INSERT INTO distribution_order_items (
           tenant_id, order_id, product_id, product_name, product_name_ur, company_brand,
           pack_type, pack_size, qty_cartons, qty_pieces, total_units, unit_tp, mrp,
           discount_percent, scheme_free_units, line_total, notes
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11, $12, $13,
           $14, $15, $16, $17
         )`,
        [
          tid,
          orderId,
          item.product_id ? Number(item.product_id) : null,
          String(item.product_name || '').trim(),
          item.product_name_ur || null,
          item.company_brand || null,
          item.pack_type || 'carton',
          n.packSize,
          n.cartons,
          n.pieces,
          n.units,
          n.unitTp,
          item.mrp ? Number(item.mrp) : null,
          n.discPct,
          n.freeUnits,
          n.lineTotal,
          item.notes || null
        ]
      );
    }

    try {
      await logAudit(req.user.id, 'distribution.order.create', 'distribution_orders', orderId, { order_no: orderNo, total, shop_name: b.shop_name, visit_type: visitType }, tid);
    } catch {}

    // Real-time In-App Alert for Admin & Warehouse
    try {
      const notifTitle = visitType === 'shop_closed'
        ? `🚫 دکان بند لاگ: ${String(b.shop_name).trim()}`
        : visitType === 'no_order'
        ? `📝 وزٹ رپورٹ: ${String(b.shop_name).trim()} (کوئی آرڈر نہیں)`
        : `📦 نیا آرڈر موصول ہوا: ${orderNo}`;

      await notify(
        tid,
        {
          type: 'order_booked',
          title: notifTitle,
          body: `${String(b.shop_name).trim()} (${b.route_area || 'Market Route'}) • بوکر: ${b.booker_name || req.user.username} • بل: Rs. ${Number(total).toLocaleString()}`,
          link: '/distribution',
        },
        client
      );
    } catch (notifErr) {
      console.warn('Order booking notification error:', notifErr);
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, id: orderId, order_no: orderNo, subtotal, discount, scheme_discount: schemeDiscount, tax, total });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    console.error('Error creating distribution order:', err);
    res.status(500).json({ error: err.message || 'Failed to create distribution order' });
  } finally {
    client.release();
  }
});

// PUT /api/distribution/orders/:id/status — update workflow status
router.put('/orders/:id/status', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const { status, booking_notes } = req.body || {};

  const validStatuses = ['booked', 'approved', 'packed', 'dispatched', 'delivered', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
  }
  if (status === 'delivered') {
    return res.status(400).json({ error: 'Use the deliver endpoint to mark an order delivered (stock + khata settlement)' });
  }
  const cur = await query('SELECT status FROM distribution_orders WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!cur.rows[0]) return res.status(404).json({ error: 'Order not found' });
  const from = cur.rows[0].status;
  const transitions = {
    booked: ['approved', 'packed', 'cancelled'],
    approved: ['packed', 'cancelled'],
    packed: ['dispatched', 'cancelled'],
    dispatched: [],
    delivered: [],
    cancelled: [],
    visit_recorded: [],
  };
  if (from !== status && !(transitions[from] || []).includes(status)) {
    return res.status(409).json({ error: `Cannot move order from '${from}' to '${status}'` });
  }

  const sets = ['status = $1'];
  const params = [status, tid, id];

  if (booking_notes !== undefined) {
    sets.push(`booking_notes = $${params.length + 1}`);
    params.push(booking_notes);
  }

  const r = await query(
    `UPDATE distribution_orders SET ${sets.join(', ')} WHERE tenant_id = $2 AND id = $3 RETURNING id, order_no, status`,
    params
  );

  if (!r.rows[0]) return res.status(404).json({ error: 'Order not found' });
  try {
    await logAudit(req.user.id, 'distribution.order.status', 'distribution_orders', id, { status }, tid);
  } catch {}

  res.json({ ok: true, order: flags01(r.rows[0]) });
});

// POST /api/distribution/orders/:id/dispatch — assign van, driver, generate delivery challan
router.post('/orders/:id/dispatch', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const { distributor_id, delivery_van, vehicle_no, vehicle_type, driver_name, driver_phone } = req.body || {};

  const orderRes = await query(`SELECT id, order_no, challan_no, status FROM distribution_orders WHERE tenant_id = $1 AND id = $2`, [tid, id]);
  const order = orderRes.rows[0];
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!['booked', 'approved', 'packed'].includes(order.status)) {
    return res.status(409).json({ error: `Order in status '${order.status}' cannot be dispatched` });
  }

  const challanNo = order.challan_no || await getNextChallanNo(tid);

  await query(
    `UPDATE distribution_orders SET
       status = 'dispatched',
       distributor_id = $1,
       delivery_van = $2,
       vehicle_no = $3,
       vehicle_type = $4,
       driver_name = $5,
       driver_phone = $6,
       challan_no = $7
     WHERE tenant_id = $8 AND id = $9`,
    [
      distributor_id ? Number(distributor_id) : null,
      delivery_van || vehicle_type || 'Suzuki Bolan / Ravi',
      vehicle_no || null,
      vehicle_type || null,
      driver_name || 'Assigned Driver',
      driver_phone || null,
      challanNo,
      tid,
      id
    ]
  );

  try {
    await logAudit(req.user.id, 'distribution.order.dispatch', 'distribution_orders', id, { challan_no: challanNo, delivery_van, driver_name, vehicle_no }, tid);
  } catch {}

  res.json({ ok: true, id, challan_no: challanNo, status: 'dispatched' });
});

// POST /api/distribution/orders/:id/deliver — mark delivered, deduct inventory & settle customer khata
router.post('/orders/:id/deliver', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const { paid_amount, delivery_photo_url, delivery_photo_lat, delivery_photo_lng, delivery_photo_time, trip_id } = req.body || {};

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT * FROM distribution_orders WHERE tenant_id = $1 AND id = $2`,
      [tid, id]
    );
    const order = orderRes.rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status === 'delivered') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order is already marked delivered' });
    }
    if (!['booked', 'approved', 'packed', 'dispatched'].includes(order.status)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Order in status '${order.status}' cannot be delivered` });
    }
    if (paid_amount !== undefined && (!Number.isFinite(Number(paid_amount)) || Number(paid_amount) < 0)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'paid_amount must be a non-negative number' });
    }
    const paid = paid_amount !== undefined ? Number(paid_amount) || 0 : Number(order.total) || 0;

    // Stock availability (paid units + scheme free units both leave stock)
    const itemsRes0 = await client.query(
      `SELECT product_id, total_units, scheme_free_units FROM distribution_order_items WHERE tenant_id = $1 AND order_id = $2`,
      [tid, id]
    );
    for (const it of itemsRes0.rows) {
      if (!it.product_id) continue;
      const need = (Number(it.total_units) || 0) + (Number(it.scheme_free_units) || 0);
      const pr = await client.query('SELECT name, stock_qty FROM products WHERE tenant_id = $1 AND id = $2', [tid, it.product_id]);
      if (pr.rows[0] && (Number(pr.rows[0].stock_qty) || 0) < need) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Insufficient stock for ${pr.rows[0].name}: need ${need}, have ${Number(pr.rows[0].stock_qty) || 0}` });
      }
    }

    await client.query(
      `UPDATE distribution_orders SET
         status = 'delivered',
         delivered_at = $1,
         paid_amount = $2,
         delivery_photo_url = COALESCE($5, delivery_photo_url),
         delivery_photo_lat = COALESCE($6, delivery_photo_lat),
         delivery_photo_lng = COALESCE($7, delivery_photo_lng),
         delivery_photo_time = COALESCE($8, delivery_photo_time),
         trip_id = COALESCE($9, trip_id)
       WHERE tenant_id = $3 AND id = $4`,
      [
        nowIso(),
        paid,
        tid,
        id,
        delivery_photo_url || null,
        delivery_photo_lat ? Number(delivery_photo_lat) : null,
        delivery_photo_lng ? Number(delivery_photo_lng) : null,
        delivery_photo_time || nowIso(),
        trip_id ? Number(trip_id) : null
      ]
    );

    // If assigned to a van trip, update trip stats
    if (trip_id) {
      await client.query(
        `UPDATE distribution_van_trips SET
           delivered_orders = delivered_orders + 1,
           total_cash_collected = total_cash_collected + $1
         WHERE tenant_id = $2 AND id = $3`,
        [paid, tid, Number(trip_id)]
      );
    }

    // Stock deduction for products (paid + scheme free units)
    for (const it of itemsRes0.rows) {
      if (it.product_id) {
        const need = (Number(it.total_units) || 0) + (Number(it.scheme_free_units) || 0);
        if (need > 0) {
          await client.query(
            `UPDATE products SET stock_qty = stock_qty - $1 WHERE tenant_id = $2 AND id = $3`,
            [need, tid, it.product_id]
          );
        }
      }
    }

    // Customer ledger & balance: always record debit=total, credit=paid
    // (overpayment becomes advance credit, balance goes negative).
    if (order.customer_id) {
      const remainingBalance = Math.round(((Number(order.total) || 0) - paid) * 100) / 100;
      await client.query(
        `UPDATE customers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3`,
        [remainingBalance, tid, order.customer_id]
      );
      await client.query(
        `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          tid,
          order.customer_id,
          todayKey(),
          order.challan_no || order.order_no,
          Number(order.total) || 0,
          paid,
          `Field Distribution Delivery (${order.shop_name})`,
          nowIso()
        ]
      );
    }

    try {
      await logAudit(req.user.id, 'distribution.order.deliver', 'distribution_orders', id, { total: order.total, paid_amount: paid, has_delivery_photo: !!delivery_photo_url }, tid);
    } catch {}

    await client.query('COMMIT');
    res.json({ ok: true, id, status: 'delivered', paid_amount: paid });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    console.error('Error marking distribution order delivered:', err);
    res.status(500).json({ error: err.message || 'Failed to complete delivery' });
  } finally {
    client.release();
  }
});

// GET /api/distribution/trips — list van delivery trips
router.get('/trips', async (req, res) => {
  const tid = req.user.tenantId;
  const { date, status, driver_id } = req.query;
  const conds = ['t.tenant_id = $1'];
  const params = [tid];

  if (date) {
    conds.push(`t.trip_date = $${params.length + 1}`);
    params.push(date);
  }
  if (status && status !== 'all') {
    conds.push(`t.status = $${params.length + 1}`);
    params.push(status);
  }
  if (driver_id && driver_id !== 'all') {
    conds.push(`(t.driver_id = $${params.length + 1} OR t.driver_name ILIKE $${params.length + 2})`);
    params.push(Number(driver_id), `%${driver_id}%`);
  }

  const r = await query(
    `SELECT t.*,
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND o.trip_id = t.id) AS assigned_orders_count,
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND o.trip_id = t.id AND o.status = 'delivered') AS actual_delivered_count,
       (SELECT COALESCE(SUM(o.paid_amount), 0) FROM distribution_orders o WHERE o.tenant_id = $1 AND o.trip_id = t.id AND o.status = 'delivered') AS actual_cash_collected
     FROM distribution_van_trips t
     WHERE ${conds.join(' AND ')}
     ORDER BY t.id DESC LIMIT 100`,
    params
  );
  res.json(r.rows.map(flags01));
});

// POST /api/distribution/trips/start — start a van delivery trip with morning meter reading photo
router.post('/trips/start', async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};
  const tripNo = await getNextTripNo(tid);

  const ir = await query(
    `INSERT INTO distribution_van_trips (
       tenant_id, branch_id, trip_no, driver_id, driver_name, driver_phone,
       vehicle_no, vehicle_type, assigned_route, trip_date,
       start_km, start_meter_photo, start_time, start_lat, start_lng,
       total_orders, status, notes, created_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10,
       $11, $12, $13, $14, $15,
       $16, 'started', $17, $18
     ) RETURNING *`,
    [
      tid,
      req.user.branchId || null,
      tripNo,
      b.driver_id ? Number(b.driver_id) : req.user.id,
      b.driver_name || req.user.username || 'Delivery Salesman',
      b.driver_phone || req.user.phone || null,
      b.vehicle_no || 'LEA-4521',
      b.vehicle_type || 'Suzuki Ravi',
      b.assigned_route || 'Market Route',
      b.trip_date || todayKey(),
      Number(b.start_km) || 0,
      b.start_meter_photo || null,
      b.start_time || nowIso(),
      b.start_lat ? Number(b.start_lat) : null,
      b.start_lng ? Number(b.start_lng) : null,
      Number(b.total_orders) || 0,
      b.notes || null,
      nowIso()
    ]
  );

  const trip = ir.rows[0];

  // Optional: Link dispatched orders to this trip if order_ids passed
  if (Array.isArray(b.order_ids) && b.order_ids.length > 0) {
    await query(
      `UPDATE distribution_orders SET trip_id = $1 WHERE tenant_id = $2 AND id = ANY($3::int[])`,
      [trip.id, tid, b.order_ids.map(Number)]
    );
  }

  try {
    await logAudit(req.user.id, 'distribution.trip.start', 'distribution_van_trips', trip.id, { trip_no: tripNo, vehicle_no: b.vehicle_no, start_km: b.start_km }, tid);
  } catch {}

  res.status(201).json(flags01(trip));
});

// POST /api/distribution/trips/:id/end — complete van trip with return meter reading photo
router.post('/trips/:id/end', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const b = req.body || {};

  const existingRes = await query(`SELECT * FROM distribution_van_trips WHERE tenant_id = $1 AND id = $2`, [tid, id]);
  const existing = existingRes.rows[0];
  if (!existing) return res.status(404).json({ error: 'Trip not found' });

  const endKm = Number(b.end_km) || Number(existing.start_km) || 0;
  const startKm = Number(existing.start_km) || 0;
  const totalKm = Math.max(0, endKm - startKm);

  const ur = await query(
    `UPDATE distribution_van_trips SET
       end_km = $1,
       end_meter_photo = $2,
       end_time = $3,
       end_lat = $4,
       end_lng = $5,
       total_km = $6,
       total_cash_collected = $7,
       fuel_liters = $8,
       fuel_cost = $9,
       status = 'completed',
       notes = COALESCE($10, notes)
     WHERE tenant_id = $11 AND id = $12
     RETURNING *`,
    [
      endKm,
      b.end_meter_photo || null,
      b.end_time || nowIso(),
      b.end_lat ? Number(b.end_lat) : null,
      b.end_lng ? Number(b.end_lng) : null,
      totalKm,
      Number(b.total_cash_collected) || 0,
      b.fuel_liters ? Number(b.fuel_liters) : null,
      b.fuel_cost ? Number(b.fuel_cost) : null,
      b.notes || null,
      tid,
      id
    ]
  );

  try {
    await logAudit(req.user.id, 'distribution.trip.end', 'distribution_van_trips', id, { total_km: totalKm, end_km: endKm, cash_collected: b.total_cash_collected }, tid);
  } catch {}

  res.json(flags01(ur.rows[0]));
});

// GET /api/distribution/trips/:id — get trip details and linked delivery orders
router.get('/trips/:id', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);

  const tripRes = await query(`SELECT * FROM distribution_van_trips WHERE tenant_id = $1 AND id = $2`, [tid, id]);
  const trip = tripRes.rows[0];
  if (!trip) return res.status(404).json({ error: 'Trip not found' });

  const ordersRes = await query(
    `SELECT id, order_no, challan_no, shop_name, shopkeeper_name, phone, address, route_area, total, paid_amount, status, delivery_photo_url, delivered_at
     FROM distribution_orders
     WHERE tenant_id = $1 AND trip_id = $2
     ORDER BY id ASC`,
    [tid, id]
  );

  trip.orders = ordersRes.rows.map(flags01);
  res.json(flags01(trip));
});

// POST /api/distribution/trips/:id/reconcile — admin approves and locks the trip audit
router.post('/trips/:id/reconcile', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const ur = await query(
    `UPDATE distribution_van_trips SET status = 'reconciled' WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [tid, id]
  );
  if (!ur.rows[0]) return res.status(404).json({ error: 'Trip not found' });

  try {
    await logAudit(req.user.id, 'distribution.trip.reconcile', 'distribution_van_trips', id, {}, tid);
  } catch {}

  res.json({ ok: true, trip: flags01(ur.rows[0]) });
});

// GET /api/distribution/stats — KPIs for Distributor & Warehouse Dashboard
router.get('/stats', async (req, res) => {
  const tid = req.user.tenantId;
  const today = todayKey();

  const [
    todayTotalRes,
    pendingRes,
    dispatchedRes,
    deliveredRes,
    topBookerRes,
    routeStatsRes,
    tripsTodayRes,
    fieldVisitsRes
  ] = await Promise.all([
    query(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total_amount
       FROM distribution_orders
       WHERE tenant_id = $1 AND DATE(created_at) = $2`,
      [tid, today]
    ),
    query(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total_amount
       FROM distribution_orders
       WHERE tenant_id = $1 AND status IN ('booked', 'approved', 'packed')`,
      [tid]
    ),
    query(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total_amount
       FROM distribution_orders
       WHERE tenant_id = $1 AND status = 'dispatched'`,
      [tid]
    ),
    query(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total_amount
       FROM distribution_orders
       WHERE tenant_id = $1 AND status = 'delivered' AND DATE(created_at) = $2`,
      [tid, today]
    ),
    query(
      `SELECT booker_name, COUNT(*) AS orders_count, COALESCE(SUM(total), 0) AS total_sales
       FROM distribution_orders
       WHERE tenant_id = $1 AND DATE(created_at) = $2
       GROUP BY booker_name
       ORDER BY total_sales DESC
       LIMIT 1`,
      [tid, today]
    ),
    query(
      `SELECT COALESCE(route_area, 'Unassigned Route') AS route, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total_amount
       FROM distribution_orders
       WHERE tenant_id = $1 AND DATE(created_at) = $2
       GROUP BY route_area
       ORDER BY total_amount DESC
       LIMIT 8`,
      [tid, today]
    ),
    query(
      `SELECT COUNT(*) AS total_trips,
              COALESCE(SUM(total_km), 0) AS total_km,
              COALESCE(SUM(total_cash_collected), 0) AS total_cash
       FROM distribution_van_trips
       WHERE tenant_id = $1 AND trip_date = $2`,
      [tid, today]
    ),
    query(
      `SELECT COUNT(*) AS total_visits,
              COUNT(*) FILTER (WHERE shop_photo_url IS NOT NULL) AS photo_visits,
              COUNT(*) FILTER (WHERE visit_type = 'shop_closed') AS closed_shops
       FROM distribution_orders
       WHERE tenant_id = $1 AND DATE(created_at) = $2`,
      [tid, today]
    )
  ]);

  res.json({
    today_orders_count: Number(todayTotalRes.rows[0]?.count || 0),
    today_orders_amount: Number(todayTotalRes.rows[0]?.total_amount || 0),
    pending_packing_count: Number(pendingRes.rows[0]?.count || 0),
    pending_packing_amount: Number(pendingRes.rows[0]?.total_amount || 0),
    dispatched_count: Number(dispatchedRes.rows[0]?.count || 0),
    dispatched_amount: Number(dispatchedRes.rows[0]?.total_amount || 0),
    delivered_count: Number(deliveredRes.rows[0]?.count || 0),
    delivered_amount: Number(deliveredRes.rows[0]?.total_amount || 0),
    top_booker: topBookerRes.rows[0] ? flags01(topBookerRes.rows[0]) : null,
    routes: routeStatsRes.rows.map(flags01),
    today_trips_count: Number(tripsTodayRes.rows[0]?.total_trips || 0),
    today_km_travelled: Number(tripsTodayRes.rows[0]?.total_km || 0),
    today_van_cash_collected: Number(tripsTodayRes.rows[0]?.total_cash || 0),
    today_field_visits_count: Number(fieldVisitsRes.rows[0]?.total_visits || 0),
    today_photo_verified_visits: Number(fieldVisitsRes.rows[0]?.photo_visits || 0),
    today_closed_shops_visited: Number(fieldVisitsRes.rows[0]?.closed_shops || 0),
  });
});

// GET /api/distribution/bookers — list active order bookers & DSRs (from users & employees)
router.get('/bookers', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT u.id, u.username AS name, u.phone, u.role, 'Head Office' AS branch, u.assigned_route, 2.5 AS commission_rate, 500000 AS monthly_target,
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.booker_id = u.id OR o.booker_name = u.username) AND DATE(o.created_at) = CURRENT_DATE) AS today_orders_count,
       (SELECT COALESCE(SUM(o.total), 0) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.booker_id = u.id OR o.booker_name = u.username) AND DATE(o.created_at) = CURRENT_DATE) AS today_sales_volume
     FROM users u
     WHERE u.tenant_id = $1 AND u.role = 'order_booker' AND u.is_active = true
     UNION ALL
     SELECT e.id, e.name, e.phone, e.role, e.branch, e.assigned_route, COALESCE(e.commission_rate, 2.5), COALESCE(e.monthly_target, 500000),
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.booker_id = e.id OR o.booker_name = e.name) AND DATE(o.created_at) = CURRENT_DATE) AS today_orders_count,
       (SELECT COALESCE(SUM(o.total), 0) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.booker_id = e.id OR o.booker_name = e.name) AND DATE(o.created_at) = CURRENT_DATE) AS today_sales_volume
     FROM employees e
     WHERE e.tenant_id = $1 AND e.role = 'order_booker' AND e.is_active = true
     ORDER BY name`,
    [tid]
  );
  res.json(r.rows.map(flags01));
});

// GET /api/distribution/distributors — list delivery drivers, vans & distributor accounts
router.get('/distributors', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT u.id, u.username AS name, u.phone, u.role, u.assigned_route, u.vehicle_no, u.vehicle_type,
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.distributor_id = u.id OR o.driver_name = u.username) AND o.status = 'dispatched') AS active_deliveries
     FROM users u
     WHERE u.tenant_id = $1 AND u.role IN ('distributor', 'manager', 'admin') AND u.is_active = true
     UNION ALL
     SELECT e.id, e.name, e.phone, e.role, e.assigned_route, e.vehicle_no, e.vehicle_type,
       (SELECT COUNT(*) FROM distribution_orders o WHERE o.tenant_id = $1 AND (o.distributor_id = e.id OR o.driver_name = e.name) AND o.status = 'dispatched') AS active_deliveries
     FROM employees e
     WHERE e.tenant_id = $1 AND e.role IN ('distributor', 'driver') AND e.is_active = true
     ORDER BY name`,
    [tid]
  );
  let list = r.rows.map(flags01);
  if (list.length === 0) {
    list = [
      { id: 101, name: 'Muhammad Asif (Driver)', phone: '0301-7766554', vehicle_type: 'Suzuki Ravi (Van #1)', vehicle_no: 'LEA-4521', assigned_route: 'Main Bazaar Route' },
      { id: 102, name: 'Tariq Mehmood (Distributor)', phone: '0303-4455667', vehicle_type: 'Suzuki Bolan (Van #2)', vehicle_no: 'KHI-8910', assigned_route: 'Saddar Market Route' },
      { id: 103, name: 'Shahid Khan (Loader Driver)', phone: '0304-9988112', vehicle_type: 'Shahzore Truck (Route 3)', vehicle_no: 'RWP-3344', assigned_route: 'G.T Road Market Route' },
    ];
  }
  res.json(list);
});

// GET /api/distribution/routes — list distinct routes/areas
router.get('/routes', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT DISTINCT route_area FROM (
       SELECT route_area FROM distribution_orders WHERE tenant_id = $1 AND route_area IS NOT NULL AND route_area != ''
       UNION
       SELECT route_area FROM customers WHERE tenant_id = $1 AND route_area IS NOT NULL AND route_area != ''
       UNION
       SELECT assigned_route AS route_area FROM employees WHERE tenant_id = $1 AND assigned_route IS NOT NULL AND assigned_route != ''
     ) t ORDER BY route_area`,
    [tid]
  );
  const list = r.rows.map(row => row.route_area).filter(Boolean);
  if (list.length === 0) {
    return res.json([
      'Main Bazaar Route',
      'Civil Lines Route',
      'Saddar Market Route',
      'Model Town Route',
      'G.T Road Market Route',
      'Circular Road Route'
    ]);
  }
  res.json(list);
});

// POST /api/distribution/shops — fast create a retail shop from field app
router.post('/shops', async (req, res) => {
  const tid = req.user.tenantId;
  const { shop_name, shopkeeper_name, phone, address, route_area, credit_limit } = req.body || {};

  if (!shop_name || !String(shop_name).trim()) {
    return res.status(400).json({ error: 'Shop name is required' });
  }

  const ir = await query(
    `INSERT INTO customers (
       tenant_id, name, shop_name, shopkeeper_name, phone, address, route_area,
       credit_limit, balance, is_active, created_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, true, $9) RETURNING id`,
    [
      tid,
      String(shop_name).trim(),
      String(shop_name).trim(),
      shopkeeper_name || null,
      phone || null,
      address || 'Market Route',
      route_area || null,
      Number(credit_limit) || 50000,
      nowIso()
    ]
  );

  res.status(201).json({ id: ir.rows[0].id, shop_name: String(shop_name).trim() });
});

export default router;
