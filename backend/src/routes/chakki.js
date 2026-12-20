import { newRouter } from '../http.js';
import { query, getClient } from '../db.js';
import { requireAuth, requireTenant, requireRole } from '../auth.js';
import { businessTodayFor } from '../businessDate.js';

function kg(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function stockOf(client, tid, productId) {
  const r = await client.query('SELECT stock_qty FROM products WHERE tenant_id = $1 AND id = $2', [tid, productId]);
  return Number(r.rows[0]?.stock_qty) || 0;
}

export const chakkiRouter = newRouter();
chakkiRouter.use(requireAuth, requireTenant);

// Helper: Find or create standard Chakki products (Raw Wheat, Loose Flour, Chokar)
async function ensureChakkiProducts(client, tid) {
  const check = await client.query("SELECT id, name FROM products WHERE tenant_id = $1 AND name IN ('Raw Wheat (گندم)', 'Whole Wheat Flour (خالص آٹا)', 'Wheat Bran / Chokar (چوکر)')", [tid]);
  const existing = new Map(check.rows.map((r) => [r.name, r.id]));

  let wheatId = existing.get('Raw Wheat (گندم)');
  if (!wheatId) {
    const r = await client.query(
      "INSERT INTO products (tenant_id, name, name_ur, category, unit, purchase_rate, sale_rate, stock_qty) VALUES ($1, 'Raw Wheat (گندم)', 'گندم خام', 'Grain', 'kg', 85, 95, 0) RETURNING id",
      [tid]
    );
    wheatId = r.rows[0].id;
  }

  let flourId = existing.get('Whole Wheat Flour (خالص آٹا)');
  if (!flourId) {
    const r = await client.query(
      "INSERT INTO products (tenant_id, name, name_ur, category, unit, purchase_rate, sale_rate, stock_qty) VALUES ($1, 'Whole Wheat Flour (خالص آٹا)', 'آٹا کھلا', 'Flour', 'kg', 95, 120, 0) RETURNING id",
      [tid]
    );
    flourId = r.rows[0].id;
  }

  let chokarId = existing.get('Wheat Bran / Chokar (چوکر)');
  if (!chokarId) {
    const r = await client.query(
      "INSERT INTO products (tenant_id, name, name_ur, category, unit, purchase_rate, sale_rate, stock_qty) VALUES ($1, 'Wheat Bran / Chokar (چوکر)', 'چوکر / بھوسہ', 'Byproduct', 'kg', 40, 50, 0) RETURNING id",
      [tid]
    );
    chokarId = r.rows[0].id;
  }

  return { wheatId, flourId, chokarId };
}

// 1. Live Stats & Dashboard
chakkiRouter.get('/stats', async (req, res) => {
  const tid = req.user.tenantId;
  const client = await getClient();
  try {
    const { wheatId, flourId, chokarId } = await ensureChakkiProducts(client, tid);
    const stockRes = await client.query(
      "SELECT id, name, stock_qty FROM products WHERE tenant_id = $1 AND id IN ($2, $3, $4)",
      [tid, wheatId, flourId, chokarId]
    );
    const stockMap = new Map(stockRes.rows.map((r) => [r.id, Number(r.stock_qty) || 0]));

    // Count bagged flour products
    const bagRes = await client.query(
      "SELECT SUM(stock_qty) as total_bags FROM products WHERE tenant_id = $1 AND (name ILIKE '%bag%' OR category ILIKE '%bag%')",
      [tid]
    );

    // Today's Peesai stats (business day)
    const today = await businessTodayFor(client, tid);
    const peesaiRes = await client.query(
      "SELECT COUNT(*) as count, COALESCE(SUM(total_charges), 0) as income, COALESCE(SUM(wheat_received_kg), 0) as total_wheat FROM chakki_peesai_orders WHERE tenant_id = $1 AND created_at >= $2",
      [tid, `${today} 00:00:00`]
    );

    res.json({
      raw_wheat_kg: stockMap.get(wheatId) || 0,
      loose_flour_kg: stockMap.get(flourId) || 0,
      chokar_kg: stockMap.get(chokarId) || 0,
      total_bags: Number(bagRes.rows[0]?.total_bags) || 0,
      today_peesai: {
        count: Number(peesaiRes.rows[0]?.count) || 0,
        income: Number(peesaiRes.rows[0]?.income) || 0,
        wheat_kg: Number(peesaiRes.rows[0]?.total_wheat) || 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// 2. Production / Milling Runs
chakkiRouter.get('/milling', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    'SELECT * FROM chakki_milling_runs WHERE tenant_id = $1 ORDER BY id DESC LIMIT 50',
    [tid]
  );
  res.json({ runs: r.rows });
});

chakkiRouter.post('/milling', requireRole('admin', 'manager'), async (req, res) => {
  const tid = req.user.tenantId;
  const { run_date, wheat_input_kg, flour_output_kg, chokar_output_kg, notes } = req.body || {};

  const input = kg(wheat_input_kg);
  const flour = kg(flour_output_kg);
  const chokar = kg(chokar_output_kg ?? 0);

  if (input === null || flour === null || chokar === null || input <= 0 || flour <= 0) {
    return res.status(400).json({ error: 'Valid wheat input and flour output quantities are required' });
  }
  if (flour + chokar > input) {
    return res.status(400).json({ error: 'Flour + chokar output cannot exceed wheat input (mass balance)' });
  }

  const loss = Math.max(0, input - (flour + chokar));
  const recovery = input > 0 ? (((flour + chokar) / input) * 100).toFixed(2) : 0;

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { wheatId, flourId, chokarId } = await ensureChakkiProducts(client, tid);

    if ((await stockOf(client, tid, wheatId)) < input) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Insufficient raw wheat stock for this milling run' });
    }
    // Deduct wheat, add flour and chokar
    await client.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND tenant_id = $3', [input, wheatId, tid]);
    await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE id = $2 AND tenant_id = $3', [flour, flourId, tid]);
    if (chokar > 0) {
      await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE id = $2 AND tenant_id = $3', [chokar, chokarId, tid]);
    }

    const run = await client.query(
      `INSERT INTO chakki_milling_runs (tenant_id, run_date, wheat_input_kg, flour_output_kg, chokar_output_kg, loss_kg, recovery_pct, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [tid, run_date || new Date().toISOString().slice(0, 10), input, flour, chokar, loss, recovery, notes || null]
    );

    await client.query('COMMIT');
    res.json({ success: true, run: run.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// 3. Bagging Operations (Converting Loose Flour into Bags)
chakkiRouter.get('/bagging', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT b.*, p.name as target_product_name
     FROM chakki_bagging_runs b
     LEFT JOIN products p ON p.id = b.target_product_id AND p.tenant_id = $1
     WHERE b.tenant_id = $1 ORDER BY b.id DESC LIMIT 50`,
    [tid]
  );
  res.json({ runs: r.rows });
});

chakkiRouter.post('/bagging', requireRole('admin', 'manager'), async (req, res) => {
  const tid = req.user.tenantId;
  const { bagging_date, bag_size_kg, bags_produced, target_product_name, sale_price } = req.body || {};

  const bagSize = kg(bag_size_kg);
  const bags = Number(bags_produced);
  if (bagSize === null || bagSize <= 0 || !Number.isInteger(bags) || bags <= 0) {
    return res.status(400).json({ error: 'Valid bag size and whole bags produced count are required' });
  }

  const flourRequired = bagSize * bags;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { flourId } = await ensureChakkiProducts(client, tid);

    if ((await stockOf(client, tid, flourId)) < flourRequired) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Insufficient loose flour stock for this bagging run' });
    }
    // Deduct loose flour
    await client.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND tenant_id = $3', [flourRequired, flourId, tid]);

    // Find or create target bag product
    const bagName = target_product_name || `Atta Bag (${bagSize} kg)`;
    let targetProdId;
    const existing = await client.query('SELECT id FROM products WHERE tenant_id = $1 AND name = $2', [tid, bagName]);
    if (existing.rows.length > 0) {
      targetProdId = existing.rows[0].id;
      await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE id = $2 AND tenant_id = $3', [bags, targetProdId, tid]);
    } else {
      const p = await client.query(
        "INSERT INTO products (tenant_id, name, name_ur, category, unit, purchase_rate, sale_rate, stock_qty) VALUES ($1, $2, $3, 'Flour Bags', 'bag', $4, $5, $6) RETURNING id",
        [tid, bagName, `آٹا تھیلا ${bagSize} کلو`, bagSize * 95, Number(sale_price) || (bagSize * 115), bags]
      );
      targetProdId = p.rows[0].id;
    }

    const run = await client.query(
      `INSERT INTO chakki_bagging_runs (tenant_id, bagging_date, source_flour_kg, bag_size_kg, bags_produced, target_product_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [tid, bagging_date || new Date().toISOString().slice(0, 10), flourRequired, bagSize, bags, targetProdId]
    );

    await client.query('COMMIT');
    res.json({ success: true, run: run.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// 4. Customer Peesai Orders (Gandum Peesai Service)
chakkiRouter.get('/peesai', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    'SELECT * FROM chakki_peesai_orders WHERE tenant_id = $1 ORDER BY id DESC LIMIT 100',
    [tid]
  );
  res.json({ orders: r.rows });
});

chakkiRouter.post('/peesai', async (req, res) => {
  const tid = req.user.tenantId;
  const {
    customer_name,
    customer_phone,
    wheat_received_kg,
    peesai_rate_per_kg,
    payment_type,
    wheat_katai_kg,
  } = req.body || {};

  const wheat = kg(wheat_received_kg);
  const rate = kg(peesai_rate_per_kg);
  if (wheat === null || rate === null || wheat <= 0 || rate <= 0) {
    return res.status(400).json({ error: 'Valid wheat received and peesai rate are required' });
  }
  const payType = payment_type || 'Cash';
  if (!['Cash', 'Wheat_Katai'].includes(payType)) {
    return res.status(400).json({ error: "payment_type must be 'Cash' or 'Wheat_Katai'" });
  }
  let katai = 0;
  if (payType === 'Wheat_Katai') {
    katai = wheat_katai_kg === undefined || wheat_katai_kg === null || wheat_katai_kg === '' ? wheat * 0.05 : kg(wheat_katai_kg);
    if (katai === null || katai < 0 || katai > wheat) {
      return res.status(400).json({ error: 'wheat_katai_kg cannot exceed wheat received' });
    }
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const orderNo = `PEESAI-${Date.now().toString().slice(-6)}`;
    const totalCharges = Math.round(wheat * rate * 100) / 100;
    const flourDelivered = Math.max(0, wheat - katai);

    // If payment by Wheat Katai, add katai wheat to mill's raw wheat stock!
    if (katai > 0) {
      const { wheatId } = await ensureChakkiProducts(client, tid);
      await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE id = $2 AND tenant_id = $3', [katai, wheatId, tid]);
    }

    const order = await client.query(
      `INSERT INTO chakki_peesai_orders (tenant_id, order_no, customer_name, customer_phone, wheat_received_kg, peesai_rate_per_kg, total_charges, payment_type, wheat_katai_kg, flour_delivered_kg, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Delivered') RETURNING *`,
      [tid, orderNo, customer_name || 'Walk-in Customer', customer_phone || null, wheat, rate, totalCharges, payType, katai, flourDelivered]
    );

    await client.query('COMMIT');
    res.json({ success: true, order: order.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

export default chakkiRouter;
