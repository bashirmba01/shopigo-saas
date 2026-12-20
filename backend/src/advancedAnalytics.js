// Advanced retail analytics + loyalty/schedule/shift/price pure logic.
// Shared by backend routes (SQL feeds these) and mirrored in the frontend
// fallback (frontend/src/utils/advanced.js) so SaaS-offline mode computes
// identical numbers.

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ---- 1. Profit by product / category -------------------------------------
// rows: [{ product_id, product_name, category, qty, revenue, cogs }]
export function profitByProduct(rows) {
  const out = (rows || []).map((r) => {
    const revenue = round2(r.revenue);
    const cogs = round2(r.cogs);
    const profit = round2(revenue - cogs);
    return {
      product_id: r.product_id ?? null,
      product_name: r.product_name || r.product || 'Item',
      category: r.category || 'Uncategorized',
      qty: round2(r.qty),
      revenue,
      cogs,
      profit,
      margin_pct: revenue > 0 ? round2((profit / revenue) * 100) : 0,
    };
  });
  out.sort((a, b) => b.profit - a.profit);
  const totals = out.reduce(
    (t, r) => ({ qty: round2(t.qty + r.qty), revenue: round2(t.revenue + r.revenue), cogs: round2(t.cogs + r.cogs), profit: round2(t.profit + r.profit) }),
    { qty: 0, revenue: 0, cogs: 0, profit: 0 }
  );
  totals.margin_pct = totals.revenue > 0 ? round2((totals.profit / totals.revenue) * 100) : 0;
  return { data: out, totals };
}

export function profitByCategory(rows) {
  const byCat = new Map();
  for (const r of rows || []) {
    const cat = r.category || 'Uncategorized';
    const cur = byCat.get(cat) || { category: cat, products: 0, qty: 0, revenue: 0, cogs: 0 };
    cur.products += 1;
    cur.qty = round2(cur.qty + (Number(r.qty) || 0));
    cur.revenue = round2(cur.revenue + (Number(r.revenue) || 0));
    cur.cogs = round2(cur.cogs + (Number(r.cogs) || 0));
    byCat.set(cat, cur);
  }
  const data = [...byCat.values()].map((c) => {
    const profit = round2(c.revenue - c.cogs);
    return { ...c, profit, margin_pct: c.revenue > 0 ? round2((profit / c.revenue) * 100) : 0 };
  });
  data.sort((a, b) => b.profit - a.profit);
  const totals = data.reduce(
    (t, r) => ({ qty: round2(t.qty + r.qty), revenue: round2(t.revenue + r.revenue), cogs: round2(t.cogs + r.cogs), profit: round2(t.profit + r.profit) }),
    { qty: 0, revenue: 0, cogs: 0, profit: 0 }
  );
  totals.margin_pct = totals.revenue > 0 ? round2((totals.profit / totals.revenue) * 100) : 0;
  return { data, totals };
}

// ---- 2. Dead stock + fast movers ------------------------------------------
// products: [{ id, name, category, stock_qty, purchase_rate, sale_rate, created_at }]
// soldByProduct: Map product_id -> { qty, revenue, lastSoldAt (ms epoch|null) }
export function stockInsights(products, soldByProduct, { windowDays = 30, deadDays = 90, now = Date.now() } = {}) {
  const deadCutoff = now - deadDays * 86400000;
  const dead = [];
  const fast = [];
  const slow = [];
  for (const p of products || []) {
    const stock = Number(p.stock_qty) || 0;
    if (stock <= 0) continue;
    const sold = soldByProduct.get(p.id) || soldByProduct.get(String(p.id)) || { qty: 0, revenue: 0, lastSoldAt: null };
    const qtyWindow = Number(sold.qty) || 0;
    const velocity = windowDays > 0 ? qtyWindow / windowDays : 0; // units/day
    const daysLeft = velocity > 0 ? Math.floor(stock / velocity) : null;
    const created = p.created_at ? new Date(p.created_at).getTime() : null;
    const lastActivity = Math.max(sold.lastSoldAt || 0, created || 0);
    const row = {
      product_id: p.id,
      product_name: p.name,
      category: p.category || 'Uncategorized',
      stock_qty: round2(stock),
      stock_value: round2(stock * (Number(p.purchase_rate) || 0)),
      qty_sold_window: round2(qtyWindow),
      revenue_window: round2(sold.revenue || 0),
      velocity_per_day: round2(velocity),
      days_of_stock_left: daysLeft,
      last_sold_at: sold.lastSoldAt ? new Date(sold.lastSoldAt).toISOString() : null,
    };
    if (qtyWindow <= 0 && lastActivity > 0 && lastActivity < deadCutoff) dead.push(row);
    else if (velocity > 0 && daysLeft !== null && daysLeft <= 14) fast.push(row);
    else if (velocity > 0 && daysLeft !== null && daysLeft > 90) slow.push(row);
  }
  dead.sort((a, b) => b.stock_value - a.stock_value);
  fast.sort((a, b) => (a.days_of_stock_left ?? 0) - (b.days_of_stock_left ?? 0));
  slow.sort((a, b) => (b.days_of_stock_left ?? 0) - (a.days_of_stock_left ?? 0));
  return {
    window_days: windowDays,
    dead_days: deadDays,
    dead_stock: dead,
    fast_movers: fast,
    slow_movers: slow,
    summary: {
      dead_count: dead.length,
      dead_value: round2(dead.reduce((s, r) => s + r.stock_value, 0)),
      fast_count: fast.length,
      slow_count: slow.length,
    },
  };
}

