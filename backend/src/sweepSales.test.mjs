import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSale, computeSaleTotals, computeReturnRefund, loyaltyReturnAdjustment } from './saleService.js';

// Shared Rs vectors: frontend/src/utils/sweepSales.test.mjs asserts the
// SAME amounts against saleMath.mjs so backend, POS screen and the SaaS
// fallback can never drift apart.

// Minimal pg-client mock: dispatches on SQL text (same pattern as
// backend/test/saleService.test.js).
function mockClient({ settings = {}, product, products, customer } = {}) {
  const productRows = products || (product ? { [product.id]: product } : {});
  return {
    async query(sql, params = []) {
      const s = String(sql);
      if (s.includes('FROM settings')) {
        const key = params[1];
        return { rows: settings[key] !== undefined ? [{ value: settings[key] }] : [] };
      }
      if (s.includes('FROM products')) {
        const p = productRows[params[1]];
        return { rows: p ? [p] : [] };
      }
      if (s.includes('FROM product_batches')) return { rows: [{ c: 0, q: 0 }] };
      if (s.includes('FROM customers')) return { rows: customer ? [customer] : [] };
      if (s.includes('FROM sale_items')) return { rows: [] };
      return { rows: [] };
    },
  };
}

const PRODUCT = { id: 1, name: 'Test Item', stock_qty: 100, sale_rate: 100, is_active: true };
const CUSTOMER = { id: 7, name: 'Khata Customer', credit_limit: 100000, balance: 0, loyalty_points: 20, is_active: true };

// ---------- Pure totals (shared vectors) ----------
test('totals: exact paisa math with line+bill discount, promo and tax amount', () => {
  const t = computeSaleTotals(
    [
      { qty: 3, rate: 33.33, line_discount: 0 },
      { qty: 2, rate: 100, line_discount: 25 },
    ],
    { discount: 27.5, promoDiscount: 24.75, tax: 37.87 }
  );
  assert.equal(t.subtotal, 299.99);
  assert.equal(t.lineDiscountTotal, 25);
  assert.equal(t.afterLine, 274.99);
  assert.equal(t.discount, 27.5);
  assert.equal(t.promoDiscount, 24.75);
  assert.equal(t.total, 260.61);
});

test('totals: discount capped at afterLine, promo/loyalty capped at remainder', () => {
  const t = computeSaleTotals([{ qty: 1, rate: 100, line_discount: 0 }], {
    discount: 60, promoDiscount: 50, loyaltyDiscount: 30, tax: 0,
  });
  assert.equal(t.discount, 60);
  assert.equal(t.promoDiscount, 40);
  assert.equal(t.loyaltyDiscount, 0);
  assert.equal(t.total, 0);
  const over = computeSaleTotals([{ qty: 1, rate: 500 }], { discount: 600 });
  assert.equal(over.discount, 500);
  assert.equal(over.total, 0);
});

// ---------- prepareSale: totals, rounding, change ----------
test('prepareSale: bill discount keeps paisa and is capped (Rs 10.50, not Rs 11)', async () => {
  const client = mockClient({ product: PRODUCT });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 100 }],
    discount: 10.5,
    payment_method: 'cash',
    tendered: 100,
    actor_role: 'admin',
  });
  assert.equal(prep.discount, 10.5);
  assert.equal(prep.total, 89.5);
  assert.equal(prep.change, 10.5);
  assert.equal(prep.paidAmount, 89.5);
  assert.equal(prep.dueAmount, 0);
});

test('prepareSale: discount above subtotal is capped, stored discount agrees with total', async () => {
  const client = mockClient({ product: { ...PRODUCT, sale_rate: 500 } });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 500 }],
    discount: 600,
    payment_method: 'cash',
    tendered: 0,
    actor_role: 'admin',
  });
  assert.equal(prep.discount, 500);
  assert.equal(prep.total, 0);
  assert.equal(prep.paidAmount, 0);
  assert.equal(prep.dueAmount, 0);
});

