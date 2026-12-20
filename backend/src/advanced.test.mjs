// Advanced retail features: profit analytics, stock insights, loyalty,
// supplier schedules, shifts, price history — pure logic + wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  profitByProduct, profitByCategory, stockInsights, loyaltyEarnPoints, loyaltyRedeem,
  loyaltyApplyExpiry, scheduleDueState, scheduleSummary, shiftExpectedCash, shiftDifference, priceChanges,
} from './advancedAnalytics.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('profitByProduct computes profit + margin and sorts by profit', () => {
  const { data, totals } = profitByProduct([
    { product_id: 1, product_name: 'Tea', category: 'Grocery', qty: 10, revenue: 1000, cogs: 600 },
    { product_id: 2, product_name: 'Soap', category: 'Cosmetics', qty: 5, revenue: 500, cogs: 450 },
  ]);
  assert.equal(data[0].product_name, 'Tea');
  assert.equal(data[0].profit, 400);
  assert.equal(data[0].margin_pct, 40);
  assert.equal(data[1].profit, 50);
  assert.equal(totals.revenue, 1500);
  assert.equal(totals.profit, 450);
  assert.equal(totals.margin_pct, 30);
});

test('profitByCategory aggregates per category', () => {
  const { data, totals } = profitByCategory([
    { category: 'Grocery', qty: 10, revenue: 1000, cogs: 600 },
    { category: 'Grocery', qty: 2, revenue: 200, cogs: 260 },
    { category: 'Cosmetics', qty: 5, revenue: 500, cogs: 450 },
  ]);
  const g = data.find((d) => d.category === 'Grocery');
  assert.equal(g.products, 2);
  assert.equal(g.profit, 340);
  assert.equal(totals.profit, 390);
});

test('stockInsights: dead stock, fast mover days-left, slow mover', () => {
  const now = new Date('2026-12-20T00:00:00Z').getTime();
  const products = [
    { id: 1, name: 'Old Jam', category: 'Grocery', stock_qty: 20, purchase_rate: 100, created_at: '2026-01-01' },
    { id: 2, name: 'Milk', category: 'Grocery', stock_qty: 30, purchase_rate: 50, created_at: '2026-12-01' },
    { id: 3, name: 'Rice', category: 'Grocery', stock_qty: 500, purchase_rate: 80, created_at: '2026-12-01' },
    { id: 4, name: 'New Soap', category: 'Cosmetics', stock_qty: 10, purchase_rate: 40, created_at: '2026-12-15' },
  ];
  const sold = new Map([
    [2, { qty: 90, revenue: 9000, lastSoldAt: now - 86400000 }],
    [3, { qty: 30, revenue: 3000, lastSoldAt: now - 86400000 }],
  ]);
  const r = stockInsights(products, sold, { windowDays: 30, deadDays: 90, now });
  assert.equal(r.dead_stock.length, 1);
  assert.equal(r.dead_stock[0].product_name, 'Old Jam');
  assert.equal(r.summary.dead_value, 2000);
  assert.equal(r.fast_movers[0].product_name, 'Milk');
  assert.equal(r.fast_movers[0].days_of_stock_left, 10);
  assert.equal(r.slow_movers[0].product_name, 'Rice');
  assert.equal(r.slow_movers[0].days_of_stock_left, 500);
  // New product with no sales but recent creation is NOT dead stock.
  assert.ok(!r.dead_stock.some((d) => d.product_name === 'New Soap'));
});

test('loyalty earn + redeem clamps (balance, bill, min redeem)', () => {
  assert.equal(loyaltyEarnPoints(1250, 100), 12);
  assert.equal(loyaltyEarnPoints(99, 100), 0);
  assert.deepEqual(loyaltyRedeem(500, 300, 1, 1000), { points: 300, discount: 300 });
  assert.deepEqual(loyaltyRedeem(500, 300, 2, 100), { points: 50, discount: 100 });
  assert.deepEqual(loyaltyRedeem(40, 300, 1, 1000, 50), { points: 0, discount: 0 });
  assert.deepEqual(loyaltyRedeem(120, 300, 1, 1000, 50), { points: 120, discount: 120 });
});

test('loyalty FIFO expiry drops expired lots', () => {
  const now = new Date('2026-12-20T00:00:00Z').getTime();
  const r = loyaltyApplyExpiry([
    { points: 100, expires_at: '2026-12-01' },
    { points: 50, expires_at: '2027-06-01' },
    { points: 25, expires_at: null },
  ], now);
  assert.equal(r.expired, 100);
  assert.equal(r.balance, 75);
});

test('supplier schedule due states + summary', () => {
  const today = '2026-12-20';
  assert.equal(scheduleDueState('2026-12-19', today), 'overdue');
  assert.equal(scheduleDueState('2026-12-25', today), 'due_soon');
  assert.equal(scheduleDueState('2027-02-01', today), 'pending');
  assert.equal(scheduleDueState('2026-12-19', today, 'paid'), 'paid');
  const s = scheduleSummary([
    { due_date: '2026-12-19', amount: 5000, status: 'pending' },
    { due_date: '2026-12-25', amount: 3000, status: 'pending' },
    { due_date: '2027-02-01', amount: 2000, status: 'pending' },
    { due_date: '2026-12-01', amount: 1000, status: 'paid' },
  ], today);
  assert.equal(s.overdue_amount, 5000);
  assert.equal(s.due_soon_amount, 3000);
  assert.equal(s.pending_amount, 2000);
  assert.equal(s.paid, 1);
});

test('shift expected cash + difference', () => {
  const exp = shiftExpectedCash({ openingCash: 1000, cashSales: 5000, khataCash: 500, cashExpenses: 300, cashRefunds: 200 });
  assert.equal(exp, 6000);
  assert.equal(shiftDifference(5950, exp), -50);
  assert.equal(shiftDifference(6000, exp), 0);
});

test('priceChanges detects only changed price fields', () => {
  const ch = priceChanges(
    { sale_rate: 100, purchase_rate: 80, mrp: 120 },
    { sale_rate: 110, purchase_rate: 80, mrp: 120, name: 'X' }
  );
  assert.deepEqual(ch, [{ field: 'sale_rate', old_value: 100, new_value: 110 }]);
  const init = priceChanges(null, { sale_rate: 50, purchase_rate: 30 });
  assert.equal(init.length, 2);
  assert.equal(init[0].old_value, null);
});

test('backend wiring: tables, routes, sale ledger', () => {
  const db = read('./db.js');
  for (const tbl of ['loyalty_transactions', 'supplier_schedules', 'shifts', 'price_history']) {
    assert.ok(db.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `missing table ${tbl}`);
  }
  const idx = read('./index.js');
  assert.ok(idx.includes("app.use('/api/loyalty', loyaltyRoutes)"));
  assert.ok(idx.includes("app.use('/api/shifts', shiftRoutes)"));
  const reports = read('./routes/reports.js');
  for (const ep of ['/profit-by-product', '/profit-by-category', '/stock-insights']) {
    assert.ok(reports.includes(ep), `missing report ${ep}`);
  }
  const sale = read('./saleService.js');
  assert.ok(sale.includes('INSERT INTO loyalty_transactions'));
  assert.ok(sale.includes('loyaltyRedeem('));
  const products = read('./routes/products.js');
  assert.ok(products.includes('INSERT INTO price_history'));
  assert.ok(products.includes('/price-history'));
  const suppliers = read('./routes/suppliers.js');
  assert.ok(suppliers.includes('/schedules/due'));
  assert.ok(suppliers.includes("status = 'paid'"));
});
