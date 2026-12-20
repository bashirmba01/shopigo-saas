// Advanced retail features (frontend mirror + fallback wiring).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  profitByProduct, profitByCategory, stockInsights, loyaltyEarnPoints, loyaltyRedeem,
  scheduleDueState, scheduleSummary, shiftExpectedCash, shiftDifference, priceChanges,
} from './advanced.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('profit analytics mirror backend numbers', () => {
  const { data, totals } = profitByProduct([
    { product_name: 'Tea', category: 'Grocery', qty: 10, revenue: 1000, cogs: 600 },
    { product_name: 'Soap', category: 'Cosmetics', qty: 5, revenue: 500, cogs: 450 },
  ]);
  assert.equal(data[0].profit, 400);
  assert.equal(totals.margin_pct, 30);
  const cat = profitByCategory([
    { category: 'Grocery', qty: 10, revenue: 1000, cogs: 600 },
    { category: 'Grocery', qty: 2, revenue: 200, cogs: 260 },
  ]);
  assert.equal(cat.data[0].profit, 340);
});

test('stock insights: dead vs fast vs slow', () => {
  const now = new Date('2026-12-20T00:00:00Z').getTime();
  const r = stockInsights(
    [
      { id: 'a', name: 'Old Jam', stock_qty: 20, purchase_rate: 100, created_at: '2026-01-01' },
      { id: 'b', name: 'Milk', stock_qty: 30, purchase_rate: 50, created_at: '2026-12-01' },
    ],
    new Map([['b', { qty: 90, revenue: 9000, lastSoldAt: now - 86400000 }]]),
    { windowDays: 30, deadDays: 90, now }
  );
  assert.equal(r.summary.dead_value, 2000);
  assert.equal(r.fast_movers[0].days_of_stock_left, 10);
});

test('loyalty clamps + earn', () => {
  assert.equal(loyaltyEarnPoints(1250, 100), 12);
  assert.deepEqual(loyaltyRedeem(500, 300, 2, 100), { points: 50, discount: 100 });
  assert.deepEqual(loyaltyRedeem(40, 300, 1, 1000, 50), { points: 0, discount: 0 });
});

test('schedule states + shift math + price changes', () => {
  assert.equal(scheduleDueState('2026-12-19', '2026-12-20'), 'overdue');
  const s = scheduleSummary([{ due_date: '2026-12-19', amount: 5000, status: 'pending' }], '2026-12-20');
  assert.equal(s.overdue_amount, 5000);
  assert.equal(shiftExpectedCash({ openingCash: 1000, cashSales: 5000, cashExpenses: 300 }), 5700);
  assert.equal(shiftDifference(5650, 5700), -50);
  assert.deepEqual(
    priceChanges({ sale_rate: 100 }, { sale_rate: 110 }),
    [{ field: 'sale_rate', old_value: 100, new_value: 110 }]
  );
});

test('fallback wiring: endpoints, tables, sync, sale ledger', () => {
  const fb = read('../offline/cloudFallback.js');
  for (const ep of [
    '/api/reports/profit-by-product', '/api/reports/profit-by-category', '/api/reports/stock-insights',
    '/api/loyalty/summary', '/api/shifts/start', '/api/shifts/report',
    '/api/suppliers/schedules/all', '/api/suppliers/schedules/due', '/price-history',
  ]) {
    assert.ok(fb.includes(ep), `missing fallback endpoint ${ep}`);
  }
  assert.ok(fb.includes("db.loyalty_transactions.put"));
  assert.ok(fb.includes('loyaltyRedeem('));
  assert.ok(fb.includes("'loyalty_transactions',"));
  const db = read('../offline/db.js');
  for (const tbl of ['loyalty_transactions', 'supplier_schedules', 'shifts', 'price_history']) {
    assert.ok(db.includes(`${tbl}:`), `missing dexie store ${tbl}`);
  }
});

test('UI wiring: reports, customers loyalty, suppliers schedules, shifts, price history', () => {
  const reports = read('../pages/Reports.jsx');
  assert.ok(reports.includes('profit-by-product'));
  assert.ok(reports.includes('stock-insights'));
  const customers = read('../pages/Customers.jsx');
  assert.ok(customers.includes('/api/loyalty/'));
  assert.ok(customers.includes('/adjust'));
  const suppliers = read('../pages/Suppliers.jsx');
  assert.ok(suppliers.includes('/api/suppliers/schedules/all'));
  assert.ok(suppliers.includes('/pay'));
  const dayClose = read('../pages/DayClose.jsx');
  assert.ok(dayClose.includes('/api/shifts/start'));
  assert.ok(dayClose.includes('/end'));
  const products = read('../pages/Products.jsx');
  assert.ok(products.includes('/price-history'));
  const pos = read('../pages/POS.jsx');
  // Merged wiring: sweep cart engine computes the redemption
  // (loyaltyPointsUsed) with the advanced enabled/min-redeem gates.
  assert.ok(pos.includes('loyaltyPointsUsed'));
  assert.ok(pos.includes('loyaltyMinRedeem'));
  assert.ok(pos.includes('loyaltyEnabled'));
});
