// Product catalog: list (with embedded variants) + CRUD.
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { priceChanges } from '../advancedAnalytics.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

async function productWithVariants(row) {
  const vr = await query(
    'SELECT id, product_id, variant_name, price, wholesale_price, stock_qty, barcode FROM product_variants WHERE tenant_id = $1 AND product_id = $2',
    [row.tenant_id, row.id]
  );
  return { ...flags01(row), variants: vr.rows.map(flags01) };
}

// Variant products keep products.stock_qty = SUM(variant stock). Any
// variant write (or a manual stock_qty edit on a variant product) ends
// with this re-sync so the two can never drift apart.
async function syncVariantStock(run, tid, productId) {
  await run(
    `UPDATE products SET stock_qty = (
       SELECT COALESCE(SUM(stock_qty), 0) FROM product_variants
       WHERE tenant_id = $1 AND product_id = $2
     ) WHERE tenant_id = $1 AND id = $2`,
    [tid, productId]
  );
}

function variantStockSum(variants) {
  return (Array.isArray(variants) ? variants : [])
    .filter((v) => v && v.variant_name)
    .reduce((s, v) => s + (Number(v.stock_qty) || 0), 0);
}

function isUniqueViolation(err) {
  return err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''));
}

// image_url must be a relative /uploads/... path or an absolute http(s) URL;
// anything else is rejected so arbitrary values can't be stored.
function imageUrlOrNull(v) {
  if (v === undefined || v === null) return v === undefined ? null : v;
  const s = String(v).trim();
  if (s === '') return null;
  if (s.startsWith('/uploads/') || /^https?:\/\//i.test(s)) return s;
  return null;
}

// GET /api/products?q=&category=&active=1
router.get('/', async (req, res) => {
  const { q, category } = req.query;
  let { active } = req.query;
  active = active === undefined || active === '' ? true : Number(active) !== 0;

  const conds = ['tenant_id = $1', 'is_active = $2'];
  const params = [req.user.tenantId, active];
  if (category) {
    conds.push(`category = $${params.length + 1}`);
    params.push(category);
  }
  if (q) {
    conds.push(`(name ILIKE $${params.length + 1} OR name_ur ILIKE $${params.length + 1} OR sku ILIKE $${params.length + 1} OR barcode ILIKE $${params.length + 1} OR generic_name ILIKE $${params.length + 1})`);
    params.push(`%${q}%`);
  }
  const r = await query(`SELECT * FROM products WHERE ${conds.join(' AND ')} ORDER BY name`, params);
  res.json(await Promise.all(r.rows.map(productWithVariants)));
});

function nonNeg(v, fallback = 0) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null; // null = invalid
}

function validExpiry(v) {
  if (v === undefined || v === null || v === '') return true;
  return /^\d{4}-\d{2}(-\d{2})?$/.test(String(v));
}

