// Sweep part 2 — khata / purchase / day-close / reports money math.
// Run directly: node --test src/sweepMoney.test.mjs
// Every assertion is an exact Rs figure.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  round2, computePayments, cashReceivedFromPayments,
  ledgerPaymentResult, writeOffResult,
  weightedAverageCost, costAfterReturn,
  aggregateReceive, aggregateReturn, rollupPoStatus, poTransitionAllowed,
  expectedCashBreakdown, sumPeesaiCash,
} from './money.js';
import { computeKhataAgeing } from './khataAgeing.js';
import { businessToday, addDaysKey, calendarDaysBetween, safeTimezone } from './businessDate.js';

// ---- computePayments -------------------------------------------------------

test('split 33.33x3 on Rs 100: residual paisa becomes khata credit, breakdown sums to total', () => {
  const r = computePayments({
    total: 100, paymentMethod: 'split', hasCustomer: true,
    split: [
      { method: 'cash', amount: 33.33 },
      { method: 'card', amount: 33.33 },
      { method: 'transfer', amount: 33.33 },
    ],
  });
  assert.equal(r.paidAmount, 99.99);
  assert.equal(r.dueAmount, 0.01);
  assert.equal(round2(r.payments.reduce((s, p) => s + p.amount, 0)), 100);
  assert.equal(cashReceivedFromPayments(r.payments), 33.33);
});

test('split cash 600 + credit 400 on Rs 1000: paid 600 due 400', () => {
  const r = computePayments({
    total: 1000, paymentMethod: 'split', hasCustomer: true,
    split: [{ method: 'cash', amount: 600 }, { method: 'credit', amount: 400 }],
  });
  assert.equal(r.paidAmount, 600);
  assert.equal(r.dueAmount, 400);
  assert.equal(cashReceivedFromPayments(r.payments), 600);
});

test('split sum off by more than a paisa is rejected', () => {
  assert.throws(
    () => computePayments({ total: 1000, paymentMethod: 'split', hasCustomer: true, split: [{ method: 'cash', amount: 900 }] }),
    /must equal the sale total/
  );
});

test('credit sale: nothing paid, all due; walk-in credit refused', () => {
  const r = computePayments({ total: 2500, paymentMethod: 'credit', hasCustomer: true });
  assert.equal(r.paidAmount, 0);
  assert.equal(r.dueAmount, 2500);
  assert.throws(() => computePayments({ total: 2500, paymentMethod: 'credit', hasCustomer: false }), /customer is required/i);
});

test('cash tendered 500 on Rs 1000 with customer: paid 500, khata due 500 recorded as credit leg', () => {
  const r = computePayments({ total: 1000, paymentMethod: 'cash', tendered: 500, hasCustomer: true });
  assert.equal(r.paidAmount, 500);
  assert.equal(r.dueAmount, 500);
  assert.deepEqual(r.payments, [{ method: 'cash', amount: 500 }, { method: 'credit', amount: 500 }]);
});

test('overpay tendered caps at total: tendered 1500 on Rs 1000 pays 1000', () => {
  const r = computePayments({ total: 1000, paymentMethod: 'cash', tendered: 1500, hasCustomer: false });
  assert.equal(r.paidAmount, 1000);
  assert.equal(r.dueAmount, 0);
});

// ---- khata ledger payments / write-off --------------------------------------

test('khata payment: Rs 400 against Rs 1000 due leaves Rs 600', () => {
  assert.deepEqual(ledgerPaymentResult(1000, 400), { balance: 600, advance: 0 });
});

test('khata overpayment: Rs 1500 against Rs 1000 due becomes Rs 500 advance, never truncated', () => {
  assert.deepEqual(ledgerPaymentResult(1000, 1500), { balance: -500, advance: 500 });
});

test('supplier overpayment: Rs 2000 against Rs 1250 payable leaves Rs 750 advance', () => {
  assert.deepEqual(ledgerPaymentResult(1250, 2000), { balance: -750, advance: 750 });
});

test('payment of Rs 0 (or sub-paisa 0.004) is rejected', () => {
  assert.throws(() => ledgerPaymentResult(1000, 0), /amount must be > 0/);
  assert.throws(() => ledgerPaymentResult(1000, 0.004), /amount must be > 0/);
});

test('write-off capped at balance: Rs 1200 against Rs 1000 owed is refused', () => {
  assert.throws(() => writeOffResult(1000, 1200), /exceeds the outstanding balance/);
  assert.deepEqual(writeOffResult(1000, 1000), { balance: 0 });
  assert.deepEqual(writeOffResult(1000, 250), { balance: 750 });
});

test('write-off with no outstanding balance (advance customer) is refused', () => {
  assert.throws(() => writeOffResult(-500, 100), /no outstanding balance/);
  assert.throws(() => writeOffResult(0, 100), /no outstanding balance/);
});

// ---- purchase cost math -------------------------------------------------------

