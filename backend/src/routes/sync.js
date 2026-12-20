// Offline-first sync endpoints (PWA).
//
// POST /api/sync/push — upload offline-captured sales. Each sale carries a
// client-generated `client_uuid` which is the idempotency key: retries of the
// same sale return the already-created sale with {duplicate:true} instead of
// double-charging stock / ledgers.
//
// GET /api/sync/pull — full tenant snapshots (server-wins) that the PWA
// caches in Dexie: products (+variants), categories, customers, promo codes,
// settings, the last 2000 sales (with items) for offline history/reprint,
// and `deleted` tombstone id lists for soft-deleted products/customers.
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { prepareSale, insertSaleTx } from '../saleService.js';
import { hasPermission } from '../permissions.js';
import { settingsRowsToMaskedObject } from '../secrets.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// Adds the idempotency column + uniqueness for offline sales.
// Safe to re-run: column uses IF NOT EXISTS, constraint is guarded by a
// pg_constraint lookup inside a DO block.
export async function initSyncSchema() {
  await query('ALTER TABLE sales ADD COLUMN IF NOT EXISTS client_uuid TEXT');
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_sales_tenant_client_uuid'
          AND conrelid = 'sales'::regclass
      ) THEN
        ALTER TABLE sales
          ADD CONSTRAINT uq_sales_tenant_client_uuid UNIQUE (tenant_id, client_uuid);
      END IF;
    END
    $$;
  `);
}

function isUniqueViolation(err) {
  return err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''));
}

// Mirrors POST /api/sales: a manual discount (sale-level or per-line)
// needs the 'discount' permission. A promo code alone does not —
// prepareSale re-validates the promo server-side, so an offline promo
// sale must not fail push for a cashier who could sell it online.
export function saleNeedsDiscountPermission(sale) {
  const items = Array.isArray(sale?.items) ? sale.items : [];
  return Number(sale?.discount) > 0 || items.some((it) => Number(it?.line_discount) > 0);
}

// Line amount for the pull snapshot: the stored sale_items.total is
// authoritative (it already reflects unit_multiplier and line_discount).
export function saleItemAmount(it) {
  const total = Number(it?.total);
  if (Number.isFinite(total) && it?.total !== null && it?.total !== undefined) return total;
  const gross = Number(it?.qty || 0) * Number(it?.rate || 0) * (Number(it?.unit_multiplier) || 1);
  return gross - (Number(it?.line_discount) || 0);
}

// Push one offline sale. Runs the sale through the SAME prepareSale /
// insertSaleTx pipeline as POST /api/sales (stock decrement, FEFO batches,
// promo re-validation, loyalty, audit) but inside a transaction owned here so
// the client_uuid is written atomically with the sale. An advisory
// transaction lock on (tenant_id, client_uuid) serializes concurrent retries
// of the same sale across connections.
async function pushOneSale({ tenantId, branchId, cashierId, role, sale }) {
  const clientUuid = sale && sale.client_uuid != null ? String(sale.client_uuid).trim() : '';
  if (!clientUuid) {
    const e = new Error('client_uuid is required');
    e.status = 400;
    throw e;
  }
  const items = Array.isArray(sale.items) ? sale.items : [];
  const discount = Number(sale.discount) || 0;
  if (discount < 0 || items.some((it) => Number(it.line_discount) < 0)) {
    const e = new Error('discount must be >= 0');
    e.status = 400;
    throw e;
  }

  // Discount permission guard mirrors POST /api/sales exactly.
  if (saleNeedsDiscountPermission(sale) && !(await hasPermission(role, 'discount', tenantId))) {
    const e = new Error('Insufficient permissions');
    e.status = 403;
    throw e;
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sync-push:${tenantId}:${clientUuid}`]);

    const dup = await client.query(
      'SELECT id, invoice_no, total FROM sales WHERE tenant_id = $1 AND client_uuid = $2',
      [tenantId, clientUuid]
    );
    if (dup.rows[0]) {
      await client.query('ROLLBACK');
      return {
        client_uuid: clientUuid,
        sale_id: dup.rows[0].id,
        invoice_no: dup.rows[0].invoice_no,
        total: dup.rows[0].total,
        duplicate: true,
      };
    }

    const prep = await prepareSale(client, tenantId, {
      tenantId,
      branchId,
      actor_role: role,
      items: items.map((it) => ({
        product_id: it.product_id,
        variant_id: it.variant_id,
        qty: it.qty,
        rate: it.rate,
        line_discount: it.line_discount,
        unit_multiplier: it.unit_multiplier,
        serial_no: it.serial_no,
      })),
      discount,
      price_tier: sale.price_tier,
      promo_code: sale.promo_code,
      tax: sale.tax,
      payment_method: sale.payment_method || 'cash',
      tendered: sale.tendered,
      paid_amount: sale.paid_amount,
      due_date: sale.due_date,
      split: sale.split,
      customer_name: sale.customer_name,
      customer_id: sale.customer_id,
      cashier_id: cashierId,
    });
    const inserted = await insertSaleTx(client, prep, {});
    await client.query('UPDATE sales SET client_uuid = $1 WHERE id = $2 AND tenant_id = $3', [
      clientUuid,
      inserted.id,
      tenantId,
    ]);
    await client.query('COMMIT');
    return {
      client_uuid: clientUuid,
      sale_id: inserted.id,
      invoice_no: inserted.invoice_no,
      total: inserted.total,
      duplicate: false,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    if (isUniqueViolation(err)) {
      // Lost a race to a concurrent push of the same client_uuid.
      const dup = await query('SELECT id, invoice_no, total FROM sales WHERE tenant_id = $1 AND client_uuid = $2', [
        tenantId,
        clientUuid,
      ]);
      if (dup.rows[0]) {
        return {
          client_uuid: clientUuid,
          sale_id: dup.rows[0].id,
          invoice_no: dup.rows[0].invoice_no,
          total: dup.rows[0].total,
          duplicate: true,
        };
      }
    }
    throw err;
  } finally {
    client.release();
  }
}

