import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  round2,
  computeCartTotals,
  computeSaleTotals,
  computePayments,
  computeTender,
  computeRefund,
  loyaltyReturnAdjustment,
} from './saleMath.mjs';

// Shared Rs vectors: backend/src/sweepSales.test.mjs asserts the SAME
// amounts against saleService.computeSaleTotals / computeReturnRefund
// so POS screen, fallback and backend can never drift apart.

// ---------- Cart totals: line discount -> bill discount -> promo -> tax ----------
test('cart totals: exact paisa math with line+bill discount, promo and 17% tax', () => {
  const t = computeCartTotals(
    [
      { qty: 3, rate: 33.33, lineDisc: 0 },
      { qty: 2, rate: 100, lineDisc: 25 },
    ],
    { discount: 27.5, promoAmount: 24.75, taxRate: 17 }
  );
  assert.equal(t.subtotal, 299.99);
  assert.equal(t.lineDiscTotal, 25);
  assert.equal(t.afterLine, 274.99);
  assert.equal(t.billDisc, 27.5);
  assert.equal(t.promoBase, 247.49);
  assert.equal(t.promoAmt, 24.75);
  assert.equal(t.taxBase, 222.74);
  assert.equal(t.tax, 37.87);
  assert.equal(t.total, 260.61);
});

test('cart totals: bill discount keeps paisa (Rs 10.50 is not rounded to Rs 11)', () => {
  const t = computeCartTotals([{ qty: 1, rate: 100, lineDisc: 0 }], { discount: 10.5 });
  assert.equal(t.billDisc, 10.5);
  assert.equal(t.total, 89.5);
});

test('cart totals: discount capped at subtotal, total never negative', () => {
  const t = computeCartTotals([{ qty: 1, rate: 500, lineDisc: 0 }], { discount: 600, taxRate: 17 });
  assert.equal(t.billDisc, 500);
  assert.equal(t.taxBase, 0);
  assert.equal(t.tax, 0);
  assert.equal(t.total, 0);
});

test('cart totals: line discount capped at its line total', () => {
  const t = computeCartTotals([{ qty: 2, rate: 100, lineDisc: 250 }], {});
  assert.equal(t.lineDiscTotal, 200);
  assert.equal(t.total, 0);
});

test('cart totals: float traps stay exact (3 x 19.99 = 59.97)', () => {
  const t = computeCartTotals([{ qty: 3, rate: 19.99, lineDisc: 0 }], {});
  assert.equal(t.subtotal, 59.97);
  assert.equal(t.total, 59.97);
});

test('cart totals: loyalty uses settings point value and whole points', () => {
  // Point value Rs 2, 40 points on a Rs 100 base -> Rs 80 off.
  const a = computeCartTotals([{ qty: 1, rate: 100, lineDisc: 0 }], {
    redeemPoints: true, customerPoints: 40, pointValue: 2,
  });
  assert.equal(a.loyaltyPointsUsed, 40);
  assert.equal(a.loyaltyDisc, 80);
  assert.equal(a.total, 20);
  // Point value Rs 10, base Rs 95, 20 points -> only 9 whole points fit.
  const b = computeCartTotals([{ qty: 1, rate: 95, lineDisc: 0 }], {
    redeemPoints: true, customerPoints: 20, pointValue: 10,
  });
  assert.equal(b.loyaltyPointsUsed, 9);
  assert.equal(b.loyaltyDisc, 90);
  assert.equal(b.total, 5);
});

// ---------- Sale totals from items (fallback recompute) ----------
test('sale totals: line discount actually reduces the total', () => {
  const t = computeSaleTotals([{ qty: 2, rate: 100, line_discount: 30 }], { discount: 10, tax: 8.5 });
  assert.equal(t.subtotal, 200);
  assert.equal(t.lineDiscountTotal, 30);
  assert.equal(t.afterLine, 170);
  assert.equal(t.discount, 10);
  assert.equal(t.total, 168.5);
});