// POST /api/products
router.post('/', async (req, res) => {
  const b = req.body || {};
  const tid = req.user.tenantId;
  const saleRate = nonNeg(b.sale_rate, null);
  const purchaseRate = nonNeg(b.purchase_rate);
  const stockQty = nonNeg(b.stock_qty);
  const minStock = nonNeg(b.min_stock);
  const mrp = b.mrp === undefined || b.mrp === null || b.mrp === '' ? null : nonNeg(b.mrp, null);
  if (!b.name || !String(b.name).trim() || saleRate === null || purchaseRate === null || stockQty === null || minStock === null || mrp === null && b.mrp) {
    return res.status(400).json({ error: 'name and valid non-negative rates/stock are required' });
  }
  if (!validExpiry(b.expiry_date)) {
    return res.status(400).json({ error: 'expiry_date must be YYYY-MM or YYYY-MM-DD' });
  }
  const variants = Array.isArray(b.variants) ? b.variants.filter((v) => v && v.variant_name) : [];
  for (const v of variants) {
    if (nonNeg(v.stock_qty) === null || (v.price !== undefined && v.price !== null && nonNeg(v.price, null) === null)) {
      return res.status(400).json({ error: 'variant price/stock must be non-negative numbers' });
    }
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const ir = await client.query(
      `INSERT INTO products (tenant_id, name, name_ur, sku, barcode, category, unit, purchase_rate, sale_rate, mrp, stock_qty, min_stock, image_url, generic_name, batch_no, expiry_date, rack_location, pack, attributes, wholesale_rate, distributor_rate, wholesale_min_qty, track_serial, warranty_months, is_service, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, true, $26) RETURNING id`,
      [
        tid, String(b.name).trim(), b.name_ur ?? null, b.sku ?? null, b.barcode ?? null,
        b.category ?? null, b.unit || 'pcs', purchaseRate,
        saleRate, mrp,
        // Variant products: product stock is the sum of variant stocks.
        variants.length ? variantStockSum(variants) : stockQty,
        minStock, imageUrlOrNull(b.image_url),
        b.generic_name ?? null, b.batch_no ?? null, b.expiry_date ?? null, b.rack_location ?? null,
        b.pack || 'all', b.attributes ? JSON.stringify(b.attributes) : null,
        b.wholesale_rate ?? null, b.distributor_rate ?? null, Number(b.wholesale_min_qty) || 0,
        b.track_serial === true || b.track_serial === 1, Math.max(0, Number(b.warranty_months) || 0), b.is_service === true || b.is_service === 1,
        nowIso(),
      ]
    );
    const productId = ir.rows[0].id;

    // Optional: create variants inline — [{variant_name, price?, wholesale_price?, stock_qty?}]
    for (const v of variants) {
      await client.query(
        'INSERT INTO product_variants (tenant_id, product_id, variant_name, price, wholesale_price, stock_qty) VALUES ($1, $2, $3, $4, $5, $6)',
        [tid, productId, String(v.variant_name), v.price ?? null, v.wholesale_price ?? null, Number(v.stock_qty) || 0]
      );
    }
    // Price history: record initial prices (old_value NULL), inside the
    // same transaction so a rolled-back create leaves no orphan history.
    for (const ch of priceChanges(null, { sale_rate: saleRate, purchase_rate: purchaseRate, mrp })) {
      await client.query(
        'INSERT INTO price_history (tenant_id, product_id, field, old_value, new_value, changed_by, changed_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [tid, productId, ch.field, ch.old_value, ch.new_value, req.user.id || null, req.user.username || null]
      );
    }
    await client.query('COMMIT');
    const pr = await query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [tid, productId]);
    res.status(201).json(await productWithVariants(pr.rows[0]));
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (isUniqueViolation(err)) {
      return res.status(400).json({ error: 'SKU or barcode already exists' });
    }
    throw err;
  } finally {
    client.release();
  }
});

// GET /api/products/:id — single product with variants
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const r = await query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [req.user.tenantId, id]);
  const product = r.rows[0];
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(await productWithVariants(product));
});

