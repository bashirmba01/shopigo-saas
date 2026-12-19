import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeKhataAgeing } from '../src/khataAgeing.js';

const DAY = 86400000;
const now = Date.parse('2026-12-19T12:00:00Z');
const at = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();

test('ageing: fully paid customer is excluded', () => {
  const b = computeKhataAgeing([
    { customer_id: 1, debit: 1000, credit: 0, created_at: at(40) },
    { customer_id: 1, debit: 0, credit: 1000, created_at: at(1) },
  ], now);
  assert.equal(b.reduce((s, x) => s + x.amount, 0), 0);
});

test('ageing: FIFO — credit pays oldest debit, remainder ages from next', () => {
  const b = computeKhataAgeing([
    { customer_id: 1, debit: 1000, credit: 0, created_at: at(70) },
    { customer_id: 1, debit: 500, credit: 0, created_at: at(3) },
    { customer_id: 1, debit: 0, credit: 1000, created_at: at(1) },
  ], now);
  assert.equal(b[0].amount, 500); // remaining 500 is 3 days old
  assert.equal(b[0].customers, 1);
  assert.equal(b[3].amount, 0);
});

test('ageing: partial credit leaves oldest debit dating the balance', () => {
  const b = computeKhataAgeing([
    { customer_id: 2, debit: 2000, credit: 0, created_at: at(45) },
    { customer_id: 2, debit: 0, credit: 500, created_at: at(2) },
  ], now);
  assert.equal(b[2].amount, 1500);
  assert.equal(b[2].customers, 1);
});

test('ageing: seeded balance with NO ledger rows still ages (KPI match)', () => {
  // Seeded/legacy shape: customers carry balances, customer_ledger empty.
  const customers = [
    { id: 1, balance: 45000, created_at: at(45) },
    { id: 2, balance: 28500, created_at: at(19) },
    { id: 3, balance: 45700, created_at: at(74) },
    { id: 4, balance: 19600, created_at: at(14) },
    { id: 5, balance: 0, created_at: at(3) },
  ];
  const b = computeKhataAgeing([], now, customers);
  const total = b.reduce((s, x) => s + x.amount, 0);
  assert.equal(total, 45000 + 28500 + 45700 + 19600); // == KPI receivables
  assert.equal(b.reduce((s, x) => s + x.customers, 0), 4);
  assert.equal(b[3].amount, 45700); // 74 days old
  assert.equal(b[2].amount, 45000); // 45 days old
  assert.equal(b[1].amount, 28500 + 19600); // 19 + 14 days old
});

test('ageing: balance above ledger outstanding adds opening debit', () => {
  const b = computeKhataAgeing(
    [{ customer_id: 1, debit: 8000, credit: 0, created_at: at(8) }],
    now,
    [{ id: 1, balance: 28500, created_at: at(45) }]
  );
  assert.equal(b.reduce((s, x) => s + x.amount, 0), 28500);
  assert.equal(b[2].amount, 28500); // opening debit (45d) dates the balance
});

test('ageing: balance below ledger outstanding caps at balance', () => {
  const b = computeKhataAgeing(
    [{ customer_id: 1, debit: 5000, credit: 0, created_at: at(20) }],
    now,
    [{ id: 1, balance: 3000, created_at: at(20) }]
  );
  assert.equal(b[1].amount, 3000);
});

test('ageing: legacy type+amount rows with date field', () => {
  const b = computeKhataAgeing([
    { customer_id: 'c1', type: 'debit', amount: 2000, date: at(40) },
    { customer_id: 'c1', type: 'credit', amount: 500, date: at(2) },
  ], now);
  assert.equal(b[2].amount, 1500);
});
