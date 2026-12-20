// Pure sale/POS money math — single source of truth for the POS screen,
// the SaaS offline fallback (cloudFallback) and the Sales return preview.
//
// The backend mirrors these exact rules in backend/src/saleService.js
// (computeSaleTotals / computeReturnRefund) + backend/src/money.js
// (computePayments). The sweep test suites on both sides assert the same
// Rs vectors so the two implementations cannot drift apart.
//
// Rules (identical everywhere):
//  - every money value is rounded to 2dp (paisa) at each step
//  - line discount is capped at its line total; bill discount is capped
//    at (subtotal - line discounts); promo/loyalty are capped at what
//    remains after the previous discounts; total never goes below 0
//  - tax is charged on the discounted base (after line/bill/promo/loyalty)
//  - change exists only for cash overpay; card/transfer/split/credit
//    never produce change
//  - any due > 0 requires a customer (khata); split rows must sum to
//    the total (±0.01)
//  - a return refunds the NET amount the customer actually paid for the
//    returned units: line net (after line discount) scaled by
//    total/afterLine, so bill discount, promo, loyalty and tax are
//    reversed proportionally. Cumulative refunds never exceed the
//    sale total, and a full return refunds the exact remainder.
//  - a refund first settles the customer's outstanding khata due on
//    that sale; only the excess is handed back as cash (unless the
//    cashier explicitly credits the full refund to khata).

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fail400(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

// Cart totals for the POS screen.
// lines: [{qty, rate, lineDisc}]  (lineDisc = Rs off that line)
// opts: {discount, promoAmount, redeemPoints, customerPoints, pointValue, taxRate}
// Single source for the loyalty on/off setting across POS, fallback
// sale engine and tests: only an explicit off value disables it.
export function isLoyaltyEnabledSetting(value) {
  if (value === false) return false;
  return !['false', '0', 'no', 'off'].includes(String(value ?? 'true').trim().toLowerCase());
}

export function computeCartTotals(lines = [], opts = {}) {
  const cleanLines = (lines || []).map((l) => {
    const qty = Number(l?.qty) || 0;
    const rate = Number(l?.rate) || 0;
    const gross = round2(qty * rate);
    const lineDisc = round2(Math.min(Math.max(Number(l?.lineDisc) || 0, 0), Math.max(gross, 0)));
    return { qty, rate, gross, lineDisc, net: round2(gross - lineDisc) };
  });
  const subtotal = round2(cleanLines.reduce((s, l) => s + l.gross, 0));
  const lineDiscTotal = round2(cleanLines.reduce((s, l) => s + l.lineDisc, 0));
  const afterLine = round2(subtotal - lineDiscTotal);
  const billDisc = round2(Math.min(Math.max(Number(opts.discount) || 0, 0), afterLine));
  const promoBase = round2(afterLine - billDisc);
  const promoAmt = round2(Math.min(Math.max(Number(opts.promoAmount) || 0, 0), promoBase));

  const pointValue = Number(opts.pointValue) > 0 ? Number(opts.pointValue) : 1;
  const customerPoints = Math.max(0, Math.floor(Number(opts.customerPoints) || 0));
  const maxLoyaltyBase = round2(Math.max(0, promoBase - promoAmt));
  // Advanced loyalty gates: programme on/off + minimum redeem threshold.
  const loyaltyEnabled = opts.loyaltyEnabled !== false;
  const minRedeem = Math.max(0, Math.floor(Number(opts.minRedeem) || 0));
  const redeemablePoints = loyaltyEnabled && customerPoints >= minRedeem
    ? Math.min(customerPoints, Math.floor(maxLoyaltyBase / pointValue))
    : 0;
  const maxLoyaltyDisc = round2(redeemablePoints * pointValue);
  let loyaltyPointsUsed = 0;
  let loyaltyDisc = 0;
  if (opts.redeemPoints) {
    // Whole points only; never redeem more value than the remaining base.
    loyaltyPointsUsed = redeemablePoints;
    loyaltyDisc = maxLoyaltyDisc;
  }

  const taxBase = round2(Math.max(0, promoBase - promoAmt - loyaltyDisc));
  const tax = round2((taxBase * (Number(opts.taxRate) || 0)) / 100);
  const total = round2(Math.max(0, taxBase + tax));
  return {
    lines: cleanLines,
    subtotal,
    lineDiscTotal,
    afterLine,
    billDisc,
    promoBase,
    promoAmt,
    loyaltyPointsUsed,
    loyaltyDisc,
    redeemablePoints,
    maxLoyaltyDisc,
    taxBase,
    tax,
    total,
    saved: round2(lineDiscTotal + billDisc + promoAmt + loyaltyDisc),
  };
}

// Sale totals from raw sale items (fallback recompute; mirrors backend
// computeSaleTotals). items: [{qty, rate, line_discount}]
// opts: {discount, promoDiscount, loyaltyDiscount, tax} — tax is an
// amount (Rs), exactly as the backend accepts it.
export function computeSaleTotals(items = [], opts = {}) {
  const lines = (items || []).map((it) => {
    const qty = Number(it?.qty);
    const rate = Number(it?.rate);
    if (!Number.isFinite(qty) || qty <= 0) fail400('Each item needs qty > 0');
    if (!Number.isFinite(rate) || rate < 0) fail400('Each item needs rate >= 0');
    const gross = round2(qty * rate);
    const lineDiscount = round2(Math.min(Math.max(Number(it?.line_discount) || 0, 0), gross));
    return { qty, rate, gross, line_discount: lineDiscount, net: round2(gross - lineDiscount) };
  });
  if (!lines.length) fail400('At least one item is required');
  const subtotal = round2(lines.reduce((s, l) => s + l.gross, 0));
  const lineDiscountTotal = round2(lines.reduce((s, l) => s + l.line_discount, 0));
  const afterLine = round2(subtotal - lineDiscountTotal);
  const discount = round2(Math.min(Math.max(Number(opts.discount) || 0, 0), afterLine));
  const promoDiscount = round2(Math.min(Math.max(Number(opts.promoDiscount) || 0, 0), afterLine - discount));
  const loyaltyDiscount = round2(
    Math.min(Math.max(Number(opts.loyaltyDiscount) || 0, 0), Math.max(0, afterLine - discount - promoDiscount))
  );
  const tax = round2(Math.max(Number(opts.tax) || 0, 0));
  const total = round2(Math.max(0, afterLine - discount - promoDiscount - loyaltyDiscount + tax));
  return { lines, subtotal, lineDiscountTotal, afterLine, discount, promoDiscount, loyaltyDiscount, tax, total };
}

export const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'credit', 'split', 'table', 'room'];
export const SPLIT_METHODS = ['cash', 'card', 'transfer', 'credit'];

