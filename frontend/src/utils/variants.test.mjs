import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSize,
  normalizeColor,
  composeVariantName,
  parseVariantName,
  variantStockTotal,
  effectiveStock,
  effectiveStockStatus,
  variantPriceRange,
  normalizeVariantInput,
  findDuplicateVariantNames,
  buildSizeColorVariants,
  lowStockRows,
  matrixKey,
  parseMatrixKey,
  sortSizes,
  matrixRowsToMap,
  variantsToMatrixCells,
  matrixTotal,
  buildMatrixSaveCells,
  effectiveReturnRate,
  returnLineFromSaleItem,
} from './variants.js';

test('normalizeSize canonicalises case and long forms', () => {
  assert.equal(normalizeSize('xl'), 'XL');
  assert.equal(normalizeSize(' XXL '), '2XL');
  assert.equal(normalizeSize('Small'), 'S');
  assert.equal(normalizeSize('extra large'), 'XL');
  assert.equal(normalizeSize('42'), '42');
  assert.equal(normalizeSize(''), '');
});

test('normalizeColor trims and title-cases', () => {
  assert.equal(normalizeColor(' navy  blue '), 'Navy Blue');
  assert.equal(normalizeColor('BLACK'), 'Black');
  assert.equal(normalizeColor(null), '');
});

test('composeVariantName encodes size+colour, keeps grocery labels', () => {
  assert.equal(composeVariantName({ size: 'm', color: 'black' }), 'M / Black');
  assert.equal(composeVariantName({ variant_name: '1 kg (ایک کلو)' }), '1 kg (ایک کلو)');
  assert.equal(composeVariantName({ size: '500g' }), '500g');
  assert.equal(composeVariantName({ variant_name: 'Daal Chana', size: '1 kg' }), 'Daal Chana');
});

test('parseVariantName reads matrix and legacy names, rejects grocery labels', () => {
  assert.deepEqual(parseVariantName('M / Black'), { size: 'M', color: 'Black' });
  assert.deepEqual(parseVariantName('Small (White)'), { size: 'S', color: 'White' });
  assert.deepEqual(parseVariantName('Shade #01 — Ruby Red'), { size: '01', color: 'Ruby Red' });
  assert.deepEqual(parseVariantName('1 kg (ایک کلو)'), { size: '', color: '' });
  assert.deepEqual(parseVariantName('Daal Chana (دال چنا)'), { size: '', color: '' });
});

test('effectiveStock sums variant stocks and ignores stale product stock', () => {
  const p = {
    stock_qty: 999,
    min_stock: 5,
    variants: [
      { variant_name: 'S / Black', stock_qty: 3 },
      { variant_name: 'M / Black', stock_qty: 4 },
      { variant_name: 'L / Black', stock_qty: '2' },
    ],
  };
  assert.equal(variantStockTotal(p.variants), 9);
  assert.equal(effectiveStock(p), 9);
  assert.equal(effectiveStockStatus(p), 'ok');
  assert.equal(effectiveStock({ stock_qty: 7 }), 7);
  assert.equal(effectiveStockStatus({ stock_qty: 0, min_stock: 5 }), 'out');
  assert.equal(
    effectiveStockStatus({ stock_qty: 100, min_stock: 5, variants: [{ stock_qty: 2 }] }),
    'low'
  );
});

test('variantPriceRange falls back to sale_rate per variant', () => {
  const p = {
    sale_rate: 1000,
    variants: [{ price: 1200 }, { price: '' }, { price: 900 }],
  };
  assert.deepEqual(variantPriceRange(p), { min: 900, max: 1200 });
  assert.equal(variantPriceRange({ sale_rate: 5 }), null);
});

test('normalizeVariantInput preserves wholesale/barcode and clamps negatives', () => {
  const v = normalizeVariantInput({
    id: 7,
    variant_name: '',
    size: 'xl',
    color: 'navy blue',
    price: '2500',
    wholesale_price: 2100,
    stock_qty: -3,
    barcode: 'ABC123',
  });
  assert.deepEqual(v, {
    variant_name: 'XL / Navy Blue',
    size: 'XL',
    color: 'Navy Blue',
    price: 2500,
    wholesale_price: 2100,
    stock_qty: 0,
    id: 7,
    barcode: 'ABC123',
  });
});

test('findDuplicateVariantNames catches composed duplicates', () => {
  const dups = findDuplicateVariantNames([
    { size: 'M', color: 'Black' },
    { variant_name: 'm / black' },
    { size: 'L', color: 'Black' },
  ]);
  assert.deepEqual(dups, ['m / black']);
});

test('buildSizeColorVariants cross-products and dedupes against existing', () => {
  const out = buildSizeColorVariants(
    ['S', 'M'],
    ['Black', 'White'],
    [{ variant_name: 'S / Black' }]
  );
  assert.deepEqual(
    out.map((v) => v.variant_name),
    ['S / White', 'M / Black', 'M / White']
  );
});