// POST /api/sync/push { sales: [...] }
// Error isolation: one bad sale produces a 400/403/500 entry for that sale;
// every other sale still processes. Always 200 with {results}.
router.post('/push', async (req, res) => {
  const sales = Array.isArray(req.body && req.body.sales) ? req.body.sales : [];
  if (sales.length > 100) return res.status(400).json({ error: 'Too many sales (max 100 per push)' });

  const tenantId = req.user.tenantId;
  const results = [];
  for (const s of sales) {
    try {
      results.push(
        await pushOneSale({
          tenantId,
          branchId: req.user.branchId,
          cashierId: req.user.id,
          role: req.user.role,
          sale: s || {},
        })
      );
    } catch (err) {
      results.push({
        client_uuid: (s && s.client_uuid) || null,
        error: err.message || 'Push failed',
        status: err.status || 500,
      });
    }
  }
  res.json({ results });
});

// GET /api/sync/pull — full tenant snapshots (server-wins).
router.get('/pull', async (req, res) => {
  const tid = req.user.tenantId;

  const pr = await query(
    `SELECT id, name, name_ur, sku, barcode, category, category AS category_id, unit,
            purchase_rate AS cost, sale_rate AS price,
            purchase_rate, sale_rate, mrp,
            stock_qty AS stock, stock_qty, min_stock,
            image_url, pack, attributes, is_active, created_at
     FROM products
     WHERE tenant_id = $1 AND is_active = true
     ORDER BY name`,
    [tid]
  );
  const vr = await query(
    'SELECT id, product_id, variant_name, price, wholesale_price, stock_qty FROM product_variants WHERE tenant_id = $1',
    [tid]
  );
  const byProduct = new Map();
  for (const v of vr.rows) {
    if (!byProduct.has(v.product_id)) byProduct.set(v.product_id, []);
    byProduct.get(v.product_id).push(flags01(v));
  }
  const products = pr.rows.map((r) => ({ ...flags01(r), variants: byProduct.get(r.id) || [] }));

  let categories = [];
  try {
    const catRes = await query(
      'SELECT id, name, name_ur, icon, pack, sort_order FROM categories WHERE tenant_id = $1 AND is_active = true ORDER BY sort_order ASC, name ASC',
      [tid]
    );
    if (catRes.rows.length) {
      categories = catRes.rows.map(flags01);
    } else {
      categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort().map((name) => ({ name, pack: 'all', icon: '📦' }));
    }
  } catch {
    categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort().map((name) => ({ name, pack: 'all', icon: '📦' }));
  }

  const cr = await query(
    `SELECT id, name, phone, address, credit_limit, balance, loyalty_points, is_active
     FROM customers WHERE tenant_id = $1 AND is_active = true ORDER BY name`,
    [tid]
  );

  const pcr = await query(
    `SELECT id, code, type, value, min_bill, max_discount, valid_from, valid_to,
            usage_limit, used_count, is_active
     FROM promo_codes WHERE tenant_id = $1`,
    [tid]
  );

  const sr = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
  // Secrets (WhatsApp token, license key, gateway URLs, PINs) are masked
  // exactly like GET /api/settings — sync pull must never ship them raw
  // to every authenticated device.
  const settings = settingsRowsToMaskedObject(sr.rows);

  // Last 2000 sales with items — offline sales history + receipt reprint.
  const sar = await query(
    `SELECT s.id, s.invoice_no, s.cashier_id, s.customer_name, s.customer_id,
            s.subtotal, s.discount, s.promo_discount, s.tax, s.total,
            s.payment_method, s.tendered, s.change, s.voided, s.created_at,
            u.username AS cashier_name, pc.code AS promo_code
     FROM sales s
     LEFT JOIN users u ON u.id = s.cashier_id AND u.tenant_id = $1
     LEFT JOIN promo_codes pc ON pc.id = s.promo_code_id AND pc.tenant_id = $1
     WHERE s.tenant_id = $1
     ORDER BY s.id DESC
     LIMIT 2000`,
    [tid]
  );
  const ids = sar.rows.map((s) => s.id);
  const itemsBySale = new Map();
  if (ids.length) {
    const ir = await query(
      `SELECT si.sale_id, si.product_id, si.variant_id, si.qty, si.rate, si.line_discount, si.total,
              si.unit_multiplier, si.serial_no,
              p.name AS product_name, v.variant_name
       FROM sale_items si
       JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
       LEFT JOIN product_variants v ON v.id = si.variant_id AND v.tenant_id = $1
       WHERE si.tenant_id = $1 AND si.sale_id = ANY($2)`,
      [tid, ids]
    );
    for (const it of ir.rows) {
      if (!itemsBySale.has(it.sale_id)) itemsBySale.set(it.sale_id, []);
      itemsBySale.get(it.sale_id).push({
        product_id: it.product_id,
        variant_id: it.variant_id,
        name: it.product_name,
        variant_name: it.variant_name,
        qty: Number(it.qty),
        rate: Number(it.rate),
        unit_multiplier: Number(it.unit_multiplier) || 1,
        serial_no: it.serial_no || undefined,
        line_discount: Number(it.line_discount) || 0,
        amount: saleItemAmount(it),
      });
    }
  }
  const sales = sar.rows.map((s) => ({
    ...flags01(s),
    items: itemsBySale.get(s.id) || [],
    items_count: (itemsBySale.get(s.id) || []).length,
  }));

  // Tombstones: soft-deleted rows are absent from the snapshots above;
  // their ids are listed explicitly so clients can purge local copies
  // instead of resurrecting deleted products/customers on the next push.
  const tombProducts = await query(
    'SELECT id FROM products WHERE tenant_id = $1 AND is_active = false',
    [tid]
  );
  const tombCustomers = await query(
    'SELECT id FROM customers WHERE tenant_id = $1 AND is_active = false',
    [tid]
  );

  res.json({
    server_time: nowIso(),
    products,
    categories,
    customers: cr.rows.map(flags01),
    promo_codes: pcr.rows.map(flags01),
    settings,
    sales,
    deleted: {
      products: tombProducts.rows.map((r) => r.id),
      customers: tombCustomers.rows.map((r) => r.id),
    },
  });
});

export default router;