// Paid/due + tender breakdown. Mirrors backend/src/money.js computePayments
// ('khata' is accepted as an alias of 'credit' for legacy callers).
export function computePayments({ total, paymentMethod, tendered = null, paidAmountInput = null, split = null, hasCustomer = false }) {
  const T = round2(total);
  let method = String(paymentMethod || 'cash').toLowerCase();
  if (method === 'khata') method = 'credit';
  if (!PAYMENT_METHODS.includes(method)) {
    fail400(`payment_method must be one of: ${PAYMENT_METHODS.join(', ')}`);
  }

  let payments = [];
  let paidAmount;
  let dueAmount;

  if (method === 'split') {
    const rows = Array.isArray(split) ? split : [];
    const clean = [];
    for (const r of rows) {
      let m = String(r?.method || '').toLowerCase();
      if (m === 'khata') m = 'credit';
      const a = round2(r?.amount);
      if (!SPLIT_METHODS.includes(m)) fail400(`split method must be one of: ${SPLIT_METHODS.join(', ')}`);
      if (!(a > 0)) continue;
      clean.push({ method: m, amount: a });
    }
    if (!clean.length) fail400('split payment requires at least one amount');
    const sum = round2(clean.reduce((s, r) => s + r.amount, 0));
    // Compare in rounded paisa: raw float diff (100 - 99.99 =
    // 0.010000000000005) must not reject a valid split. Mirrors
    // backend money.js computePayments.
    const diff = round2(Math.abs(sum - T));
    if (diff > 0.01) fail400(`split amounts (${sum}) must equal the sale total (${T})`);
    if (diff > 0) {
      // Fold the residual paisa into a credit leg so the breakdown
      // sums exactly to the total (khata due = total - paid).
      const residual = round2(T - sum);
      const creditLeg = clean.find((r) => r.method === 'credit');
      if (creditLeg) creditLeg.amount = round2(creditLeg.amount + residual);
      else clean.push({ method: 'credit', amount: residual });
    }
    payments = clean;
    paidAmount = round2(clean.filter((r) => r.method !== 'credit').reduce((s, r) => s + r.amount, 0));
    dueAmount = round2(T - paidAmount);
  } else if (method === 'credit') {
    paidAmount = 0;
    dueAmount = T;
    payments = T > 0 ? [{ method: 'credit', amount: T }] : [];
  } else if (method === 'table' || method === 'room') {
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
    if (dueAmount > 0) payments.push({ method: 'credit', amount: dueAmount });
  }

  if (dueAmount > 0 && !hasCustomer && method !== 'table' && method !== 'room') {
    fail400('A customer is required for credit / partial payment sales');
  }
  return { paidAmount: round2(paidAmount), dueAmount: round2(dueAmount), payments, method };
}