// PUT /api/products/:id
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const er = await query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!er.rows[0]) return res.status(404).json({ error: 'Product not found' });

  const b = req.body || {};
  for (const f of ['purchase_rate', 'sale_rate', 'stock_qty', 'min_stock', 'wholesale_rate', 'distributor_rate', 'wholesale_min_qty']) {
    if (b[f] !== undefined && b[f] !== null && b[f] !== '' && nonNeg(b[f], null) === null) {
      return res.status(400).json({ error: `${f} must be a non-negative number` });
    }
  }
  if (b.mrp !== undefined && b.mrp !== null && b.mrp !== '' && nonNeg(b.mrp, null) === null) {
    return res.status(400).json({ error: 'mrp must be a non-negative number' });
  }
  if (b.expiry_date !== undefined && !validExpiry(b.expiry_date)) {
    return res.status(400).json({ error: 'expiry_date must be YYYY-MM or YYYY-MM-DD' });
  }
  if (Array.isArray(b.variants)) {
    for (const v of b.variants) {
      if (v && v.variant_name && (nonNeg(v.stock_qty) === null || (v.price !== undefined && v.price !== null && nonNeg(v.price, null) === null) || (v.wholesale_price !== undefined && v.wholesale_price !== null && nonNeg(v.wholesale_price, null) === null))) {
        return res.status(400).json({ error: 'variant price/stock must be non-negative numbers' });
      }
    }
  }
  const fields = ['name', 'name_ur', 'sku', 'barcode', 'category', 'unit', 'purchase_rate', 'sale_rate', 'mrp', 'stock_qty', 'min_stock', 'image_url', 'generic_name', 'batch_no', 'expiry_date', 'rack_location', 'pack', 'attributes', 'wholesale_rate', 'distributor_rate', 'wholesale_min_qty', 'track_serial', 'warranty_months', 'is_service', 'is_active'];
  const sets = [];
  const params = [];
  for (const f of fields) {
    if (b[f] !== undefined) {
      if (f === 'name' && !String(b[f]).trim()) {
        return res.status(400).json({ error: 'name cannot be empty' });
      }
      sets.push(`${f} = $${params.length + 1}`);
      if (f === 'is_active' || f === 'track_serial' || f === 'is_service') params.push(b[f] === true || b[f] === 1);
      else if (f === 'warranty_months') params.push(Math.max(0, Number(b[f]) || 0));
      else if (f === 'image_url') params.push(imageUrlOrNull(b[f]));
      else if (f === 'attributes') params.push(typeof b[f] === 'object' && b[f] !== null ? JSON.stringify(b[f]) : b[f]);
      else params.push(b[f]);
    }
  }
  try {
    if (sets.length) {
      params.push(tid, id);
      await query(`UPDATE products SET ${sets.join(', ')} WHERE tenant_id = $${params.length - 1} AND id = $${params.length}`, params);
    }
    // A manual stock_qty edit on a variant product cannot override the
    // variant sum — re-sync so product stock stays = SUM(variant stock).
    if (b.stock_qty !== undefined && !Array.isArray(b.variants)) {
      const vcr = await query('SELECT COUNT(*) AS c FROM product_variants WHERE tenant_id = $1 AND product_id = $2', [tid, id]);
      if ((Number(vcr.rows[0]?.c) || 0) > 0) await syncVariantStock(query, tid, id);
    }
    // Price history: audit every sale/purchase/MRP change.
    for (const ch of priceChanges(er.rows[0], b)) {
      await query(
        'INSERT INTO price_history (tenant_id, product_id, field, old_value, new_value, changed_by, changed_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [tid, id, ch.field, ch.old_value, ch.new_value, req.user.id || null, req.user.username || null]
      );
    }
    // Replace variants when an array is supplied
    if (Array.isArray(b.variants)) {
      const client = await getClient();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM product_variants WHERE tenant_id = $1 AND product_id = $2', [tid, id]);
        for (const v of b.variants) {
          if (v && v.variant_name) {
            await client.query(
              'INSERT INTO product_variants (tenant_id, product_id, variant_name, price, wholesale_price, stock_qty) VALUES ($1, $2, $3, $4, $5, $6)',
              [tid, id, String(v.variant_name), v.price ?? null, v.wholesale_price ?? null, Number(v.stock_qty) || 0]
            );
          }
        }
        // Product stock follows the replaced variant set.
        await syncVariantStock(client.query.bind(client), tid, id);
        await client.query('COMMIT');
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
        throw e;
      } finally {
        client.release();
      }
    }
    const pr = await query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [tid, id]);
    res.json(await productWithVariants(pr.rows[0]));
  } catch (err) {
    if (isUniqueViolation(err)) {
      return res.status(400).json({ error: 'SKU or barcode already exists' });
    }
    throw err;
  }
});

// DELETE /api/products/:id — soft delete (is_active = false)
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const er = await query('SELECT id FROM products WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!er.rows[0]) return res.status(404).json({ error: 'Product not found' });
  await query('UPDATE products SET is_active = false WHERE tenant_id = $1 AND id = $2', [tid, id]);
  res.json({ ok: true, id });
});

// GET /api/products/:id/price-history
router.get('/:id/price-history', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const pr = await query('SELECT id, name FROM products WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!pr.rows.length) return res.status(404).json({ error: 'Product not found' });
  const r = await query(
    `SELECT id, field, old_value, new_value, changed_by_name, created_at
     FROM price_history WHERE tenant_id = $1 AND product_id = $2 ORDER BY id DESC LIMIT 100`,
    [tid, id]
  );
  res.json({ product_id: id, product_name: pr.rows[0].name, data: r.rows });
});

// GET /api/products/price-changes?from&to — tenant-wide price audit
router.get('/price-changes/all', async (req, res) => {
  const tid = req.user.tenantId;
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';
  const r = await query(
    `SELECT ph.id, ph.product_id, p.name AS product_name, ph.field, ph.old_value, ph.new_value,
            ph.changed_by_name, ph.created_at
     FROM price_history ph JOIN products p ON p.id = ph.product_id AND p.tenant_id = $1
     WHERE ph.tenant_id = $1 AND ph.created_at::date BETWEEN $2 AND $3
     ORDER BY ph.id DESC LIMIT 500`,
    [tid, from, to]
  );
  res.json({ from, to, data: r.rows });
});

export default router;