test('lowStockRows flags per-variant stock even when product total is healthy', () => {
  const rows = lowStockRows([
    {
      id: 1,
      name: 'Kurta',
      min_stock: 5,
      stock_qty: 50,
      variants: [
        { id: 11, variant_name: 'S / Black', stock_qty: 0 },
        { id: 12, variant_name: 'M / Black', stock_qty: 3 },
        { id: 13, variant_name: 'L / Black', stock_qty: 20 },
      ],
    },
    { id: 2, name: 'Sugar', min_stock: 10, stock_qty: 4 },
    { id: 3, name: 'Rice', min_stock: 5, stock_qty: 100 },
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.variant_name || r.product_name, r.stock, r.status]),
    [
      ['S / Black', 0, 'out'],
      ['M / Black', 3, 'low'],
      ['Sugar', 4, 'low'],
    ]
  );
  assert.equal(rows[0].product_total, 23);
  assert.equal(rows[0].size, 'S');
  assert.equal(rows[0].color, 'Black');
});

test('lowStockRows with min_stock 0 still flags out-of-stock variants', () => {
  const rows = lowStockRows([
    { id: 1, name: 'Shoes', min_stock: 0, variants: [{ variant_name: '42 / Brown', stock_qty: 0 }, { variant_name: '43 / Brown', stock_qty: 2 }] },
  ]);
  assert.deepEqual(rows.map((r) => r.variant_name), ['42 / Brown']);
});

test('matrix keys round-trip sizes containing separators', () => {
  const key = matrixKey('xl', 'navy blue');
  assert.deepEqual(parseMatrixKey(key), { size: 'XL', color: 'Navy Blue' });
});

test('sortSizes orders numeric then apparel sizes', () => {
  assert.deepEqual(sortSizes(['L', '38', 'S', '40', 'M', '2XL', 'XS']), [
    '38',
    '40',
    'XS',
    'S',
    'M',
    'L',
    '2XL',
  ]);
});

test('matrixRowsToMap merges case variants and sums stock', () => {
  const { map, sizes, colors } = matrixRowsToMap([
    { size: 'xl', color: 'navy blue', stock_qty: 2 },
    { size: 'XL', color: 'Navy Blue', stock_qty: 3, barcode: 'B1' },
    { size: 'XXL', color: 'Black', stock_qty: 1 },
  ]);
  assert.equal(map[matrixKey('XL', 'Navy Blue')].stock_qty, 5);
  assert.equal(map[matrixKey('XL', 'Navy Blue')].barcode, 'B1');
  assert.deepEqual(sizes, ['XL', '2XL']);
  assert.deepEqual(colors, ['Black', 'Navy Blue']);
});

test('variantsToMatrixCells derives cells from Products-screen variants', () => {
  const cells = variantsToMatrixCells({
    sale_rate: 1000,
    variants: [
      { variant_name: 'M / Black', price: 1200, stock_qty: 4, barcode: 'X1' },
      { variant_name: 'Daal Chana', price: 260, stock_qty: 9 },
      { variant_name: 'Large (White)', price: 1000, stock_qty: 2 },
    ],
  });
  assert.deepEqual(cells, [
    { size: 'M', color: 'Black', stock_qty: 4, additional_price: 200, barcode: 'X1', sku: '' },
    { size: 'L', color: 'White', stock_qty: 2, additional_price: 0, barcode: '', sku: '' },
  ]);
});

test('buildMatrixSaveCells persists explicit zeros and clamps negatives', () => {
  const data = {
    [matrixKey('M', 'Black')]: { stock_qty: '0', additional_price: 0, barcode: '', sku: '' },
    [matrixKey('L', 'Black')]: { stock_qty: -2, additional_price: -50, barcode: '', sku: '' },
    [matrixKey('S', 'White')]: { stock_qty: 5, additional_price: 100, barcode: '', sku: '' },
  };
  const cells = buildMatrixSaveCells(data, 9);
  assert.equal(cells.length, 3);
  const bySize = Object.fromEntries(cells.map((c) => [c.size, c]));
  assert.equal(bySize.M.stock_qty, 0);
  assert.equal(bySize.L.stock_qty, 0);
  assert.equal(bySize.L.additional_price, 0);
  assert.equal(bySize.S.barcode, '9-S-WHI');
  assert.equal(matrixTotal(data), 5);
});

test('effectiveReturnRate spreads line discount over sold qty', () => {
  assert.equal(effectiveReturnRate({ qty: 4, rate: 100, line_discount: 40 }), 90);
  assert.equal(effectiveReturnRate({ qty: 2, rate: 100, amount: 150 }), 75);
  assert.equal(effectiveReturnRate({ qty: 0, rate: 100 }), 100);
});

test('returnLineFromSaleItem keeps variant identity and starts qty at 0', () => {
  const line = returnLineFromSaleItem(
    {
      product_id: 5,
      variant_id: 42,
      variant_name: 'M / Black',
      product_name: 'Kurta',
      qty: 3,
      returned_qty: 1,
      rate: 2000,
      line_discount: 300,
    },
    0
  );
  assert.equal(line.variant_id, 42);
  assert.equal(line.picked_variant_id, 42);
  assert.equal(line.variant_name, 'M / Black');
  assert.equal(line.size, 'M');
  assert.equal(line.color, 'Black');
  assert.equal(line.max_qty, 2);
  assert.equal(line.qty, 0);
  assert.equal(line.refund_rate, 1900);
});
