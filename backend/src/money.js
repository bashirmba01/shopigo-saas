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
    if (Math.abs(sum - T) > 0.01) {
      throw Object.assign(new Error(`split amounts (${sum}) must equal the sale total (${T})`), { status: 400 });
    }
    payments = clean;
    paidAmount = round2(clean.filter((r) => r.method !== 'credit').reduce((s, r) => s + r.amount, 0));
    dueAmount = round2(T - paidAmount);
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
