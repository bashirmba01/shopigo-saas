// saleService: shared sale-creation logic used by POST /api/sales, the
// restaurant KOT-billing flow, and the hotel checkout flow.
//
// Two phases:
//   prepareSale(client, tenantId, input)  — read-only validation; throws {status:400} errors.
//   insertSaleTx(client, prep, opts)      — performs ALL writes; caller MUST
//                                          already be inside a transaction.
//   createSale(input)                     — convenience: opens a client,
//                                          BEGIN, prepare + insert, COMMIT.
//
// input.tenantId is REQUIRED (taken from the auth token, never from the
// request body). input.branchId is attached to the sale when present.
//
// Rules enforced here:
//  - day-close guard: no sales once settings.last_close_date >= today
//  - credit-limit guard for customer sales (settings.block_over_credit)
//  - FEFO batch allocation: products with batch rows sell from unexpired
//    batches (earliest expiry first); expired batches are never sold
//  - loyalty points accrue on customer sales (settings.loyalty_rate)
//  - table_id  -> tables_r set to 'occupied'
//  - room_id   -> open folio ensured + folio charge kind='sale' (skippable)
import { getClient, nowIso } from './db.js';
import { logAudit } from './audit.js';
import { validatePromo, todayKey } from './promoService.js';
import { businessTodayFor } from './businessDate.js';
import { PAYMENT_METHODS, parseUnitMultiplier, computePayments } from './money.js';
import { hasPermission } from './permissions.js';
import { notify } from './notify.js';
import { enqueueAlert } from './alerts/index.js';
import { loyaltyEarnPoints, loyaltyRedeem } from './advancedAnalytics.js';

// Re-exported so existing importers of saleService keep working.
export { todayKey };

// 'table' / 'room' are folio-style charges: POS "charge to table/room" posts
// a real sale linked to the table or room (paid later / added to folio).
// 'credit' is a khata sale: nothing paid now, full amount due.
export const VALID_METHODS = PAYMENT_METHODS;

export async function getSetting(client, tenantId, key, fallback = '') {
  const r = await client.query('SELECT value FROM settings WHERE tenant_id = $1 AND key = $2', [tenantId, key]);
  const row = r.rows[0];
  return row && row.value !== null && row.value !== undefined ? row.value : fallback;
}

export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// ---- Variant pricing + stock invariant helpers ------------------------------
// Price tiers mirror the POS model: retail | wholesale | distributor, plus
// 'auto' (wholesale once the line qty reaches products.wholesale_min_qty).
export const PRICE_TIERS = ['retail', 'wholesale', 'distributor', 'auto'];

export function normalizePriceTier(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const t = String(raw).trim().toLowerCase();
  return PRICE_TIERS.includes(t) ? t : null;
}

// Catalog (list) price for one sale line. A variant's own price overrides
// the product sale_rate; wholesale tier uses the variant wholesale_price
// (falling back to the product wholesale_rate); distributor uses the
// product distributor_rate, then wholesale. Falls back to retail whenever
// a tier price is not configured, exactly like the POS resolver.
export function resolveCatalogPrice(product, variant, tier, baseQty = 1) {
  const saleRate = Number(product?.sale_rate) || 0;
  const retail = variant && variant.price !== null && variant.price !== undefined
    ? Number(variant.price) || 0
    : saleRate;
  const wsRaw = variant && variant.wholesale_price !== null && variant.wholesale_price !== undefined
    ? Number(variant.wholesale_price)
    : Number(product?.wholesale_rate);
  const ws = Number.isFinite(wsRaw) && wsRaw > 0 ? wsRaw : null;
  const dstRaw = Number(product?.distributor_rate);
  const dst = Number.isFinite(dstRaw) && dstRaw > 0 ? dstRaw : null;
  const minWsQty = Number(product?.wholesale_min_qty) || 0;
  if (tier === 'distributor') return dst ?? ws ?? retail;
  if (tier === 'wholesale') return ws ?? retail;
  if (tier === 'auto' && ws !== null && minWsQty > 0 && Number(baseQty) >= minWsQty) return ws;
  return retail;
}