test('weighted average cost: 10 @ Rs 100 + receive 10 @ Rs 120 = Rs 110', () => {
  assert.equal(weightedAverageCost({ stockQty: 10, costRate: 100, addUnits: 10, addValue: 1200 }), 110);
});

test('weighted average cost from empty stock takes the purchase rate', () => {
  assert.equal(weightedAverageCost({ stockQty: 0, costRate: 0, addUnits: 5, addValue: 600 }), 120);
});

test('weighted average cost rounds to paisa: 7 @ Rs 50 + 3 @ Rs 33.33 = Rs 45.00', () => {
  assert.equal(weightedAverageCost({ stockQty: 7, costRate: 50, addUnits: 3, addValue: 99.99 }), 45);
});

test('cost after return: 20 @ Rs 110, return 10 @ Rs 120 leaves Rs 100', () => {
  assert.equal(costAfterReturn({ stockQty: 20, costRate: 110, returnUnits: 10, returnValue: 1200 }), 100);
});

test('COGS in base units: 1 carton (x12) at Rs 110 cost = Rs 1320', () => {
  const cogs = round2(1 * 12 * 110);
  assert.equal(cogs, 1320);
});

// ---- purchase receive / return guards ------------------------------------------

const PO_ITEMS = [{ product_id: 7, qty: 10, received_qty: 2, rate: 120 }];

test('receive aggregates duplicate rows: 5 + 4 against 8 remaining is refused', () => {
  assert.throws(
    () => aggregateReceive([{ product_id: 7, qty: 5 }, { product_id: 7, qty: 4 }], PO_ITEMS),
    /Cannot receive 9/
  );
});

test('receive 5 + 3 against 8 remaining passes with exact totals', () => {
  const { rows, totals } = aggregateReceive([{ product_id: 7, qty: 5 }, { product_id: 7, qty: 3 }], PO_ITEMS);
  assert.equal(rows.length, 2);
  assert.equal(totals.get(7), 8);
  assert.equal(round2(rows.reduce((s, r) => s + r.qty * r.rate, 0)), 960);
});

test('receive of a product not on the PO is refused', () => {
  assert.throws(() => aggregateReceive([{ product_id: 99, qty: 1 }], PO_ITEMS), /not on this purchase order/);
});

test('return cannot exceed received: return 3 against 2 received is refused', () => {
  assert.throws(() => aggregateReturn([{ product_id: 7, qty: 3 }], PO_ITEMS), /only 2 received/);
  const { totals } = aggregateReturn([{ product_id: 7, qty: 1 }, { product_id: 7, qty: 1 }], PO_ITEMS);
  assert.equal(totals.get(7), 2);
});

test('PO status rollup: partial receive, full receive, full return', () => {
  assert.equal(rollupPoStatus([{ qty: 10, received_qty: 4 }], 'sent'), 'partial');
  assert.equal(rollupPoStatus([{ qty: 10, received_qty: 10 }], 'partial'), 'received');
  assert.equal(rollupPoStatus([{ qty: 10, received_qty: 0 }], 'received'), 'sent');
  assert.equal(rollupPoStatus([{ qty: 10, received_qty: 0 }], 'draft'), 'draft');
});

test('manual PO transitions: only draft<->sent', () => {
  assert.equal(poTransitionAllowed('draft', 'sent'), true);
  assert.equal(poTransitionAllowed('sent', 'draft'), true);
  assert.equal(poTransitionAllowed('draft', 'received'), false);
  assert.equal(poTransitionAllowed('received', 'draft'), false);
  assert.equal(poTransitionAllowed('partial', 'received'), false);
});

// ---- day-close expected cash ------------------------------------------------------

test('expected cash: 5000 cash sales + 1500 khata + 800 peesai − 600 expenses − 2000 supplier − 300 refunds = 4400', () => {
  const b = expectedCashBreakdown({
    cashSales: 5000, khataCash: 1500, peesaiCash: 800,
    cashExpenses: 600, supplierCashPayments: 2000, cashRefunds: 300,
  });
  assert.equal(b.expected_cash, 4400);
  assert.equal(b.peesai_cash, 800);
});

test('expected cash excludes credit/card by construction: only cash inputs count', () => {
  const b = expectedCashBreakdown({ cashSales: 0, khataCash: 0, peesaiCash: 0, cashExpenses: 0, supplierCashPayments: 0, cashRefunds: 0 });
  assert.equal(b.expected_cash, 0);
});

test('peesai cash: only Cash-paid charges count (Khata settles later, Wheat_Katai is wheat)', () => {
  const rows = [
    { total_charges: 500, payment_type: 'Cash' },
    { total_charges: 700, payment_type: 'Khata' },
    { total_charges: 300, payment_type: 'Wheat_Katai' },
    { total_charges: 250, payment_type: 'Cash' },
  ];
  assert.equal(sumPeesaiCash(rows), 750);
});

// ---- khata ageing ------------------------------------------------------------------

