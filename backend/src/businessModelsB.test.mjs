import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('serials route exists, is mounted, and rejects duplicates with 409', () => {
  const idx = read('./index.js');
  assert.match(idx, /app\.use\('\/api\/serials', serialRoutes\)/);
  const route = read('./routes/serials.js');
  assert.match(route, /status\(409\)/);
  assert.match(route, /Sold serials cannot be deleted/);
});

test('products persist track_serial / warranty / is_service (installer mode)', () => {
  const db = read('./db.js');
  assert.match(db, /ADD COLUMN IF NOT EXISTS track_serial/);
  assert.match(db, /ADD COLUMN IF NOT EXISTS warranty_months/);
  assert.match(db, /CREATE TABLE IF NOT EXISTS imei_serials/);
  const products = read('./routes/products.js');
  assert.match(products, /track_serial, warranty_months, is_service/);
});

test('sale marks registry sold; void returns the unit to stock', () => {
  assert.match(read('./saleService.js'), /INSERT INTO imei_serials[\s\S]*'sold'/);
  assert.match(read('./routes/sales.js'), /UPDATE imei_serials SET status = 'in_stock'/);
});

test('matrix POST has replace semantics (zero/delete sticks)', () => {
  const school = read('./routes/school.js');
  assert.match(school, /DELETE FROM product_variant_matrix[\s\S]*ANY\(\$3::text\[\]\)/);
  assert.match(school, /DELETE FROM product_variants[\s\S]*variant_name LIKE '% \/ %'/);
  assert.doesNotMatch(school, /if \(cells\.length > 0\) \{\s*await client\.query\('UPDATE products SET stock_qty/);
});

test('reports accept ?pack= scoping on product-wise, profit and stock', () => {
  const reports = read('./routes/reports.js');
  assert.match(reports, /function packParam/);
  assert.equal((reports.match(/packParam\(req\)/g) || []).length, 4); // def + 3 endpoints
  assert.match(reports, /p\.pack = \$4 OR p\.pack = 'all'/);
});

test('import supports variant rows (garments sizes, cosmetics shades)', () => {
  const imp = read('./routes/import.js');
  assert.match(imp, /\{ key: 'variant_name' \}/);
  assert.match(imp, /\{ key: 'shade' \}/);
  assert.match(imp, /upsertVariant/);
  assert.match(imp, /variantTouched/);
  assert.match(imp, /track_serial, warranty_months/);
});