// Stock invariant for variant products: products.stock_qty always equals
// SUM(product_variants.stock_qty). Every flow that moves variant stock
// (sale, void/return, product edit) re-syncs through here so pre-existing
// drift heals instead of compounding.
export async function syncProductStockFromVariants(client, tenantId, productId) {
  await client.query(
    `UPDATE products SET stock_qty = (
       SELECT COALESCE(SUM(stock_qty), 0) FROM product_variants
       WHERE tenant_id = $1 AND product_id = $2
     ) WHERE tenant_id = $1 AND id = $2`,
    [tenantId, productId]
  );
}

function dayStamp(businessDate) {
  // YYYYMMDD from a YYYY-MM-DD business date (tenant timezone).
  return String(businessDate).replace(/-/g, '');
}

export async function nextInvoiceNo(client, tenantId, businessDate) {
  const created = nowIso();
  const day = dayStamp(businessDate || (await businessTodayFor(client, tenantId)));
  const prefix = `INV-${day}-`;
  const r = await client.query(
    'SELECT invoice_no FROM sales WHERE tenant_id = $1 AND invoice_no LIKE $2 ORDER BY invoice_no DESC LIMIT 1',
    [tenantId, prefix + '%']
  );
  const row = r.rows[0];
  let seq = 1;
  if (row) {
    const n = parseInt(row.invoice_no.slice(prefix.length), 10);
    if (Number.isFinite(n)) seq = n + 1;
  }
  return { invoiceNo: `${prefix}${String(seq).padStart(4, '0')}`, created };
}