// POS tender resolution: what the cashier typed vs what applies to the bill.
// opts: {total, payMethod, tendered, splitRows, hasCustomer, khataRemainder, cartCount, placing}
export function computeTender(opts = {}) {
  const total = round2(opts.total);
  const payMethod = String(opts.payMethod || 'cash').toLowerCase();
  const splitRows = Array.isArray(opts.splitRows) ? opts.splitRows : [];
  const splitNonCredit = round2(
    splitRows.filter((r) => String(r?.method || '').toLowerCase() !== 'credit').reduce((s, r) => s + (Number(r?.amount) || 0), 0)
  );
  const splitCredit = round2(
    splitRows.filter((r) => String(r?.method || '').toLowerCase() === 'credit').reduce((s, r) => s + (Number(r?.amount) || 0), 0)
  );
  const splitSum = round2(splitNonCredit + splitCredit);

  let tenderedTotal;
  let paidAmount;
  if (payMethod === 'split') {
    tenderedTotal = splitNonCredit;
    paidAmount = Math.min(total, splitNonCredit);
  } else if (payMethod === 'credit') {
    tenderedTotal = 0;
    paidAmount = 0;
  } else {
    tenderedTotal = round2(Math.max(0, Number(opts.tendered) || 0));
    paidAmount = Math.min(total, tenderedTotal);
  }
  paidAmount = round2(paidAmount);
  const dueAmount = round2(Math.max(0, total - paidAmount));
  // Change is cash handed back — only a cash overpay can produce it.
  const change = payMethod === 'cash' ? round2(Math.max(0, tenderedTotal - paidAmount)) : 0;
  const paidInFull = dueAmount <= 0.005 && (payMethod !== 'split' || splitCredit <= 0.005);

  const hasCustomer = Boolean(opts.hasCustomer);
  let canComplete = Number(opts.cartCount || 0) > 0 && !opts.placing;
  if (canComplete) {
    if (payMethod === 'split') {
      canComplete = splitSum > 0 && Math.abs(splitSum - total) <= 0.01 && (splitCredit > 0 ? hasCustomer : true);
    } else if (payMethod === 'credit') {
      canComplete = hasCustomer;
    } else {
      canComplete = tenderedTotal >= total - 0.005 || (Boolean(opts.khataRemainder) && hasCustomer);
    }
  }
  return { tenderedTotal, paidAmount, dueAmount, change, splitNonCredit, splitCredit, splitSum, paidInFull, canComplete };
}

