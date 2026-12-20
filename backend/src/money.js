// Pure money/payment math for sales — no DB imports, unit-testable.
//
// Used by saleService.prepareSale so the payment rules (credit sales, split
// payments, unit multipliers) are verified by tests without a database.

export const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'credit', 'split', 'table', 'room'];
export const SPLIT_METHODS = ['cash', 'card', 'transfer', 'credit'];

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Unit multiplier: how many base stock units one sold unit consumes
// (1 carton = 12 pcs). Must be a finite number >= 1.
export function parseUnitMultiplier(raw) {
  if (raw === undefined || raw === null || raw === '') return 1;
  const m = Number(raw);
  if (!Number.isFinite(m) || m < 1) {
    throw Object.assign(new Error('unit_multiplier must be a number >= 1'), { status: 400 });
  }
  return m;
}

// Compute paid/due + the tender breakdown rows for a sale.
//
// Rules:
//  - 'credit' (khata): nothing paid now, everything due; requires customer.
//  - 'split': rows [{method, amount}] must sum to the total (±0.01);
//    'credit' rows count as due, the rest as paid.
//  - explicit paid_amount wins (capped at total); otherwise tendered
//    (cash handed over) caps at total; otherwise fully paid.
//  - any due > 0 requires a customer (no orphan dues for walk-ins).
//
// Returns { paidAmount, dueAmount, payments: [{method, amount}] } where
// payments is the tender breakdown persisted to sale_payments.
export function computePayments({ total, paymentMethod, tendered = null, paidAmountInput = null, split = null, hasCustomer = false }) {
  const T = round2(total);
  const method = String(paymentMethod || 'cash').toLowerCase();
  if (!PAYMENT_METHODS.includes(method)) {
    throw Object.assign(new Error(`payment_method must be one of: ${PAYMENT_METHODS.join(', ')}`), { status: 400 });
  }

  let payments = [];
  let paidAmount;
  let dueAmount;

  if (method === 'split') {
    const rows = Array.isArray(split) ? split : [];
    const clean = [];
    for (const r of rows) {
      const m = String(r?.method || '').toLowerCase();
      const a = round2(r?.amount);
      if (!SPLIT_METHODS.includes(m)) {
        throw Object.assign(new Error(`split method must be one of: ${SPLIT_METHODS.join(', ')}`), { status: 400 });
      }
      if (!(a > 0)) continue;
      clean.push({ method: m, amount: a });
    }
    if (!clean.length) {
      throw Object.assign(new Error('split payment requires at least one amount'), { status: 400 });
    }
    const sum = round2(clean.reduce((s, r) => s + r.amount, 0));
    // Compare in rounded paisa: raw float diff of 99.99 vs 100 is
    // 0.010000000000005, which would wrongly reject a valid split.
    if (round2(Math.abs(sum - T)) > 0.01) {
      throw Object.assign(new Error(`split amounts (${sum}) must equal the sale total (${T})`), { status: 400 });
    }
    payments = clean;
    paidAmount = round2(clean.filter((r) => r.method !== 'credit').reduce((s, r) => s + r.amount, 0));
    dueAmount = round2(T - paidAmount);
    // The ±0.01 tolerance lets rounded rows sum to T±0.01 (33.33×3=99.99
    // on a Rs 100 bill). The residual paisa is real khata due, so the
    // tender breakdown must still sum to the total: fold it into the
    // credit row (creating one when absent) instead of leaving
    // sale_payments short of the sale total.
    const creditRows = round2(clean.filter((r) => r.method === 'credit').reduce((s, r) => s + r.amount, 0));
    const residual = round2(dueAmount - creditRows);
    if (residual !== 0) {
      const creditRow = payments.find((r) => r.method === 'credit');
      if (creditRow) creditRow.amount = round2(creditRow.amount + residual);
      else if (residual > 0) payments.push({ method: 'credit', amount: residual });
      payments = payments.filter((r) => r.amount > 0);
      paidAmount = round2(payments.filter((r) => r.method !== 'credit').reduce((s, r) => s + r.amount, 0));
      dueAmount = round2(T - paidAmount);
    }
  } else if (method === 'credit') {
    paidAmount = 0;
    dueAmount = T;
    payments = T > 0 ? [{ method: 'credit', amount: T }] : [];
  } else if (method === 'table' || method === 'room') {
    // Charged to a table/room folio: nothing is received yet unless an
    // explicit paid amount was given; the balance settles at checkout.
    paidAmount = paidAmountInput !== null && paidAmountInput !== undefined
      ? Math.min(T, Math.max(0, round2(paidAmountInput)))
      : 0;
    dueAmount = round2(T - paidAmount);
    payments = paidAmount > 0 ? [{ method: 'cash', amount: paidAmount }] : [];
  } else {
    if (paidAmountInput !== null && paidAmountInput !== undefined) {
      paidAmount = Math.max(0, round2(paidAmountInput));
    } else if (tendered !== null && tendered !== undefined) {
      paidAmount = Math.min(T, Math.max(0, round2(tendered)));
    } else {
      paidAmount = T;
    }
    if (paidAmount > T) paidAmount = T;
    dueAmount = round2(T - paidAmount);
    payments = paidAmount > 0 ? [{ method, amount: paidAmount }] : [];
    if (dueAmount > 0 && method !== 'table' && method !== 'room') {
      // The unpaid remainder is khata credit — record it as such so
      // day-close and reports can tell cash received from credit given.
      payments.push({ method: 'credit', amount: dueAmount });
    }
  }

  if (dueAmount > 0 && !hasCustomer && method !== 'table' && method !== 'room') {
    throw Object.assign(new Error('A customer is required for credit / partial payment sales'), { status: 400 });
  }

  return { paidAmount: round2(paidAmount), dueAmount: round2(dueAmount), payments };
}

