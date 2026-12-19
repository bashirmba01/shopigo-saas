import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePayments, parseUnitMultiplier, cashReceivedFromPayments } from '../src/money.js';

test('cash sale paid in full', () => {
  const r = computePayments({ total: 1000, paymentMethod: 'cash', tendered: 1500, hasCustomer: false });
  assert.equal(r.paidAmount, 1000);
  assert.equal(r.dueAmount, 0);
  assert.deepEqual(r.payments, [{ method: 'cash', amount: 1000 }]);
});

test('credit (khata) sale: full amount due, customer required', () => {
  const r = computePayments({ total: 750, paymentMethod: 'credit', hasCustomer: true });
  assert.equal(r.paidAmount, 0);
  assert.equal(r.dueAmount, 750);
  assert.deepEqual(r.payments, [{ method: 'credit', amount: 750 }]);

  assert.throws(
    () => computePayments({ total: 750, paymentMethod: 'credit', hasCustomer: false }),
    /customer/i
  );
});

test('partial cash payment becomes cash + credit rows', () => {
  const r = computePayments({ total: 1000, paymentMethod: 'cash', paidAmountInput: 400, hasCustomer: true });
  assert.equal(r.paidAmount, 400);
  assert.equal(r.dueAmount, 600);
  assert.deepEqual(r.payments, [
    { method: 'cash', amount: 400 },
    { method: 'credit', amount: 600 },
  ]);
  assert.throws(
    () => computePayments({ total: 1000, paymentMethod: 'cash', paidAmountInput: 400, hasCustomer: false }),
    /customer/i
  );
});

test('split payments: cash + credit stored, sums validated', () => {
  const r = computePayments({
    total: 1000,
    paymentMethod: 'split',
    split: [
      { method: 'cash', amount: 600 },
      { method: 'credit', amount: 400 },
    ],
    hasCustomer: true,
  });
  assert.equal(r.paidAmount, 600);
  assert.equal(r.dueAmount, 400);
  assert.equal(r.payments.length, 2);
  assert.equal(cashReceivedFromPayments(r.payments), 600);

  assert.throws(
    () =>
      computePayments({
        total: 1000,
        paymentMethod: 'split',
        split: [{ method: 'cash', amount: 500 }],
        hasCustomer: true,
      }),
    /must equal/
  );
});

test('table/room charges may stay unpaid without a customer', () => {
  const r = computePayments({ total: 500, paymentMethod: 'table', hasCustomer: false });
  assert.equal(r.dueAmount, 500);
  assert.deepEqual(r.payments, []);
});

test('unit multiplier parsing', () => {
  assert.equal(parseUnitMultiplier(undefined), 1);
  assert.equal(parseUnitMultiplier(12), 12);
  assert.throws(() => parseUnitMultiplier(0), /unit_multiplier/);
  assert.throws(() => parseUnitMultiplier('abc'), /unit_multiplier/);
});
