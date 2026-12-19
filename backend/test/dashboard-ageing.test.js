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