// ---- 3. Loyalty -------------------------------------------------------------
export function loyaltyEarnPoints(total, rate) {
  const r = Number(rate) || 100;
  if (r <= 0) return 0;
  return Math.floor(Math.max(0, Number(total) || 0) / r);
}

// Clamp a redemption request: never more than balance, never worth more
// than the bill, whole points only. Returns { points, discount }.
export function loyaltyRedeem(requested, balance, pointValue, billTotal, minRedeem = 0) {
  const bal = Math.max(0, Math.floor(Number(balance) || 0));
  const pv = Number(pointValue) || 1;
  let pts = Math.max(0, Math.floor(Number(requested) || 0));
  if (pts > 0 && pts < (Number(minRedeem) || 0)) pts = 0;
  pts = Math.min(pts, bal);
  const maxByBill = pv > 0 ? Math.floor(Math.max(0, Number(billTotal) || 0) / pv) : 0;
  pts = Math.min(pts, maxByBill);
  return { points: pts, discount: round2(pts * pv) };
}

// FIFO expiry: given earn lots [{points, expires_at}], redeem/expire in
// order. Returns { balance, expired, lots } after applying expiry at `now`.
export function loyaltyApplyExpiry(lots, now = Date.now()) {
  let expired = 0;
  const kept = [];
  for (const lot of lots || []) {
    const pts = Math.max(0, Number(lot.points) || 0);
    if (pts <= 0) continue;
    const exp = lot.expires_at ? new Date(lot.expires_at).getTime() : null;
    if (exp !== null && exp <= now) expired += pts;
    else kept.push({ ...lot, points: pts });
  }
  return { balance: kept.reduce((s, l) => s + l.points, 0), expired, lots: kept };
}

// ---- 4. Supplier payment schedule ------------------------------------------
export function scheduleDueState(dueDate, todayKeyStr, status = 'pending') {
  if (status === 'paid') return 'paid';
  if (status === 'cancelled') return 'cancelled';
  if (!dueDate) return 'pending';
  const due = String(dueDate).slice(0, 10);
  if (due < todayKeyStr) return 'overdue';
  // due within 7 days (inclusive)
  const ms = new Date(`${due}T00:00:00`).getTime() - new Date(`${todayKeyStr}T00:00:00`).getTime();
  if (ms <= 7 * 86400000) return 'due_soon';
  return 'pending';
}

export function scheduleSummary(rows, todayKeyStr) {
  const out = { overdue: 0, overdue_amount: 0, due_soon: 0, due_soon_amount: 0, pending: 0, pending_amount: 0, paid: 0 };
  for (const r of rows || []) {
    const st = scheduleDueState(r.due_date, todayKeyStr, r.status);
    const amt = round2(r.amount);
    if (st === 'overdue') { out.overdue += 1; out.overdue_amount = round2(out.overdue_amount + amt); }
    else if (st === 'due_soon') { out.due_soon += 1; out.due_soon_amount = round2(out.due_soon_amount + amt); }
    else if (st === 'pending') { out.pending += 1; out.pending_amount = round2(out.pending_amount + amt); }
    else if (st === 'paid') out.paid += 1;
  }
  return out;
}

// ---- 5. Shift handover -------------------------------------------------------
export function shiftExpectedCash({ openingCash = 0, cashSales = 0, khataCash = 0, cashExpenses = 0, cashRefunds = 0 } = {}) {
  return round2((Number(openingCash) || 0) + (Number(cashSales) || 0) + (Number(khataCash) || 0) - (Number(cashExpenses) || 0) - (Number(cashRefunds) || 0));
}

export function shiftDifference(closingCash, expectedCash) {
  return round2((Number(closingCash) || 0) - (Number(expectedCash) || 0));
}

// ---- 6. Price-change history --------------------------------------------------
export const PRICE_FIELDS = ['sale_rate', 'purchase_rate', 'mrp'];

export function priceChanges(oldRow, newRow) {
  const out = [];
  for (const f of PRICE_FIELDS) {
    if (newRow[f] === undefined || newRow[f] === null) continue;
    const oldV = oldRow && oldRow[f] !== null && oldRow[f] !== undefined ? round2(oldRow[f]) : null;
    const newV = round2(newRow[f]);
    if (oldV === null || oldV !== newV) out.push({ field: f, old_value: oldV, new_value: newV });
  }
  return out;
}
