// Master sweep tests: distribution money recompute + validation/parity
// source assertions for the sweep fixes (products, batches, dashboard,
// appointments, chakki, promo, categories, fallback parity).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.ALLOW_INSECURE_JWT = '1';
const { computeDistributionTotals } = await import('./routes/distribution.js');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('distribution totals: cartons×pack + pieces, discount %, caps', () => {
  // 2 cartons × 24 + 6 pieces = 54 units @ Rs 100, 10% line discount
  // line = 54*100*0.9 = 4860; order discount 360, scheme 500, tax 200
  // total = 4860 - 360 - 500 + 200 = 4200
  const r = computeDistributionTotals(
    [{ qty_cartons: 2, pack_size: 24, qty_pieces: 6, unit_tp: 100, discount_percent: 10, scheme_free_units: 2, line_total: 1 }],
    { discount: 360, scheme_discount: 500, tax: 200, total: 999999 }
  );
  assert.equal(r.normItems[0].units, 54);
  assert.equal(r.normItems[0].lineTotal, 4860);
  assert.equal(r.subtotal, 4860);
  assert.equal(r.total, 4200);
});

test('distribution totals: client total ignored, discounts capped at subtotal', () => {
  const r = computeDistributionTotals(
    [{ total_units: 10, unit_tp: 50, discount_percent: 0 }],
    { discount: 9999, scheme_discount: 9999, tax: 0, total: 1 }
  );
  assert.equal(r.subtotal, 500);
  assert.equal(r.discount, 500);
  assert.equal(r.schemeDiscount, 0);
  assert.equal(r.total, 0);
});

test('distribution totals: discount_percent clamped to 100, negative qty floored', () => {
  const r = computeDistributionTotals(
    [{ total_units: -5, unit_tp: 100, discount_percent: 250 }],
    {}
  );
  assert.equal(r.normItems[0].units, 0);
  assert.equal(r.normItems[0].discPct, 100);
  assert.equal(r.total, 0);
});

test('products: numeric validation + transactional variant insert', () => {
  const src = read('./routes/products.js');
  assert.match(src, /function nonNeg/);
  assert.match(src, /valid non-negative rates\/stock/);
  assert.match(src, /await client\.query\('BEGIN'\)/);
  assert.match(src, /expiry_date must be YYYY-MM or YYYY-MM-DD/);
});

test('batches: qty/expiry validation on create and update', () => {
  const src = read('./routes/batches.js');
  assert.match(src, /validBatchInput/);
  assert.equal((src.match(/validBatchInput\(qty \?\?/g) || []).length, 2);
});

test('dashboard: business-date, voided excluded, per-variant low-stock without double-count', () => {
  const src = read('./routes/dashboard.js');
  assert.match(src, /businessDateSql/);
  assert.match(src, /COALESCE\(voided, false\) = false/);
  // Merged invariant (Business-A per-variant alerts + sweep no-double-count):
  // variant products contribute only their low variants (NOT EXISTS guard
  // keeps the product row itself out), variantless products contribute
  // themselves — one empty size alerts, nothing counts twice.
  assert.match(src, /NOT EXISTS \(SELECT 1 FROM product_variants/);
  assert.match(src, /FROM product_variants v/);
  assert.match(src, /const lowStockCount = lowProducts \+ lowVariants/);
});

test('appointments: price/commission stored, overlap conflict, done status', () => {
  const src = read('./routes/appointments.js');
  assert.match(src, /commission_amount/);
  assert.match(src, /staffConflict\(tid, staff_id, date, time, mf\.duration\)/);
  assert.match(src, /'done', 'completed'/);
  assert.match(src, /completed_at/);
  const db = read('./db.js');
  assert.match(db, /ALTER TABLE appointments ADD COLUMN IF NOT EXISTS price/);
});

test('chakki: stock checks + mass balance + katai cap', () => {
  const src = read('./routes/chakki.js');
  assert.match(src, /mass balance/);
  assert.match(src, /Insufficient raw wheat stock/);
  assert.match(src, /Insufficient loose flour stock/);
  assert.match(src, /wheat_katai_kg cannot exceed wheat received/);
  assert.match(src, /businessTodayFor/);
});

test('staff payroll: absent deduction + commission + salary expense on paid', () => {
  const src = read('./routes/staff.js');
  assert.match(src, /absentDeduction/);
  assert.match(src, /SUM\(price \* commission_pct \/ 100\)/);
  assert.match(src, /INSERT INTO expenses/);
  assert.match(src, /ATTENDANCE_STATUSES/);
});

test('promo: percent capped at 100, PUT validated', () => {
  const src = read('./routes/promoCodes.js');
  assert.match(src, /percent value cannot exceed 100/);
  assert.match(src, /valid_from cannot be after valid_to/);
});

test('categories: rename transactional, delete moves products to Uncategorized', () => {
  const src = read('./routes/categories.js');
  assert.match(src, /Uncategorized/);
  assert.match(src, /products_moved/);
});

test('fallback parity: no fake chakki baselines, deliver uses paid_amount, staff tables exist', () => {
  const fb = readFileSync(new URL('../../frontend/src/offline/cloudFallback.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fb, /530 \+ milledFlour/);
  assert.doesNotMatch(fb, /2000 \+ extraMilledWheat/);
  assert.match(fb, /body\?\.paid_amount !== undefined \? body\.paid_amount : body\?\.cash_collected/);
  assert.match(fb, /Order is already marked delivered/);
  assert.match(fb, /\/api\/appointments/);
  assert.match(fb, /\/api\/payroll/);
  const db = readFileSync(new URL('../../frontend/src/offline/db.js', import.meta.url), 'utf8');
  assert.match(db, /appointments: 'id, date, staff_id, status'/);
  assert.match(db, /employees: 'id, is_active'/);
});

test('hotel checkout settles POS room sales instead of double-billing the folio', () => {
  const s = read('./routes/hotel.js');
  assert.match(s, /kind === 'sale'/, 'sale charges split from other charges');
  assert.match(s, /otherTotal/, 'settlement sale covers non-sale charges only');
  assert.match(s, /settled_sale_ids/, 'existing room sales settled, not re-billed');
  assert.doesNotMatch(s, /rate: total \}/, 'full folio total is no longer re-sold');
});

test('sync pull replaces empty snapshots and applies tombstones; receipt prints loyalty line', () => {
  const sync = readFileSync(new URL('../../frontend/src/offline/sync.js', import.meta.url), 'utf8');
  assert.match(sync, /snap\.deleted/);
  assert.match(sync, /bulkDelete/);
  const receipt = readFileSync(new URL('../../frontend/src/components/Receipt.jsx', import.meta.url), 'utf8');
  assert.match(receipt, /loyalty_discount/);
  const math = readFileSync(new URL('../../frontend/src/utils/saleMath.mjs', import.meta.url), 'utf8');
  assert.match(math, /round2\(Math\.abs\(sum - T\)\)/, 'split tolerance compares in rounded paisa');
});