// Advisory lock so two concurrent sales for the same tenant can never mint
// the same per-day invoice number. Released automatically at COMMIT/ROLLBACK.
async function lockInvoiceSeq(client, tenantId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sale-inv:${tenantId}`]);
}

// Ensure an open folio exists for the room, then attach the sale as a charge.
// Returns the folio id.
export async function ensureFolioCharge(client, tenantId, roomId, saleId, amount, customerName) {
  const fr = await client.query(
    "SELECT id FROM room_folios WHERE tenant_id = $1 AND room_id = $2 AND status = 'open' ORDER BY id DESC LIMIT 1",
    [tenantId, roomId]
  );
  let folio = fr.rows[0];
  if (!folio) {
    const ir = await client.query(
      "INSERT INTO room_folios (tenant_id, room_id, customer_name, status, created_at) VALUES ($1, $2, $3, 'open', $4) RETURNING id",
      [tenantId, roomId, customerName || 'Walk-in', nowIso()]
    );
    folio = ir.rows[0];
  }
  await client.query(
    "INSERT INTO room_folio_charges (tenant_id, folio_id, kind, ref_id, amount, note, created_at) VALUES ($1, $2, 'sale', $3, $4, $5, $6)",
    [tenantId, folio.id, saleId, amount, 'POS sale', nowIso()]
  );
  return folio.id;
}

// ---- Phase 1: validation (no writes) ---------------------------------------
export async function prepareSale(client, tenantId, input = {}) {
  if (tenantId === undefined || tenantId === null) fail(500, 'tenantId is required');
  const items = input.items;
  if (!Array.isArray(items) || items.length === 0) fail(400, 'At least one item is required');

  const discount = Number(input.discount) || 0;
  const tax = Number(input.tax) || 0;
  if (discount < 0 || tax < 0) fail(400, 'discount and tax must be >= 0');
  const paymentMethod = input.payment_method || 'cash';
  if (!VALID_METHODS.includes(paymentMethod)) {
    fail(400, `payment_method must be one of: ${VALID_METHODS.join(', ')}`);
  }
  const tendered = input.tendered === undefined || input.tendered === null ? null : Number(input.tendered);
  const customerName = input.customer_name || 'Walk-in';
  const customerId = input.customer_id === undefined || input.customer_id === null ? null : Number(input.customer_id);
  const tableId = input.table_id === undefined || input.table_id === null ? null : Number(input.table_id);
  const roomId = input.room_id === undefined || input.room_id === null ? null : Number(input.room_id);
  const cashierId = input.cashier_id;
  const branchId = input.branch_id === undefined || input.branch_id === null ? null : Number(input.branch_id);
  // Business date in the tenant's timezone (default Asia/Karachi), never UTC.
  const today = await businessTodayFor(client, tenantId);

  // Day-close guard: no new sales once the day is closed.
  const lastClose = await getSetting(client, tenantId, 'last_close_date', '');
  if (lastClose && lastClose >= today) fail(400, 'Day already closed');

  // Customer: fetched up front — the customer's price_tier drives tier
  // pricing for the lines below. The credit-limit block still runs after
  // totals exist (further down).
  let customer = null;
  if (customerId) {
    const cr = await client.query(
      'SELECT id, name, credit_limit, balance, loyalty_points, is_active, price_tier FROM customers WHERE tenant_id = $1 AND id = $2',
      [tenantId, customerId]
    );
    customer = cr.rows[0];
    if (!customer || !customer.is_active) fail(400, `Customer #${customerId} not found or inactive`);
  }
  // Price tier: explicit sale tier wins, then the customer's tier, then
  // 'auto' (wholesale by qty threshold), matching the POS default.
  let priceTier = normalizePriceTier(input.price_tier);
  if (input.price_tier !== undefined && input.price_tier !== null && String(input.price_tier).trim() !== '' && !priceTier) {
    fail(400, `price_tier must be one of: ${PRICE_TIERS.join(', ')}`);
  }
  if (!priceTier) priceTier = normalizePriceTier(customer?.price_tier) || 'auto';

  const validated = [];
  const seenSerials = new Set();
  // Cumulative base-qty demand per variant / per product across ALL lines,
  // so two lines that each fit individually cannot oversell together.
  const variantDemand = new Map();
  const productDemand = new Map();
  const batchAvailCache = new Map();
  let discountAllowed = null; // lazily resolved 'discount' permission
  for (const it of items) {
    const productId = Number(it.product_id);
    const qty = Number(it.qty);
    // rate is optional: when omitted the catalog price (variant price /
    // tier price) prices the line. When sent it must be >= 0 and is
    // floor-checked against the catalog price below.
    const rateProvided = it.rate !== undefined && it.rate !== null && it.rate !== '';
    const rate = rateProvided ? Number(it.rate) : null;
    if (!productId || !qty || qty <= 0 || (rateProvided && !(rate >= 0))) {
      fail(400, 'Each item needs product_id, qty > 0 and rate >= 0');
    }
    // Stock is kept in base units; a sold unit may consume several
    // (1 carton = 12 pcs). All stock math uses qty × multiplier.
    let unitMultiplier;
    try {
      unitMultiplier = parseUnitMultiplier(it.unit_multiplier);
    } catch (e) {
      fail(400, e.message);
    }
    const baseQty = qty * unitMultiplier;
    const serialNo = it.serial_no != null && String(it.serial_no).trim() !== '' ? String(it.serial_no).trim() : null;
    if (serialNo) {
      if (seenSerials.has(serialNo)) fail(400, `Duplicate serial number in this sale: ${serialNo}`);
      seenSerials.add(serialNo);
      const sr = await client.query(
        'SELECT id FROM sale_items WHERE tenant_id = $1 AND serial_no = $2 LIMIT 1',
        [tenantId, serialNo]
      );
      if (sr.rows[0]) fail(400, `Serial number already sold: ${serialNo}`);
    }

    const pr = await client.query(
      'SELECT id, name, stock_qty, sale_rate, wholesale_rate, distributor_rate, wholesale_min_qty, min_stock, is_active, track_serial, warranty_months FROM products WHERE tenant_id = $1 AND id = $2',
      [tenantId, productId]
    );
    const product = pr.rows[0];
    if (!product || !product.is_active) fail(400, `Product #${productId} not found or inactive`);

    // Serial-tracked units (electronics IMEI): exactly one unit per line
    // and a serial is mandatory; a registered unit must be in stock and
    // belong to this product.
    if (product.track_serial) {
      if (!serialNo) fail(400, `Serial / IMEI required for "${product.name}"`);
      if (baseQty !== 1) fail(400, `Serial-tracked item "${product.name}" must be sold one unit per line`);
    }
    if (serialNo) {
      const reg = await client.query(
        'SELECT id, product_id, status FROM imei_serials WHERE tenant_id = $1 AND serial_no = $2',
        [tenantId, serialNo]
      );
      if (reg.rows[0]) {
        if (reg.rows[0].product_id !== productId) fail(400, `Serial ${serialNo} belongs to a different product`);
        if (reg.rows[0].status !== 'in_stock') fail(400, `Serial number already sold: ${serialNo}`);
      }
    }

    // Rate floor lives at catalog pricing below: a client-sent rate under
    // the resolved catalog (tier/variant) price is a discount and needs the
    // 'discount' permission or manager approval. (Group B's sale_rate floor
    // was subsumed by that gate; a raw sale_rate floor would wrongly block
    // legitimate wholesale/distributor tier prices.)

    let variant = null;
    if (it.variant_id) {
      const vr = await client.query(
        'SELECT id, product_id, variant_name, stock_qty, price, wholesale_price FROM product_variants WHERE tenant_id = $1 AND id = $2',
        [tenantId, Number(it.variant_id)]
      );
      variant = vr.rows[0];
      if (!variant || variant.product_id !== productId) {
        fail(400, `Variant #${it.variant_id} does not belong to product #${productId}`);
      }
      // Oversell guard is per-variant AND cumulative across lines: qty
      // above THIS variant's stock is rejected even when the product's
      // total stock would cover it.
      const demand = (variantDemand.get(variant.id) || 0) + baseQty;
      variantDemand.set(variant.id, demand);
      if (demand > (Number(variant.stock_qty) || 0)) {
        fail(400, `Insufficient stock for "${product.name} (${variant.variant_name})": requested ${demand}, available ${variant.stock_qty}`);
      }
    } else {
      // A variant-managed product must be sold by variant: a variantless
      // line would deduct product stock without touching any variant and
      // break stock_qty = SUM(variant stock).
      const vcr = await client.query(
        'SELECT COUNT(*) AS c FROM product_variants WHERE tenant_id = $1 AND product_id = $2',
        [tenantId, productId]
      );
      if ((Number(vcr.rows[0]?.c) || 0) > 0) {
        fail(400, `Product "${product.name}" has variants — select a variant to sell`);
      }
      const demand = (productDemand.get(productId) || 0) + baseQty;
      productDemand.set(productId, demand);
      if (!batchAvailCache.has(productId)) {
        const bcr = await client.query(
          'SELECT COUNT(*) AS c FROM product_batches WHERE tenant_id = $1 AND product_id = $2',
          [tenantId, productId]
        );
        const batchCount = Number(bcr.rows[0]?.c) || 0;
        if (batchCount > 0) {
          // Batch-managed product: feasibility comes from unexpired batches only.
          const ar = await client.query(
            `SELECT COALESCE(SUM(qty), 0) AS q FROM product_batches
             WHERE tenant_id = $1 AND product_id = $2 AND (expiry_date IS NULL OR expiry_date >= $3)`,
            [tenantId, productId, today]
          );
          batchAvailCache.set(productId, { batch: true, avail: Number(ar.rows[0]?.q) || 0 });
        } else {
          batchAvailCache.set(productId, { batch: false, avail: Number(product.stock_qty) || 0 });
        }
      }
      const { batch, avail } = batchAvailCache.get(productId);
      if (demand > avail) {
        fail(400, batch
          ? `Insufficient unexpired batch stock for "${product.name}": requested ${demand}, available ${avail}`
          : `Insufficient stock for "${product.name}": requested ${demand}, available ${product.stock_qty}`);
      }
    }

    // Catalog pricing: the variant price (or tier price) is the line's
    // list price. A client-sent rate below it is a discount and needs the
    // 'discount' permission or a verified manager approval; with no rate
    // sent, the catalog price prices the line.
    const catalogPrice = resolveCatalogPrice(product, variant, priceTier, baseQty);
    const effectiveRate = rateProvided ? rate : catalogPrice;
    if (catalogPrice > 0 && effectiveRate < catalogPrice && !input.manager_approved) {
      if (discountAllowed === null) {
        discountAllowed = await hasPermission(input.actor_role || '', 'discount', tenantId);
      }
      if (!discountAllowed) {
        const label = variant ? `${product.name} (${variant.variant_name})` : product.name;
        fail(403, `Rate below ${variant ? 'variant price' : 'sale rate'} for "${label}" requires discount permission or manager approval`);
      }
    }
    validated.push({
      product_id: productId,
      product_name: product.name,
      variant_id: variant ? variant.id : null,
      variant_name: variant ? variant.variant_name : null,
      qty, rate: effectiveRate,
      catalog_price: catalogPrice,
      unit_multiplier: unitMultiplier,
      base_qty: baseQty,
      serial_no: serialNo,
      warranty_months: Number(product.warranty_months) || 0,
      // Per-line discount (Rs off this line). Capped at the line total.
      line_discount: Math.min(Math.max(Number(it.line_discount) || 0, 0), qty * effectiveRate),
      total: qty * effectiveRate,
    });
  }

  const subtotal = validated.reduce((s, i) => s + i.total, 0);
  const lineDiscountTotal = validated.reduce((s, i) => s + i.line_discount, 0);
  const afterLine = subtotal - lineDiscountTotal;

  // Promo code: re-validated here (inside the caller's transaction, with a
  // row lock) so used_count increments atomically with the sale.
  let promoId = null;
  let promoAmount = 0;
  let promoCodeInput = input.promo_code != null ? String(input.promo_code).trim() : '';
  if (input.promo_code_id != null) {
    const pr = await client.query(
      'SELECT code FROM promo_codes WHERE tenant_id = $1 AND id = $2 FOR UPDATE',
      [tenantId, Number(input.promo_code_id)]
    );
    if (!pr.rows[0]) fail(400, `Promo code #${input.promo_code_id} not found`);
    promoCodeInput = pr.rows[0].code;
  }
  if (promoCodeInput) {
    const v = await validatePromo(client, tenantId, promoCodeInput, afterLine - discount);
    if (!v.valid) fail(400, `Promo code: ${v.reason}`);
    promoId = v.promo_id;
    promoAmount = v.discount_amount;
  }

  // (Customer was fetched before the item loop for tier pricing; the
  // credit-limit block runs AFTER totals/paid/due are computed below —
  // it previously read dueAmount before its declaration and crashed
  // every customer sale.)

  // Loyalty points redemption (clamped: balance, bill, min-redeem, enabled)
  let loyaltyPointsRedeemed = Math.max(0, Number(input.loyalty_points_redeemed) || 0);
  let loyaltyDiscount = 0;
  const loyaltyEnabled = (await getSetting(client, tenantId, 'loyalty_enabled', 'true')) !== 'false';
  if (loyaltyPointsRedeemed > 0 && customer && loyaltyEnabled) {
    const pointValue = Number(await getSetting(client, tenantId, 'loyalty_point_value', '1')) || 1;
    const minRedeem = Number(await getSetting(client, tenantId, 'loyalty_min_redeem', '0')) || 0;
    const maxDiscountAllowed = Math.max(0, afterLine - discount - promoAmount);
    const clamped = loyaltyRedeem(loyaltyPointsRedeemed, customer.loyalty_points, pointValue, maxDiscountAllowed, minRedeem);
    loyaltyPointsRedeemed = clamped.points;
    loyaltyDiscount = clamped.discount;
  } else {
    loyaltyPointsRedeemed = 0;
  }

  const total = Math.max(0, afterLine - discount - promoAmount - loyaltyDiscount + tax);
  const change = tendered === null ? 0 : Math.max(0, tendered - total);

  // Payment math (credit / split / partial) lives in money.js and is
  // unit-tested: split rows must sum to the total, credit rows are due,
  // and any due requires a customer.
  let paymentCalc;
  try {
    paymentCalc = computePayments({
      total,
      paymentMethod,
      tendered,
      paidAmountInput: input.paid_amount !== undefined && input.paid_amount !== null ? Number(input.paid_amount) : null,
      split: input.split,
      hasCustomer: !!customer,
    });
  } catch (e) {
    fail(e.status || 400, e.message);
  }
  const { paidAmount, dueAmount, payments } = paymentCalc;
  const dueDate = input.due_date ? String(input.due_date).trim() : null;

  // Credit-limit block (settings.block_over_credit): evaluated with the
  // real due amount now that totals exist.
  if (customer && dueAmount > 0 && (await getSetting(client, tenantId, 'block_over_credit', '0')) === '1') {
    const limit = Number(customer.credit_limit) || 0;
    if (Number(customer.balance) + dueAmount > limit) {
      fail(400, `Credit limit exceeded for "${customer.name}" (Credit limit: ${limit}, Current Due: ${customer.balance}, New Due: ${dueAmount})`);
    }
  }

  if (tableId) {
    const tr = await client.query('SELECT id FROM tables_r WHERE tenant_id = $1 AND id = $2', [tenantId, tableId]);
    if (!tr.rows[0]) fail(400, `Table #${tableId} not found`);
  }
  if (roomId) {
    const rr = await client.query('SELECT id FROM rooms WHERE tenant_id = $1 AND id = $2', [tenantId, roomId]);
    if (!rr.rows[0]) fail(400, `Room #${roomId} not found`);
  }

  return {
    tenantId, branchId, priceTier,
    validated, subtotal, lineDiscountTotal, discount, promoId, promoAmount,
    loyaltyPointsRedeemed, loyaltyDiscount,
    tax, total, paymentMethod,
    tendered, change, paidAmount, dueAmount, dueDate, payments, customerName, customerId, tableId, roomId,
    cashierId, today,
  };
}