// Cash actually received from a tender breakdown (day-close).
export function cashReceivedFromPayments(payments) {
  return round2((payments || []).filter((p) => p.method === 'cash').reduce((s, p) => s + (Number(p.amount) || 0), 0));
}

// ---- Khata / payable ledger math -------------------------------------------
// Balance convention (customers AND suppliers): positive = amount still
// owed TO the shop (customer) / BY the shop (supplier). A payment larger
// than the balance becomes an ADVANCE (negative balance) — it is never
// silently truncated, so the ledger credit and the balance always agree:
// balance_after = balance_before − amount, exactly.
export function ledgerPaymentResult(balance, amount) {
  const amt = round2(amount);
  if (!(amt > 0)) {
    throw Object.assign(new Error('amount must be > 0'), { status: 400 });
  }
  const next = round2((Number(balance) || 0) - amt);
  return { balance: next, advance: next < 0 ? round2(-next) : 0 };
}

// A write-off forgives debt; it can never exceed what is owed (forgiving
// Rs 1,200 against a Rs 1,000 balance would invent a Rs 200 "advance"
// the customer never paid).
export function writeOffResult(balance, amount) {
  const bal = round2(balance);
  const amt = round2(amount);
  if (!(amt > 0)) {
    throw Object.assign(new Error('amount must be > 0'), { status: 400 });
  }
  if (bal <= 0) {
    throw Object.assign(new Error('Nothing to write off: this customer has no outstanding balance'), { status: 400 });
  }
  if (amt > bal) {
    throw Object.assign(new Error(`Write-off Rs ${amt} exceeds the outstanding balance Rs ${bal}`), { status: 400 });
  }
  return { balance: round2(bal - amt) };
}

// ---- Purchase cost math ------------------------------------------------------
// Weighted-average unit cost after receiving stock: existing stock keeps
// its cost, incoming units enter at their purchase value.
export function weightedAverageCost({ stockQty = 0, costRate = 0, addUnits = 0, addValue = 0 } = {}) {
  const stock = Number(stockQty) || 0;
  const cost = Number(costRate) || 0;
  const units = Number(addUnits) || 0;
  const value = Number(addValue) || 0;
  if (units <= 0) return round2(cost);
  if (stock <= 0) return round2(value / units);
  return round2((stock * cost + value) / (stock + units));
}

// Average cost after returning units to the supplier at the PO rate:
// remove the returned value from the stock value pool.
export function costAfterReturn({ stockQty = 0, costRate = 0, returnUnits = 0, returnValue = 0 } = {}) {
  const stock = Number(stockQty) || 0;
  const cost = Number(costRate) || 0;
  const units = Number(returnUnits) || 0;
  const value = Number(returnValue) || 0;
  const left = stock - units;
  if (units <= 0 || left <= 0) return round2(cost);
  return round2(Math.max(0, (stock * cost - value) / left));
}