test('sale totals: promo and loyalty capped at remaining base', () => {
  const t = computeSaleTotals([{ qty: 1, rate: 100, line_discount: 0 }], {
    discount: 60, promoDiscount: 50, loyaltyDiscount: 30, tax: 0,
  });
  assert.equal(t.discount, 60);
  assert.equal(t.promoDiscount, 40);
  assert.equal(t.loyaltyDiscount, 0);
  assert.equal(t.total, 0);
});

test('sale totals: zero/negative qty and negative rate are rejected', () => {
  assert.throws(() => computeSaleTotals([{ qty: 0, rate: 100 }], {}), /qty > 0/);
  assert.throws(() => computeSaleTotals([{ qty: -2, rate: 100 }], {}), /qty > 0/);
  assert.throws(() => computeSaleTotals([{ qty: 1, rate: -5 }], {}), /rate >= 0/);
  assert.throws(() => computeSaleTotals([], {}), /At least one item/);
});

// ---------- Tender / change / khata / split ----------
test('tender: cash overpay returns exact change', () => {
  const r = computeTender({ total: 260.61, payMethod: 'cash', tendered: 500, cartCount: 2 });
  assert.equal(r.paidAmount, 260.61);
  assert.equal(r.change, 239.39);
  assert.equal(r.dueAmount, 0);
  assert.equal(r.canComplete, true);
});

test('tender: card overpay never produces change', () => {
  const r = computeTender({ total: 260.61, payMethod: 'card', tendered: 500, cartCount: 2 });
  assert.equal(r.paidAmount, 260.61);
  assert.equal(r.change, 0);
  assert.equal(r.dueAmount, 0);
});

test('tender: credit is fully due and needs a customer', () => {
  const noCust = computeTender({ total: 1000, payMethod: 'credit', tendered: 500, cartCount: 1, hasCustomer: false });
  assert.equal(noCust.paidAmount, 0);
  assert.equal(noCust.dueAmount, 1000);
  assert.equal(noCust.canComplete, false);
  const withCust = computeTender({ total: 1000, payMethod: 'credit', tendered: 500, cartCount: 1, hasCustomer: true });
  assert.equal(withCust.canComplete, true);
  assert.equal(withCust.change, 0);
});

test('tender: partial cash becomes khata only with explicit choice + customer', () => {
  const r = computeTender({ total: 260.61, payMethod: 'cash', tendered: 100, cartCount: 1, hasCustomer: true, khataRemainder: true });
  assert.equal(r.paidAmount, 100);
  assert.equal(r.dueAmount, 160.61);
  assert.equal(r.canComplete, true);
  const noChoice = computeTender({ total: 260.61, payMethod: 'cash', tendered: 100, cartCount: 1, hasCustomer: true, khataRemainder: false });
  assert.equal(noChoice.canComplete, false);
  const noCust = computeTender({ total: 260.61, payMethod: 'cash', tendered: 100, cartCount: 1, hasCustomer: false, khataRemainder: true });
  assert.equal(noCust.canComplete, false);
});

test('tender: split must sum to the total within 0.01 (backend tolerance)', () => {
  const ok = computeTender({
    total: 260.61, payMethod: 'split', cartCount: 1, hasCustomer: true,
    splitRows: [{ method: 'cash', amount: 200 }, { method: 'credit', amount: 60.61 }],
  });
  assert.equal(ok.splitSum, 260.61);
  assert.equal(ok.paidAmount, 200);
  assert.equal(ok.dueAmount, 60.61);
  assert.equal(ok.canComplete, true);
  const off = computeTender({
    total: 260.61, payMethod: 'split', cartCount: 1, hasCustomer: true,
    splitRows: [{ method: 'cash', amount: 200 }, { method: 'credit', amount: 60.66 }],
  });
  assert.equal(off.canComplete, false);
  const creditNoCust = computeTender({
    total: 260.61, payMethod: 'split', cartCount: 1, hasCustomer: false,
    splitRows: [{ method: 'cash', amount: 200 }, { method: 'credit', amount: 60.61 }],
  });
  assert.equal(creditNoCust.canComplete, false);
});

test('tender: placing blocks completion (duplicate-submit guard)', () => {
  const r = computeTender({ total: 100, payMethod: 'cash', tendered: 100, cartCount: 1, placing: true });
  assert.equal(r.canComplete, false);
});