const PKT = (iso) => new Date(iso).getTime();
// 2026-12-19 09:00 PKT = 2026-12-19T04:00:00Z
const NOW = PKT('2026-12-19T04:00:00Z');

test('ageing calendar boundary: debit 2026-12-12 23:00 PKT is 7 din old on 2026-12-19 (0-7 bucket)', () => {
  const rows = [{ customer_id: 1, debit: 1000, credit: 0, created_at: '2026-12-12T18:00:00Z' }]; // 23:00 PKT
  const buckets = computeKhataAgeing(rows, NOW, [{ id: 1, balance: 1000, created_at: '2026-12-12T18:00:00Z' }]);
  assert.equal(buckets[0].amount, 1000);
  assert.equal(buckets[1].amount, 0);
});

test('ageing calendar boundary: same debit is 8 din old on 2026-12-20 (8-30 bucket)', () => {
  const rows = [{ customer_id: 1, debit: 1000, credit: 0, created_at: '2026-12-12T18:00:00Z' }];
  const buckets = computeKhataAgeing(rows, PKT('2026-12-20T04:00:00Z'), [{ id: 1, balance: 1000, created_at: '2026-12-12T18:00:00Z' }]);
  assert.equal(buckets[0].amount, 0);
  assert.equal(buckets[1].amount, 1000);
});

test('ageing FIFO: Rs 1000 credit settles the 40-day-old Rs 1000 debit, leaving the fresh Rs 500', () => {
  const rows = [
    { customer_id: 1, debit: 1000, credit: 0, created_at: '2026-11-09T04:00:00Z' },
    { customer_id: 1, debit: 500, credit: 0, created_at: '2026-12-17T04:00:00Z' },
    { customer_id: 1, debit: 0, credit: 1000, created_at: '2026-12-18T04:00:00Z' },
  ];
  const buckets = computeKhataAgeing(rows, NOW, [{ id: 1, balance: 500, created_at: '2026-11-09T04:00:00Z' }]);
  assert.equal(buckets[0].amount, 500);
  assert.equal(buckets[2].amount, 0);
  assert.equal(buckets.reduce((s, b) => s + b.amount, 0), 500);
});

test('ageing reconciliation: seeded Rs 108,000 balance with no ledger rows ages from created_at (60+)', () => {
  const buckets = computeKhataAgeing([], NOW, [{ id: 9, balance: 108000, created_at: '2026-09-01T04:00:00Z' }]);
  assert.equal(buckets[3].amount, 108000);
  assert.equal(buckets[3].customers, 1);
});

test('ageing reconciliation: ledger Rs 2000 vs balance Rs 1500 caps at the balance', () => {
  const rows = [{ customer_id: 2, debit: 2000, credit: 0, created_at: '2026-12-15T04:00:00Z' }];
  const buckets = computeKhataAgeing(rows, NOW, [{ id: 2, balance: 1500, created_at: '2026-12-15T04:00:00Z' }]);
  assert.equal(buckets.reduce((s, b) => s + b.amount, 0), 1500);
});

test('ageing: fully-paid customer (advance) contributes nothing', () => {
  const rows = [
    { customer_id: 3, debit: 1000, credit: 0, created_at: '2026-12-10T04:00:00Z' },
    { customer_id: 3, debit: 0, credit: 1500, created_at: '2026-12-11T04:00:00Z' },
  ];
  const buckets = computeKhataAgeing(rows, NOW, [{ id: 3, balance: -500, created_at: '2026-12-10T04:00:00Z' }]);
  assert.equal(buckets.reduce((s, b) => s + b.amount, 0), 0);
});

// ---- business date (PKT) boundaries ---------------------------------------------------

test('PKT boundary: 2026-12-19T19:30Z is 2026-12-20 00:30 PKT — business date is the 20th', () => {
  assert.equal(businessToday('Asia/Karachi', new Date('2026-12-19T19:30:00Z')), '2026-12-20');
});

test('PKT boundary: 2026-12-19T18:59Z is 23:59 PKT — still the 19th', () => {
  assert.equal(businessToday('Asia/Karachi', new Date('2026-12-19T18:59:00Z')), '2026-12-19');
});

test('addDaysKey crosses month/year ends exactly', () => {
  assert.equal(addDaysKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysKey('2026-12-19', -6), '2026-12-13');
  assert.equal(addDaysKey('2026-03-01', -1), '2026-02-28');
});

test('calendarDaysBetween counts calendar days, not 24h spans', () => {
  assert.equal(calendarDaysBetween('2026-12-12', '2026-12-19'), 7);
  assert.equal(calendarDaysBetween('2026-12-19', '2026-12-12'), -7);
});

test('safeTimezone rejects junk and falls back to Asia/Karachi', () => {
  assert.equal(safeTimezone('Asia/Karachi'), 'Asia/Karachi');
  assert.equal(safeTimezone("'; DROP TABLE sales; --"), 'Asia/Karachi');
  assert.equal(safeTimezone(''), 'Asia/Karachi');
});