test('prepareSale: line discount + tax produce exact total and change', async () => {
  const client = mockClient({ product: PRODUCT });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 2, rate: 100, line_discount: 30 }],
    discount: 10,
    tax: 8.5,
    payment_method: 'cash',
    tendered: 200,
    actor_role: 'admin',
  });
  assert.equal(prep.subtotal, 200);
  assert.equal(prep.lineDiscountTotal, 30);
  assert.equal(prep.total, 168.5);
  assert.equal(prep.change, 31.5);
  assert.equal(prep.validated[0].total, 200);
  assert.equal(prep.validated[0].line_discount, 30);
});

test('prepareSale: float trap 3 x 33.33 = 99.99, change Rs 0.01 on Rs 100', async () => {
  const client = mockClient({ product: { ...PRODUCT, sale_rate: 33.33 } });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 3, rate: 33.33 }],
    payment_method: 'cash',
    tendered: 100,
    actor_role: 'admin',
  });
  assert.equal(prep.subtotal, 99.99);
  assert.equal(prep.total, 99.99);
  assert.equal(prep.change, 0.01);
});

test('prepareSale: card overpay never produces change', async () => {
  const client = mockClient({ product: PRODUCT });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 100 }],
    payment_method: 'card',
    tendered: 500,
    actor_role: 'admin',
  });
  assert.equal(prep.change, 0);
  assert.equal(prep.paidAmount, 100);
  assert.equal(prep.dueAmount, 0);
});

test('prepareSale: negative tendered is rejected', async () => {
  const client = mockClient({ product: PRODUCT });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 100 }],
      payment_method: 'cash',
      tendered: -50,
      actor_role: 'admin',
    }),
    /tendered must be a number >= 0/
  );
});

test('prepareSale: zero/negative qty and negative rate are rejected', async () => {
  const client = mockClient({ product: PRODUCT });
  await assert.rejects(
    prepareSale(client, 1, { items: [{ product_id: 1, qty: 0, rate: 100 }], actor_role: 'admin' }),
    /qty > 0/
  );
  await assert.rejects(
    prepareSale(client, 1, { items: [{ product_id: 1, qty: -1, rate: 100 }], actor_role: 'admin' }),
    /qty > 0/
  );
  await assert.rejects(
    prepareSale(client, 1, { items: [{ product_id: 1, qty: 1, rate: -5 }], actor_role: 'admin' }),
    /qty > 0 and rate >= 0/
  );
});

// ---------- prepareSale: aggregate stock across duplicate lines ----------
test('prepareSale: duplicate lines are stock-checked in aggregate (8 + 8 > 10)', async () => {
  const client = mockClient({ product: { ...PRODUCT, stock_qty: 10 } });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [
        { product_id: 1, qty: 8, rate: 100 },
        { product_id: 1, qty: 8, rate: 100 },
      ],
      payment_method: 'cash',
      tendered: 1600,
      actor_role: 'admin',
    }),
    /Insufficient stock.*requested 16, available 10/
  );
  const prep = await prepareSale(client, 1, {
    items: [
      { product_id: 1, qty: 4, rate: 100 },
      { product_id: 1, qty: 6, rate: 100 },
    ],
    payment_method: 'cash',
    tendered: 1000,
    actor_role: 'admin',
  });
  assert.equal(prep.total, 1000);
});

// ---------- prepareSale: khata / split ----------
test('prepareSale: partial cash records cash + credit legs with exact due', async () => {
  const client = mockClient({ product: PRODUCT, customer: CUSTOMER });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 2, rate: 100 }],
    payment_method: 'cash',
    paid_amount: 150,
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.paidAmount, 150);
  assert.equal(prep.dueAmount, 50);
  assert.deepEqual(prep.payments, [
    { method: 'cash', amount: 150 },
    { method: 'credit', amount: 50 },
  ]);
});

test('prepareSale: split off by Rs 0.05 is rejected (tolerance 0.01)', async () => {
  const client = mockClient({ product: PRODUCT, customer: CUSTOMER });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 100 }],
      payment_method: 'split',
      split: [
        { method: 'cash', amount: 60 },
        { method: 'credit', amount: 40.05 },
      ],
      customer_id: 7,
      actor_role: 'admin',
    }),
    /must equal the sale total/
  );
});