// ---------- Payments (fallback mirror of backend money.js) ----------
test('payments: split mismatch and orphan due are rejected', () => {
  assert.throws(
    () => computePayments({ total: 100, paymentMethod: 'split', split: [{ method: 'cash', amount: 90 }], hasCustomer: true }),
    /must equal the sale total/
  );
  assert.throws(
    () => computePayments({ total: 100, paymentMethod: 'credit', hasCustomer: false }),
    /customer is required/
  );
  assert.throws(
    () => computePayments({ total: 100, paymentMethod: 'cash', paidAmountInput: 40, hasCustomer: false }),
    /customer is required/
  );
});

test('payments: paid is capped at total, khata alias works, credit leg recorded', () => {
  const over = computePayments({ total: 100, paymentMethod: 'cash', paidAmountInput: 150, hasCustomer: false });
  assert.equal(over.paidAmount, 100);
  assert.equal(over.dueAmount, 0);
  const khata = computePayments({ total: 100, paymentMethod: 'khata', hasCustomer: true });
  assert.equal(khata.paidAmount, 0);
  assert.equal(khata.dueAmount, 100);
  assert.deepEqual(khata.payments, [{ method: 'credit', amount: 100 }]);
  const partial = computePayments({ total: 100, paymentMethod: 'cash', paidAmountInput: 40, hasCustomer: true });
  assert.deepEqual(partial.payments, [
    { method: 'cash', amount: 40 },
    { method: 'credit', amount: 60 },
  ]);
});

// ---------- Returns: proportional net refund, khata-first settlement ----------
const SALE = {
  total: 207,
  due_amount: 0,
  returned_total: 0,
  items: [
    { product_id: 1, qty: 2, rate: 100, line_discount: 20, returned_qty: 0 },
    { product_id: 2, qty: 1, rate: 50, line_discount: 0, returned_qty: 0 },
  ],
};

test('refund: partial return refunds net paid value, not gross rate', () => {
  // afterLine 230, total 207 -> factor 0.9. Line1 unit net Rs 90 -> Rs 81.
  const r = computeRefund({ sale: SALE, requests: [{ line_index: 0, qty: 1 }] });
  assert.equal(r.refundTotal, 81);
  assert.equal(r.cashPart, 81);
  assert.equal(r.khataPart, 0);
  assert.equal(r.allReturned, false);
  const r2 = computeRefund({ sale: SALE, requests: [{ line_index: 1, qty: 1 }] });
  assert.equal(r2.refundTotal, 45);
});

test('refund: full return refunds the exact sale total', () => {
  const r = computeRefund({ sale: SALE, requests: [{ line_index: 0, qty: 2 }, { line_index: 1, qty: 1 }] });
  assert.equal(r.refundTotal, 207);
  assert.equal(r.allReturned, true);
  assert.equal(round2(r.lines.reduce((s, l) => s + l.amount, 0)), 207);
});

test('refund: partial then remainder still sums to the exact total', () => {
  const first = computeRefund({ sale: SALE, requests: [{ line_index: 0, qty: 1 }] });
  assert.equal(first.refundTotal, 81);
  const saleAfter = {
    ...SALE,
    returned_total: 81,
    items: SALE.items.map((it, i) => (i === 0 ? { ...it, returned_qty: 1 } : it)),
  };
  const rest = computeRefund({ sale: saleAfter, requests: [{ line_index: 0, qty: 1 }, { line_index: 1, qty: 1 }] });
  assert.equal(rest.refundTotal, 126);
  assert.equal(rest.allReturned, true);
  assert.equal(first.refundTotal + rest.refundTotal, 207);
});

test('refund: tax reverses proportionally (17% tax-inclusive refund)', () => {
  const sale = { total: 234, due_amount: 0, returned_total: 0, items: [{ product_id: 1, qty: 2, rate: 100, line_discount: 0, returned_qty: 0 }] };
  const r = computeRefund({ sale, requests: [{ line_index: 0, qty: 1 }] });
  assert.equal(r.refundTotal, 117);
});