// Return/refund math shared by the fallback, the Sales preview and
// (mirrored) the backend return endpoint.
//
// sale: {total, due_amount, returned_total, items:[{qty, rate,
//        line_discount, returned_qty, product_id, variant_id, name}]}
// requests: [{line_index?, product_id?, variant_id?, name?, qty, condition?}]
// priorKhataPart: khata portions of all previous returns on this sale.
// refundMethod: 'cash' | 'khata_credit'
export function computeRefund({ sale, requests = [], priorKhataPart = 0, hasCustomer = false, refundMethod = 'cash' }) {
  const items = Array.isArray(sale?.items) ? sale.items : [];
  const total = round2(sale?.total);
  const returnedTotal = round2(sale?.returned_total);
  const remainingRefundable = round2(Math.max(0, total - returnedTotal));

  const lineNets = items.map((it) => {
    const qty = Number(it?.qty) || 0;
    const gross = round2(qty * (Number(it?.rate) || 0));
    const lineDisc = round2(Math.min(Math.max(Number(it?.line_discount) || 0, 0), Math.max(gross, 0)));
    return { qty, gross, lineDisc, net: round2(gross - lineDisc) };
  });
  const afterLine = round2(lineNets.reduce((s, l) => s + l.net, 0));
  const factor = afterLine > 0 ? total / afterLine : 0;

  const lines = [];
  const usedRequests = new Set();
  items.forEach((orig, idx) => {
    const matchIdx = (requests || []).findIndex((r, ri) => {
      if (usedRequests.has(ri)) return false;
      // Exact line identity wins whenever the caller provides it
      // (Sales return modal always does).
      if (r?.line_index !== undefined && r?.line_index !== null) {
        return Number(r.line_index) === idx;
      }
      // Legacy callers without line_index match on product + variant.
      // Name/serial only constrain the match when the request actually
      // carries them — requiring name equality here rejected every
      // real return (the submit payload has no `name` field), which
      // surfaced as "Enter at least one valid return quantity" even
      // with a quantity entered. An empty variant on either side
      // (legacy line, variant picked in the modal) matches any.
      if (String(r?.product_id ?? '') !== String(orig?.product_id ?? '')) return false;
      const reqVariant = String(r?.variant_id ?? '');
      const origVariant = String(orig?.variant_id ?? '');
      if (reqVariant && origVariant && reqVariant !== origVariant) return false;
      const reqName = String(r?.name ?? '').trim();
      if (reqName && reqName !== String(orig?.name ?? orig?.product_name ?? '').trim()) return false;
      const reqSerial = String(r?.serial_no ?? '').trim();
      if (reqSerial && reqSerial !== String(orig?.serial_no ?? '').trim()) return false;
      return true;
    });
    const match = matchIdx >= 0 ? requests[matchIdx] : null;
    if (!match || !(Number(match.qty) > 0)) return;
    usedRequests.add(matchIdx);
    const soldQty = Number(orig?.qty) || 0;
    const already = Number(orig?.returned_qty) || 0;
    const maxAvail = Math.max(0, round2(soldQty - already));
    const retQty = Math.min(maxAvail, Number(match.qty) || 0);
    if (retQty <= 0 || soldQty <= 0) return;
    const unitNet = lineNets[idx].net / soldQty;
    const amount = round2(retQty * unitNet * factor);
    lines.push({
      index: idx,
      product_id: orig?.product_id,
      variant_id: orig?.variant_id || null,
      name: orig?.name || orig?.product_name || 'Item',
      qty: retQty,
      rate: Number(orig?.rate) || 0,
      amount,
      unit_multiplier: Number(orig?.unit_multiplier || 1),
      serial_no: match.serial_no || orig?.serial_no || '',
      condition: match.condition === 'damaged' ? 'damaged' : 'good',
    });
  });

  if (!lines.length) {
    return { lines, refundTotal: 0, khataPart: 0, cashPart: 0, allReturned: false, remainingRefundable, effectiveMethod: 'cash' };
  }

  const allReturned = items.every((it, idx) => {
    const ret = lines.find((l) => l.index === idx);
    return Number(it?.returned_qty || 0) + (ret ? ret.qty : 0) >= (Number(it?.qty) || 0) - 1e-9;
  });

  let refundTotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  if (allReturned) {
    // Final return settles the exact remainder so cumulative refunds
    // equal the amount the customer actually paid for the bill.
    const diff = round2(remainingRefundable - refundTotal);
    if (diff !== 0) lines[lines.length - 1].amount = round2(lines[lines.length - 1].amount + diff);
    refundTotal = remainingRefundable;
  } else if (refundTotal > remainingRefundable) {
    const diff = round2(refundTotal - remainingRefundable);
    lines[lines.length - 1].amount = round2(Math.max(0, lines[lines.length - 1].amount - diff));
    refundTotal = remainingRefundable;
  }

  const outstandingDue = round2(Math.max(0, (Number(sale?.due_amount) || 0) - (Number(priorKhataPart) || 0)));
  let khataPart;
  let cashPart;
  let effectiveMethod;
  if (refundMethod === 'khata_credit' && hasCustomer) {
    khataPart = refundTotal;
    cashPart = 0;
    effectiveMethod = 'khata_credit';
  } else {
    // Cash refunds first settle what the customer still owes on this
    // bill — cash is only handed back for the part already paid.
    khataPart = round2(Math.min(refundTotal, outstandingDue));
    cashPart = round2(refundTotal - khataPart);
    effectiveMethod = 'cash';
  }
  return { lines, refundTotal, khataPart, cashPart, allReturned, remainingRefundable, outstandingDue, effectiveMethod };
}

// Loyalty points adjustment for a return: reverse the points this sale
// accrued and restore the points it redeemed, proportionally to the
// cumulative refunded share (cumulative rounding keeps partial returns
// exact in aggregate).
export function loyaltyReturnAdjustment({ total, refundTotal, cumRefundBefore = 0, accruedPoints = 0, redeemedPoints = 0 }) {
  const T = round2(total);
  if (T <= 0 || !(Number(refundTotal) > 0)) return { deduct: 0, restore: 0 };
  const before = round2(cumRefundBefore);
  const after = round2(before + Number(refundTotal));
  const share = (points, cum) => Math.round((Math.max(0, Number(points) || 0) * Math.min(cum, T)) / T);
  return {
    deduct: Math.max(0, share(accruedPoints, after) - share(accruedPoints, before)),
    restore: Math.max(0, share(redeemedPoints, after) - share(redeemedPoints, before)),
  };
}