test('prepareSale: credit sale without customer is rejected', async () => {
  const client = mockClient({ product: PRODUCT });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 100 }],
      payment_method: 'credit',
      actor_role: 'admin',
    }),
    /customer is required/
  );
});

// ---------- prepareSale: loyalty ----------
test('prepareSale: loyalty redemption consumes whole points matching the discount', async () => {
  // Point value Rs 10, base Rs 95, customer asks to redeem 20 points:
  // only 9 whole points fit -> Rs 90 off, Rs 5 total.
  const client = mockClient({
    settings: { loyalty_point_value: '10' },
    product: { ...PRODUCT, sale_rate: 95 },
    customer: CUSTOMER,
  });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 95 }],
    loyalty_points_redeemed: 20,
    payment_method: 'cash',
    tendered: 5,
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.loyaltyDiscount, 90);
  assert.equal(prep.loyaltyPointsRedeemed, 9);
  assert.equal(prep.total, 5);
});

test('prepareSale: loyalty OFF -> redemption ignored, full total charged', async () => {
  // Same vector as above but the programme is off: the requested
  // redemption must not discount the bill or consume points.
  const client = mockClient({
    settings: { loyalty_enabled: 'false', loyalty_point_value: '10' },
    product: { ...PRODUCT, sale_rate: 95 },
    customer: CUSTOMER,
  });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 95 }],
    loyalty_points_redeemed: 20,
    payment_method: 'cash',
    tendered: 95,
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.loyaltyDiscount, 0);
  assert.equal(prep.loyaltyPointsRedeemed, 0);
  assert.equal(prep.total, 95);
});

test('prepareSale: loyalty OFF via raw off-values also ignored', async () => {
  for (const off of ['0', 'off', 'no']) {
    const client = mockClient({
      settings: { loyalty_enabled: off, loyalty_point_value: '10' },
      product: { ...PRODUCT, sale_rate: 95 },
      customer: CUSTOMER,
    });
    const prep = await prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 95 }],
      loyalty_points_redeemed: 20,
      payment_method: 'cash',
      tendered: 95,
      customer_id: 7,
      actor_role: 'admin',
    });
    assert.equal(prep.loyaltyPointsRedeemed, 0, `off value: ${off}`);
    assert.equal(prep.total, 95, `off value: ${off}`);
  }
});

// ---------- Returns (shared vectors) ----------
const SALE = {
  total: 207,
  due_amount: 0,
  returned_total: 0,
  items: [
    { product_id: 1, qty: 2, rate: 100, line_discount: 20, returned_qty: 0 },
    { product_id: 2, qty: 1, rate: 50, line_discount: 0, returned_qty: 0 },
  ],
};

test('refund: partial return refunds net paid value (Rs 81, not gross Rs 100)', () => {
  const r = computeReturnRefund({ sale: SALE, requests: [{ line_index: 0, qty: 1 }] });
  assert.equal(r.refundTotal, 81);
  assert.equal(r.cashPart, 81);
  assert.equal(r.khataPart, 0);
});

test('refund: full return refunds the exact sale total Rs 207', () => {
  const r = computeReturnRefund({ sale: SALE, requests: [{ line_index: 0, qty: 2 }, { line_index: 1, qty: 1 }] });
  assert.equal(r.refundTotal, 207);
  assert.equal(r.allReturned, true);
});

test('refund: partial then remainder sums to the exact total', () => {
  const saleAfter = {
    ...SALE,
    returned_total: 81,
    items: SALE.items.map((it, i) => (i === 0 ? { ...it, returned_qty: 1 } : it)),
  };
  const rest = computeReturnRefund({ sale: saleAfter, requests: [{ line_index: 0, qty: 1 }, { line_index: 1, qty: 1 }] });
  assert.equal(rest.refundTotal, 126);
  assert.equal(81 + rest.refundTotal, 207);
});