test('refund: over-return quantity is capped at sold minus already returned', () => {
  const r = computeRefund({ sale: SALE, requests: [{ line_index: 0, qty: 5 }] });
  assert.equal(r.lines[0].qty, 2);
  const done = computeRefund({
    sale: { ...SALE, items: SALE.items.map((it) => ({ ...it, returned_qty: it.qty })) },
    requests: [{ line_index: 0, qty: 1 }],
  });
  assert.equal(done.lines.length, 0);
  assert.equal(done.refundTotal, 0);
});

test('refund: cash refund settles outstanding khata before handing back cash', () => {
  const sale = { total: 1000, due_amount: 600, returned_total: 0, items: [{ product_id: 1, qty: 10, rate: 100, line_discount: 0, returned_qty: 0 }] };
  const r500 = computeRefund({ sale, requests: [{ line_index: 0, qty: 5 }], hasCustomer: true, refundMethod: 'cash' });
  assert.equal(r500.refundTotal, 500);
  assert.equal(r500.khataPart, 500);
  assert.equal(r500.cashPart, 0);
  const r700 = computeRefund({ sale, requests: [{ line_index: 0, qty: 7 }], hasCustomer: true, refundMethod: 'cash' });
  assert.equal(r700.khataPart, 600);
  assert.equal(r700.cashPart, 100);
});

test('refund: khata_credit puts the whole refund on khata (advance credit allowed)', () => {
  const sale = { total: 1000, due_amount: 600, returned_total: 0, items: [{ product_id: 1, qty: 10, rate: 100, line_discount: 0, returned_qty: 0 }] };
  const r = computeRefund({ sale, requests: [{ line_index: 0, qty: 7 }], hasCustomer: true, refundMethod: 'khata_credit' });
  assert.equal(r.khataPart, 700);
  assert.equal(r.cashPart, 0);
  assert.equal(r.effectiveMethod, 'khata_credit');
  // Walk-in cannot take khata credit — falls back to cash.
  const w = computeRefund({ sale, requests: [{ line_index: 0, qty: 7 }], hasCustomer: false, refundMethod: 'khata_credit' });
  assert.equal(w.effectiveMethod, 'cash');
});

test('refund: prior khata refunds reduce the outstanding due for the next return', () => {
  const sale = { total: 1000, due_amount: 600, returned_total: 500, items: [{ product_id: 1, qty: 10, rate: 100, line_discount: 0, returned_qty: 5 }] };
  const r = computeRefund({ sale, requests: [{ line_index: 0, qty: 2 }], priorKhataPart: 500, hasCustomer: true, refundMethod: 'cash' });
  assert.equal(r.outstandingDue, 100);
  assert.equal(r.khataPart, 100);
  assert.equal(r.cashPart, 100);
});

test('refund: damaged condition is carried through (no restock decision upstream)', () => {
  const r = computeRefund({ sale: SALE, requests: [{ line_index: 0, qty: 1, condition: 'damaged' }] });
  assert.equal(r.lines[0].condition, 'damaged');
  assert.equal(r.refundTotal, 81);
});

// ---------- Loyalty reversal on returns ----------
test('loyalty return adjustment: cumulative rounding stays exact across partials', () => {
  const a = loyaltyReturnAdjustment({ total: 1000, refundTotal: 250, cumRefundBefore: 0, accruedPoints: 10, redeemedPoints: 5 });
  assert.deepEqual(a, { deduct: 3, restore: 1 });
  const b = loyaltyReturnAdjustment({ total: 1000, refundTotal: 250, cumRefundBefore: 250, accruedPoints: 10, redeemedPoints: 5 });
  assert.deepEqual(b, { deduct: 2, restore: 2 });
  const c = loyaltyReturnAdjustment({ total: 1000, refundTotal: 500, cumRefundBefore: 500, accruedPoints: 10, redeemedPoints: 5 });
  assert.deepEqual(c, { deduct: 5, restore: 2 });
  assert.equal(a.deduct + b.deduct + c.deduct, 10);
  assert.equal(a.restore + b.restore + c.restore, 5);
});