// ---- Phase 2: all writes (caller MUST already be inside a transaction) -----
export async function insertSaleTx(client, prep, opts = {}) {
  const { validated, today, tenantId } = prep;
  const lowStockAlerts = [];

  for (const it of validated) {
    // Stock moves in base units: qty × unit_multiplier.
    const need0 = it.base_qty ?? it.qty;
    if (it.variant_id) {
      const vr = await client.query('SELECT stock_qty FROM product_variants WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, it.variant_id]);
      const v = vr.rows[0];
      if (!v || Number(v.stock_qty) < need0) {
        fail(400, `Insufficient stock for "${it.product_name} (${it.variant_name})"`);
      }
      const upd = await client.query(
        'UPDATE product_variants SET stock_qty = stock_qty - $1 WHERE tenant_id = $2 AND id = $3 AND stock_qty >= $1',
        [need0, tenantId, it.variant_id]
      );
      if (!upd.rowCount) fail(400, `Insufficient stock for "${it.product_name} (${it.variant_name})"`);
      // Keep products.stock_qty = SUM(variant stock) after the deduction.
      await syncProductStockFromVariants(client, tenantId, it.product_id);
      // Per-variant low-stock alert: fire when THIS variant's stock
      // crosses the product's min_stock (not only product-level totals).
      const pr = await client.query('SELECT min_stock, name FROM products WHERE tenant_id = $1 AND id = $2', [tenantId, it.product_id]);
      const minStock = Number(pr.rows[0]?.min_stock) || 0;
      const before = Number(v.stock_qty) || 0;
      const after = before - need0;
      if (minStock > 0 && before > minStock && after <= minStock) {
        lowStockAlerts.push({
          name: `${pr.rows[0]?.name || it.product_name} (${it.variant_name})`,
          qty: after,
          min: minStock,
        });
      }
    } else {
      const bcr = await client.query('SELECT COUNT(*) AS c FROM product_batches WHERE tenant_id = $1 AND product_id = $2', [tenantId, it.product_id]);
      const hasBatches = Number(bcr.rows[0].c) > 0;
      if (hasBatches) {
        // FEFO: earliest unexpired batch first; expired batches never sold.
        const br = await client.query(
          `SELECT id, qty FROM product_batches
           WHERE tenant_id = $1 AND product_id = $2 AND qty > 0 AND (expiry_date IS NULL OR expiry_date >= $3)
           ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC
           FOR UPDATE`,
          [tenantId, it.product_id, today]
        );
        let need = need0;
        for (const b of br.rows) {
          if (need <= 0) break;
          const take = Math.min(need, Number(b.qty));
          await client.query('UPDATE product_batches SET qty = qty - $1 WHERE tenant_id = $2 AND id = $3 AND qty >= $1', [take, tenantId, b.id]);
          need -= take;
        }
        if (need > 0) fail(400, `Insufficient unexpired batch stock for "${it.product_name}"`);
      }
      // Capture stock/min BEFORE decrement so we can detect the low-stock crossing.
      const pr = await client.query('SELECT stock_qty, min_stock, name FROM products WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, it.product_id]);
      const p = pr.rows[0];
      if (!p || Number(p.stock_qty) < need0) fail(400, `Insufficient stock for "${it.product_name}"`);
      const upd = await client.query(
        'UPDATE products SET stock_qty = stock_qty - $1 WHERE tenant_id = $2 AND id = $3 AND stock_qty >= $1',
        [need0, tenantId, it.product_id]
      );
      if (!upd.rowCount) fail(400, `Insufficient stock for "${it.product_name}"`);
      const before = Number(p.stock_qty) || 0;
      const minStock = Number(p.min_stock) || 0;
      const after = before - need0;
      if (minStock > 0 && before > minStock && after <= minStock) {
        lowStockAlerts.push({ name: p.name || it.product_name, qty: after, min: minStock });
      }
    }
  }

  await lockInvoiceSeq(client, tenantId);
  const { invoiceNo, created } = await nextInvoiceNo(client, tenantId, today);
  const sr = await client.query(
    `INSERT INTO sales (tenant_id, branch_id, invoice_no, cashier_id, customer_name, customer_id, table_id, room_id,
                       subtotal, discount, promo_code_id, promo_discount, loyalty_discount, loyalty_points_redeemed,
                       tax, total, payment_method, tendered, change,
                       paid_amount, due_amount, due_date, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23) RETURNING id`,
    [
      tenantId, prep.branchId, invoiceNo, prep.cashierId, prep.customerName, prep.customerId, prep.tableId, prep.roomId,
      prep.subtotal, prep.discount, prep.promoId, prep.promoAmount, prep.loyaltyDiscount || 0, prep.loyaltyPointsRedeemed || 0,
      prep.tax, prep.total, prep.paymentMethod,
      prep.tendered, prep.change, prep.paidAmount, prep.dueAmount, prep.dueDate, created,
    ]
  );
  const saleId = sr.rows[0].id;

  for (const it of validated) {
    await client.query(
      'INSERT INTO sale_items (tenant_id, sale_id, product_id, variant_id, qty, rate, line_discount, total, unit_multiplier, serial_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
      [tenantId, saleId, it.product_id, it.variant_id, it.qty, it.rate, it.line_discount, it.total - it.line_discount, it.unit_multiplier ?? 1, it.serial_no ?? null]
    );
    if (it.serial_no) {
      // Registry: mark sold (register on the fly for unregistered units so
      // warranty lookup works for every serial sale).
      await client.query(
        `INSERT INTO imei_serials (tenant_id, product_id, serial_no, status, warranty_months, invoice_no, customer_name, sold_at)
         VALUES ($1, $2, $3, 'sold', $4, $5, $6, $7)
         ON CONFLICT (tenant_id, serial_no) DO UPDATE
           SET status = 'sold', invoice_no = excluded.invoice_no,
               customer_name = excluded.customer_name, sold_at = excluded.sold_at`,
        [tenantId, it.product_id, it.serial_no, it.warranty_months ?? 0, invoiceNo, prep.customerName || null, created]
      );
    }
  }

  // Tender breakdown (split payments, khata credit portion) — day-close
  // cash math reads this table, never the sale total.
  for (const p of prep.payments || []) {
    await client.query(
      'INSERT INTO sale_payments (tenant_id, sale_id, method, amount, created_at) VALUES ($1, $2, $3, $4, $5)',
      [tenantId, saleId, p.method, p.amount, created]
    );
  }

  // Promo: bump usage in the SAME transaction as the sale.
  if (prep.promoId) {
    await client.query('UPDATE promo_codes SET used_count = used_count + 1 WHERE tenant_id = $1 AND id = $2', [tenantId, prep.promoId]);
  }

  // Low-stock alerts fire only when the sale actually crosses the threshold
  // (not on every subsequent sale below it), and live inside the sale tx.
  for (const a of lowStockAlerts) {
    await notify(tenantId, {
      type: 'low_stock',
      title: `Low stock: ${a.name}`,
      body: `Stock ${a.qty} reached the minimum (${a.min})`,
      link: '/products',
    }, client);
    // WhatsApp/SMS to the shop owner (best-effort, inside the sale tx).
    await enqueueAlert(client.query.bind(client), tenantId, {
      templateKey: 'low_stock',
      vars: { name: a.name, qty: a.qty, min: a.min },
    });
  }

  // Loyalty ledger: redeem + earn recorded with running balance (audit).
  let loyaltyEarned = 0;
  if (prep.customerId) {
    const enabled = (await getSetting(client, tenantId, 'loyalty_enabled', 'true')) !== 'false';
    if (enabled) {
      const balR = await client.query('SELECT loyalty_points FROM customers WHERE tenant_id = $1 AND id = $2', [tenantId, prep.customerId]);
      let bal = Math.max(0, Number(balR.rows[0]?.loyalty_points) || 0);
      if (prep.loyaltyPointsRedeemed > 0) {
        bal = Math.max(0, bal - prep.loyaltyPointsRedeemed);
        await client.query(
          `INSERT INTO loyalty_transactions (tenant_id, customer_id, type, points, balance_after, sale_id, invoice_no, note)
           VALUES ($1,$2,'redeem',$3,$4,$5,$6,'POS redemption')`,
          [tenantId, prep.customerId, -prep.loyaltyPointsRedeemed, bal, saleId, invoiceNo]
        );
      }
      const rate = Number(await getSetting(client, tenantId, 'loyalty_rate', '100')) || 100;
      loyaltyEarned = loyaltyEarnPoints(prep.total, rate);
      if (loyaltyEarned > 0) {
        bal += loyaltyEarned;
        const expiryDays = Number(await getSetting(client, tenantId, 'loyalty_expiry_days', '0')) || 0;
        const expiresAt = expiryDays > 0 ? new Date(Date.now() + expiryDays * 86400000).toISOString() : null;
        await client.query(
          `INSERT INTO loyalty_transactions (tenant_id, customer_id, type, points, balance_after, sale_id, invoice_no, note, expires_at)
           VALUES ($1,$2,'earn',$3,$4,$5,$6,'POS earn',$7)`,
          [tenantId, prep.customerId, loyaltyEarned, bal, saleId, invoiceNo, expiresAt]
        );
      }
      await client.query('UPDATE customers SET loyalty_points = $1 WHERE tenant_id = $2 AND id = $3', [bal, tenantId, prep.customerId]);
      await client.query('UPDATE sales SET loyalty_points_earned = $1 WHERE tenant_id = $2 AND id = $3', [loyaltyEarned, tenantId, saleId]);
    }
  }
  if (prep.customerId) {

    // 1. Debit the sale total in customer khata
    await client.query(
      `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at)
       VALUES ($1, $2, $3, $4, $5, 0, $6, $7)`,
      [tenantId, prep.customerId, today, invoiceNo, prep.total, 'Sale', nowIso()]
    );

    // 2. If payment was made at checkout (paidAmount > 0), credit it in
    // customer ledger, tagged with the tender method so day-close can
    // tell POS cash from later khata cash receipts.
    if (prep.paidAmount > 0) {
      await client.query(
        `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, method, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)`,
        [tenantId, prep.customerId, today, invoiceNo, prep.paidAmount, `POS Payment (${prep.paymentMethod})`, prep.paymentMethod, nowIso()]
      );
    }

    // 3. Customer's net debt increases only by the unpaid dueAmount
    if (prep.dueAmount > 0) {
      await client.query('UPDATE customers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3',
        [prep.dueAmount, tenantId, prep.customerId]);
    }
  }
  // Restaurant table becomes occupied.
  if (prep.tableId) {
    await client.query("UPDATE tables_r SET status = 'occupied' WHERE tenant_id = $1 AND id = $2", [tenantId, prep.tableId]);
  }
  // Hotel room: post the sale onto the open folio.
  if (prep.roomId && !opts.skipRoomCharge) {
    await ensureFolioCharge(client, tenantId, prep.roomId, saleId, prep.total, prep.customerName);
  }

  try {
    await logAudit(prep.cashierId, 'sale.create', 'sales', saleId, { invoice_no: invoiceNo, total: prep.total }, tenantId);
  } catch { /* best-effort */ }

  return {
    id: saleId,
    invoice_no: invoiceNo,
    subtotal: prep.subtotal,
    line_discount_total: prep.lineDiscountTotal,
    discount: prep.discount,
    promo_code_id: prep.promoId,
    promo_discount: prep.promoAmount,
    tax: prep.tax,
    total: prep.total,
    payment_method: prep.paymentMethod,
    price_tier: prep.priceTier || 'retail',
    tendered: prep.tendered,
    change: prep.change,
    paid_amount: prep.paidAmount,
    due_amount: prep.dueAmount,
    due_date: prep.dueDate,
    payments: prep.payments || [],
    customer_name: prep.customerName,
    customer_id: prep.customerId,
    table_id: prep.tableId,
    room_id: prep.roomId,
    items: validated,
    created_at: created,
  };
}

// Convenience: validate + insert inside a single transaction.
export async function createSale(input = {}) {
  const tenantId = input.tenantId;
  if (tenantId === undefined || tenantId === null) fail(500, 'tenantId is required');
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const prep = await prepareSale(client, tenantId, input);
    const sale = await insertSaleTx(client, prep, input.opts || {});
    await client.query('COMMIT');
    return sale;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}
