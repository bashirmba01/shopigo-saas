import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyVariantSale, applyVariantReturn, cartVariantQty, effectiveStock,
  lowStockVariants, resolveCustomKg, weightLineTotal,
} from './variantStock.js';
import { fefoPick, isExpired, normalizeExpiry, addBatch } from './fefo.js';
import { code128Values, code128Pattern, code128Svg } from './code128.js';
import { SAMPLE_PRODUCTS, SAMPLE_CATEGORIES } from '../offline/sampleData.js';

const TODAY = new Date('2026-12-20T10:00:00');

describe('grocery/supermarket weight pricing', () => {
  it('preset weights price correctly at Rs 260/kg', () => {
    assert.equal(weightLineTotal(260, 0.25), 65);
    assert.equal(weightLineTotal(260, 0.5), 130);
    assert.equal(weightLineTotal(260, 1), 260);
    assert.equal(weightLineTotal(260, 5), 1300);
    assert.equal(weightLineTotal(290, 0.125), 36.25);
  });
  it('custom loose entry resolves grams/kg/rupees', () => {
    assert.equal(resolveCustomKg({ grams: 750 }), 0.75);
    assert.equal(resolveCustomKg({ kg: 1.25 }), 1.25);
    assert.equal(resolveCustomKg({ rupees: 150, ratePerKg: 260 }), 0.577);
    assert.equal(weightLineTotal(260, resolveCustomKg({ rupees: 150, ratePerKg: 260 })), 150.02);
  });
});

describe('variant stock sale/return (shoes, garments, daal types)', () => {
  const shoe = {
    id: 'p1', name: 'Loafers', stock_qty: 20, min_stock: 4,
    variants: [
      { id: 'v42', variant_name: '42 (Black)', size: '42', color: 'Black', price: 3900, stock_qty: 6 },
      { id: 'v45', variant_name: '45 (Black)', size: '45', color: 'Black', price: 3900, stock_qty: 1 },
    ],
  };
  it('selling size 42 deducts only size 42 and re-syncs product total', () => {
    const r = applyVariantSale(shoe, 'v42', 2);
    assert.equal(r.ok, true);
    assert.equal(r.variants.find((v) => v.id === 'v42').stock_qty, 4);
    assert.equal(r.variants.find((v) => v.id === 'v45').stock_qty, 1);
    assert.equal(r.stock_qty, 5);
  });
  it('overselling one size is rejected even when product total suffices', () => {
    const r = applyVariantSale(shoe, 'v45', 2);
    assert.equal(r.ok, false);
    assert.match(r.error, /Only 1 available/);
  });
  it('variantless sale of variant product is rejected', () => {
    assert.equal(applyVariantSale(shoe, null, 1).ok, false);
  });
  it('return restores the same variant', () => {
    const sold = applyVariantSale(shoe, 'v42', 2);
    const back = applyVariantReturn({ ...shoe, variants: sold.variants, stock_qty: sold.stock_qty }, 'v42', 1);
    assert.equal(back.variants.find((v) => v.id === 'v42').stock_qty, 5);
    assert.equal(back.stock_qty, 6);
  });
  it('cart aggregate prevents cross-line oversell (weight lines)', () => {
    const cart = [
      { product_id: 'p1', variant_id: 'v42', qty: 0.25, unit_multiplier: 1 },
      { product_id: 'p1', variant_id: 'v42', qty: 5, unit_multiplier: 1 },
      { product_id: 'p1', variant_id: 'v45', qty: 1, unit_multiplier: 1 },
    ];
    assert.equal(cartVariantQty(cart, 'p1', 'v42'), 5.25);
    assert.equal(cartVariantQty(cart, 'p1', 'v45'), 1);
  });
  it('per-variant low stock rows name the variant', () => {
    const rows = lowStockVariants(shoe);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].variant_name, '45 (Black)');
    assert.equal(rows[0].stock_qty, 1);
  });
  it('effective stock uses variant sum when product stock drifted', () => {
    assert.equal(effectiveStock({ ...shoe, stock_qty: 999 }, null), 7);
  });
});