test('refund: cash refund settles outstanding khata before cash (Rs 700 -> 600 khata + 100 cash)', () => {
  const sale = { total: 1000, due_amount: 600, returned_total: 0, items: [{ product_id: 1, qty: 10, rate: 100, line_discount: 0, returned_qty: 0 }] };
  const r = computeReturnRefund({ sale, requests: [{ line_index: 0, qty: 7 }], hasCustomer: true, refundMethod: 'cash' });
  assert.equal(r.refundTotal, 700);
  assert.equal(r.khataPart, 600);
  assert.equal(r.cashPart, 100);
  const k = computeReturnRefund({ sale, requests: [{ line_index: 0, qty: 7 }], hasCustomer: true, refundMethod: 'khata_credit' });
  assert.equal(k.khataPart, 700);
  assert.equal(k.cashPart, 0);
});

test('refund: over-return capped; fully returned sale yields no lines', () => {
  const r = computeReturnRefund({ sale: SALE, requests: [{ line_index: 0, qty: 5 }] });
  assert.equal(r.lines[0].qty, 2);
  const done = computeReturnRefund({
    sale: { ...SALE, items: SALE.items.map((it) => ({ ...it, returned_qty: it.qty })) },
    requests: [{ line_index: 0, qty: 1 }],
  });
  assert.equal(done.lines.length, 0);
});

test('loyalty return adjustment: cumulative rounding stays exact', () => {
  const a = loyaltyReturnAdjustment({ total: 1000, refundTotal: 250, cumRefundBefore: 0, accruedPoints: 10, redeemedPoints: 5 });
  assert.deepEqual(a, { deduct: 3, restore: 1 });
  const b = loyaltyReturnAdjustment({ total: 1000, refundTotal: 750, cumRefundBefore: 250, accruedPoints: 10, redeemedPoints: 5 });
  assert.deepEqual(b, { deduct: 7, restore: 4 });
});

test('refund: payload without line_index/name matches by product+variant (retest regression)', () => {
  // Exact pre-fix Sales.jsx submit shape: no line_index, no name.
  // Daal 0.5kg variant Rs 130 and Sugar Rs 145 must refund in full.
  const daal = computeReturnRefund({
    sale: { total: 130, due_amount: 0, returned_total: 0, items: [
      { product_id: 'p_daal', variant_id: 'v_daal_500g', name: 'Pulses & Daal Collection', qty: 0.5, rate: 260, line_discount: 0, returned_qty: 0 },
    ] },
    requests: [{ product_id: 'p_daal', variant_id: 'v_daal_500g', variant_name: '500g', qty: 0.5, rate: 260, condition: 'good', serial_no: '' }],
  });
  assert.equal(daal.lines.length, 1);
  assert.equal(daal.refundTotal, 130);
  const sugar = computeReturnRefund({
    sale: { total: 145, due_amount: 0, returned_total: 0, items: [
      { product_id: 'p_sugar', variant_id: null, name: 'Sugar', qty: 1, rate: 145, line_discount: 0, returned_qty: 0 },
    ] },
    requests: [{ product_id: 'p_sugar', variant_id: null, variant_name: '', qty: 1, rate: 145, condition: 'good', serial_no: '' }],
  });
  assert.equal(sugar.lines.length, 1);
  assert.equal(sugar.refundTotal, 145);
});

test('refund: duplicate product lines consume distinct requests', () => {
  const sale = { total: 300, due_amount: 0, returned_total: 0, items: [
    { product_id: 'p_tea', variant_id: null, name: 'Tea', qty: 1, rate: 100, line_discount: 0, returned_qty: 0 },
    { product_id: 'p_tea', variant_id: null, name: 'Tea', qty: 1, rate: 200, line_discount: 0, returned_qty: 0 },
  ] };
  const one = computeReturnRefund({ sale, requests: [{ product_id: 'p_tea', qty: 1 }] });
  assert.equal(one.lines.length, 1);
  assert.equal(one.lines[0].index, 0);
  const both = computeReturnRefund({ sale, requests: [{ product_id: 'p_tea', qty: 1 }, { product_id: 'p_tea', qty: 1 }] });
  assert.equal(both.lines.length, 2);
  assert.equal(both.refundTotal, 300);
});