// ---- Purchase-order receive / return validation ------------------------------
// Aggregate request rows per product BEFORE the over-receive guard: two
// rows of 8 against an order of 10 must fail together, not pass one by
// one and land 16 in stock. Batch rows are preserved for GRN/batch
// creation; `totals` carries the per-product sums the guard checked.
export function aggregateReceive(requestItems, orderedItems) {
  const byProduct = new Map((orderedItems || []).map((i) => [Number(i.product_id), i]));
  const rows = [];
  const totals = new Map();
  for (const it of requestItems || []) {
    const productId = Number(it.product_id);
    const qty = Number(it.qty);
    if (!productId || !(qty > 0)) {
      throw Object.assign(new Error('Each item needs product_id and qty > 0'), { status: 400 });
    }
    const poi = byProduct.get(productId);
    if (!poi) {
      throw Object.assign(new Error(`Product #${productId} is not on this purchase order`), { status: 400 });
    }
    totals.set(productId, (totals.get(productId) || 0) + qty);
    rows.push({
      product_id: productId, qty, rate: Number(poi.rate) || 0,
      batch_no: it.batch_no || null, expiry_date: it.expiry_date || null,
    });
  }
  for (const [productId, total] of totals) {
    const poi = byProduct.get(productId);
    if (Number(poi.received_qty || 0) + total > Number(poi.qty)) {
      throw Object.assign(new Error(
        `Cannot receive ${total} of product #${productId}: ordered ${poi.qty}, already received ${poi.received_qty || 0}`
      ), { status: 400 });
    }
  }
  return { rows, totals };
}

// Same aggregation for purchase returns: a return can never exceed what
// was actually received (received_qty already nets earlier returns).
export function aggregateReturn(requestItems, orderedItems) {
  const byProduct = new Map((orderedItems || []).map((i) => [Number(i.product_id), i]));
  const rows = [];
  const totals = new Map();
  for (const it of requestItems || []) {
    const productId = Number(it.product_id);
    const qty = Number(it.qty);
    if (!productId || !(qty > 0)) {
      throw Object.assign(new Error('Each item needs product_id and qty > 0'), { status: 400 });
    }
    const poi = byProduct.get(productId);
    if (!poi) {
      throw Object.assign(new Error(`Product #${productId} is not on this purchase order`), { status: 400 });
    }
    totals.set(productId, (totals.get(productId) || 0) + qty);
    rows.push({ product_id: productId, qty, rate: Number(poi.rate) || 0 });
  }
  for (const [productId, total] of totals) {
    const poi = byProduct.get(productId);
    if (total > Number(poi.received_qty || 0)) {
      throw Object.assign(new Error(
        `Cannot return ${total} of product #${productId}: only ${poi.received_qty || 0} received`
      ), { status: 400 });
    }
  }
  return { rows, totals };
}

// PO status is DERIVED from received quantities once receiving starts;
// only draft<->sent may be set by hand.
export function rollupPoStatus(items, currentStatus = 'draft') {
  const list = items || [];
  if (!list.length) return currentStatus;
  const allReceived = list.every((i) => Number(i.received_qty || 0) >= Number(i.qty));
  if (allReceived) return 'received';
  const anyReceived = list.some((i) => Number(i.received_qty || 0) > 0);
  if (anyReceived) return 'partial';
  // Everything returned: the order is open again, not received.
  return currentStatus === 'partial' || currentStatus === 'received' ? 'sent' : currentStatus;
}

export function poTransitionAllowed(from, to) {
  if (from === to) return true;
  return (from === 'draft' && to === 'sent') || (from === 'sent' && to === 'draft');
}

// ---- Day-close expected cash ---------------------------------------------------
// Expected drawer cash for the business day:
//   + cash tendered on sales (cash legs only — card/transfer/credit excluded)
//   + khata cash receipts (later payments, cash method)
//   + chakki peesai cash charges (payment_type='Cash')
//   − cash expenses − cash supplier payments − cash refunds
export function expectedCashBreakdown({
  cashSales = 0, khataCash = 0, peesaiCash = 0,
  cashExpenses = 0, supplierCashPayments = 0, cashRefunds = 0,
} = {}) {
  const parts = {
    cash_sales: round2(cashSales),
    khata_cash: round2(khataCash),
    peesai_cash: round2(peesaiCash),
    cash_expenses: round2(cashExpenses),
    supplier_cash_payments: round2(supplierCashPayments),
    cash_refunds: round2(cashRefunds),
  };
  parts.expected_cash = round2(
    parts.cash_sales + parts.khata_cash + parts.peesai_cash
    - parts.cash_expenses - parts.supplier_cash_payments - parts.cash_refunds
  );
  return parts;
}

// Chakki peesai cash for a set of peesai rows: only Cash-paid charges put
// money in the drawer (Khata settles later via khata receipts;
// Wheat_Katai is paid in wheat). Mirrors the dayclose SQL filter.
export function sumPeesaiCash(rows) {
  return round2((rows || [])
    .filter((r) => String(r.payment_type || 'Cash') === 'Cash')
    .reduce((s, r) => s + (Number(r.total_charges ?? r.amount_paid ?? r.charges) || 0), 0));
}