describe('expiry hard-block + FEFO (grocery/cosmetics)', () => {
  const oil = {
    id: 'p2', name: 'Cooking Oil', stock_qty: 30,
    batches: [
      { batch_no: 'OLD', expiry_date: '2026-11-30', qty: 10 },
      { batch_no: 'NEW', expiry_date: '2027-06-30', qty: 20 },
    ],
  };
  it('expired batch is never picked; FEFO picks earliest sellable', () => {
    const r = fefoPick(oil, 5, TODAY);
    assert.equal(r.ok, true);
    assert.equal(r.picks[0].batch_no, 'NEW');
    assert.equal(r.batches.find((b) => b.batch_no === 'NEW').qty, 15);
    assert.equal(r.batches.find((b) => b.batch_no === 'OLD').qty, 10);
  });
  it('sale beyond non-expired stock is blocked', () => {
    const r = fefoPick(oil, 25, TODAY);
    assert.equal(r.ok, false);
    assert.match(r.error, /Only 20 non-expired/);
  });
  it('fully expired product is hard-blocked', () => {
    const dead = { id: 'p3', name: 'Tea', stock_qty: 5, batch_no: 'T1', expiry_date: '2026-01' };
    const r = fefoPick(dead, 1, TODAY);
    assert.equal(r.ok, false);
    assert.match(r.error, /Expired stock blocked/);
  });
  it('YYYY-MM expiry means end of month', () => {
    assert.equal(normalizeExpiry('2026-12'), '2026-12-31');
    assert.equal(isExpired('2026-12', TODAY), false);
    assert.equal(isExpired('2026-11', TODAY), true);
  });
  it('receiving a batch accumulates FEFO stock', () => {
    const p = { id: 'p4', stock_qty: 10, batch_no: 'A', expiry_date: '2027-01-31' };
    const batches = addBatch(p, { batch_no: 'B', expiry_date: '2027-03-31', qty: 5 });
    assert.equal(batches.length, 2);
    const r = fefoPick({ ...p, batches }, 12, TODAY);
    assert.equal(r.picks[0].batch_no, 'A');
    assert.equal(r.picks[0].qty, 10);
    assert.equal(r.picks[1].qty, 2);
  });
});

describe('Code128 barcode labels are real/scannable', () => {
  it('encodes start, data, checksum, stop', () => {
    const vals = code128Values('GAR-003-42');
    assert.equal(vals[0], 104);
    assert.equal(vals[vals.length - 1], 106);
    // checksum: (104 + sum(val_i * i)) % 103
    let sum = 104;
    'GAR-003-42'.split('').forEach((ch, i) => { sum += (ch.charCodeAt(0) - 32) * (i + 1); });
    assert.equal(vals[vals.length - 2], sum % 103);
  });
  it('pattern length = 11 modules per symbol (+13 stop)', () => {
    const vals = code128Values('ABC');
    assert.equal(code128Pattern('ABC').length, (vals.length - 1) * 6 + 7);
  });
  it('svg output contains bars and quiet zones', () => {
    const svg = code128Svg('8900000000433');
    assert.match(svg, /<svg/);
    assert.ok((svg.match(/<rect/g) || []).length > 10);
  });
});

describe('seeded catalogs per business model', () => {
  it('every variant product: variant stock sum equals product stock', () => {
    for (const p of SAMPLE_PRODUCTS) {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        const sum = p.variants.reduce((s, v) => s + v.stock_qty, 0);
        assert.equal(sum, p.stock_qty, `${p.id} variant sum ${sum} != stock ${p.stock_qty}`);
      }
    }
  });
  it('shoes carry size variants 40-45 with per-size stock and barcodes', () => {
    const shoe = SAMPLE_PRODUCTS.find((p) => p.id === 'prd_gar_3');
    assert.deepEqual(shoe.variants.map((v) => v.size), ['40', '41', '42', '43', '44', '45']);
    assert.ok(shoe.variants.every((v) => v.barcode && v.sku));
  });
  it('jeans carry waist variants; garments carry size+color fields', () => {
    const jeans = SAMPLE_PRODUCTS.find((p) => p.id === 'prd_gar_2');
    assert.deepEqual(jeans.variants.map((v) => v.size), ['32', '34', '36', '38']);
    const suit = SAMPLE_PRODUCTS.find((p) => p.id === 'prd_gar_1');
    assert.ok(suit.variants.every((v) => v.size && v.color));
  });
  it('categories exist per pack (grocery, garments incl. Footwear)', () => {
    const packs = new Set(SAMPLE_CATEGORIES.map((c) => c.pack));
    for (const pk of ['grocery', 'garments', 'cosmetics', 'hardware', 'distribution', 'chakki', 'electronics']) {
      assert.ok(packs.has(pk), `missing categories for ${pk}`);
    }
    assert.ok(SAMPLE_CATEGORIES.some((c) => c.name === 'Footwear' && c.pack === 'garments'));
  });
  it('grocery expiry seeds are in the future (sellable demo stock)', () => {
    for (const p of SAMPLE_PRODUCTS.filter((x) => x.pack === 'grocery' && x.expiry_date)) {
      assert.equal(isExpired(p.expiry_date, TODAY), false, `${p.id} expired seed`);
    }
  });
});
