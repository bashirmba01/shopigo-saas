// FIFO khata ageing: credits pay the oldest debits first; the oldest
// still-outstanding debit dates the customer's whole balance.
//
// Reconciliation (Round 11): the Dashboard KPI sums customers.balance,
// but seeded/legacy shops carry balances with NO ledger rows (seed data,
// opening balances, imports). Ageing computed from ledger rows alone then
// contradicted the KPI ("No outstanding khata" beside Rs 108,000). So the
// ageing is reconciled per customer against customers.balance:
//   - ledger outstanding < balance  -> the gap is an opening/seeded debit
//     dated at the customer's created_at (oldest, so it dates the bucket)
//   - ledger outstanding > balance  -> balance is authoritative (stale
//     ledger writes); outstanding is capped at the balance
// Ageing total therefore always equals the KPI receivables total.
//
// Legacy row shapes are tolerated: debit/credit columns, or
// type+amount pairs, with the date in created_at or date.
import { businessToday, calendarDaysBetween, DEFAULT_TIMEZONE } from './businessDate.js';

function rowDebit(r) {
  if (r.debit !== undefined && r.debit !== null) return Number(r.debit) || 0;
  const amt = Number(r.amount) || 0;
  return String(r.type || '').toLowerCase() === 'debit' ? amt : 0;
}
function rowCredit(r) {
  if (r.credit !== undefined && r.credit !== null) return Number(r.credit) || 0;
  const amt = Number(r.amount) || 0;
  return String(r.type || '').toLowerCase() === 'credit' ? amt : 0;
}
function rowTime(r) {
  const t = new Date(r.created_at || r.date || 0).getTime();
  return Number.isFinite(t) && t > 0 ? t : null;
}

export function computeKhataAgeing(rows, nowMs = Date.now(), customers = [], timezone = DEFAULT_TIMEZONE) {
  const buckets = [
    { bucket: '0-7', label: '0–7 din', amount: 0, customers: 0 },
    { bucket: '8-30', label: '8–30 din', amount: 0, customers: 0 },
    { bucket: '31-60', label: '31–60 din', amount: 0, customers: 0 },
    { bucket: '60+', label: '60+ din', amount: 0, customers: 0 },
  ];
  const byCustomer = new Map();
  for (const r of rows || []) {
    const key = String(r.customer_id);
    if (!byCustomer.has(key)) byCustomer.set(key, []);
    byCustomer.get(key).push(r);
  }
  const balanceById = new Map();
  for (const c of customers || []) {
    balanceById.set(String(c.id), {
      balance: Math.max(0, Number(c.balance ?? c.current_balance) || 0),
      createdAt: rowTime(c) ?? nowMs,
    });
  }
  const customerIds = new Set([...byCustomer.keys(), ...balanceById.keys()]);
  for (const cid of customerIds) {
    const entries = byCustomer.get(cid) || [];
    const debits = [];
    let creditPool = 0;
    for (const e of entries) {
      const d = rowDebit(e);
      const c = rowCredit(e);
      if (d > 0) debits.push({ amount: d, at: rowTime(e) ?? nowMs });
      creditPool += c;
    }
    debits.sort((a, b) => a.at - b.at);
    let outstanding = 0;
    let oldestAt = null;
    for (const d of debits) {
      const applied = Math.min(creditPool, d.amount);
      creditPool -= applied;
      const left = d.amount - applied;
      if (left > 0.005) {
        outstanding += left;
        if (oldestAt === null) oldestAt = d.at;
      }
    }
    // Reconcile against the customer balance the KPI shows.
    const bal = balanceById.get(cid);
    if (bal) {
      if (bal.balance > outstanding + 0.005) {
        // Opening/seeded debit with no ledger row: it predates the
        // ledger, so it dates the whole balance.
        outstanding = bal.balance;
        oldestAt = oldestAt === null ? bal.createdAt : Math.min(oldestAt, bal.createdAt);
      } else if (bal.balance < outstanding - 0.005) {
        outstanding = bal.balance;
        if (outstanding <= 0.005) continue;
      }
    }
    if (outstanding <= 0.005 || oldestAt === null) continue;
    // Calendar days in the shop timezone ("din"), not 24h wall-clock
    // spans: a debit at 23:00 PKT is 7 din old on the 7th following
    // calendar day even before 23:00 that day.
    const ageDays = Math.max(0, calendarDaysBetween(
      businessToday(timezone, new Date(oldestAt)),
      businessToday(timezone, new Date(nowMs))
    ));
    const idx = ageDays <= 7 ? 0 : ageDays <= 30 ? 1 : ageDays <= 60 ? 2 : 3;
    buckets[idx].amount += Math.round(outstanding * 100) / 100;
    buckets[idx].customers += 1;
  }
  return buckets;
}
