// Shared promo-code validation + date helper.
//
// Lives here (not in routes/promoCodes.js) so both the /validate endpoint
// AND saleService (which re-validates inside the sale transaction and bumps
// used_count atomically) can import it without a circular import.
import { query } from './db.js';
import { businessToday } from './businessDate.js';

// Business date (tenant timezone, default Asia/Karachi) — NOT UTC.
// created_at stamps stay UTC instants; every "which day" comparison goes
// through this key / businessDateSql so 00:00–05:00 PKT activity lands on
// the correct shop day.
export function todayKey() {
  return businessToday();
}

// clientOrQuery: a tx client (SELECT ... FOR UPDATE for locking) or { query }.
export async function validatePromo(clientOrQuery, tenantId, code, billTotal) {
  const q = clientOrQuery && clientOrQuery.query
    ? clientOrQuery.query.bind(clientOrQuery)
    : query;
  const lock = clientOrQuery && clientOrQuery.query ? ' FOR UPDATE' : '';
  const raw = String(code || '').trim();
  if (!raw) return { valid: false, reason: 'Enter a promo code' };

  const r = await q(
    `SELECT * FROM promo_codes WHERE tenant_id = $1 AND UPPER(code) = UPPER($2)${lock}`,
    [tenantId, raw]
  );
  const promo = r.rows[0];
  if (!promo) return { valid: false, reason: 'Invalid code' };
  if (!promo.is_active) return { valid: false, reason: 'Code is not active' };

  const today = todayKey(); // UTC YYYY-MM-DD
  if (promo.valid_from && today < promo.valid_from) return { valid: false, reason: 'Code is not yet valid' };
  if (promo.valid_to && today > promo.valid_to) return { valid: false, reason: 'Code has expired' };
  if (promo.usage_limit !== null && promo.usage_limit !== undefined &&
      Number(promo.used_count) >= Number(promo.usage_limit)) {
    return { valid: false, reason: 'Code usage limit reached' };
  }

  const bill = Number(billTotal) || 0;
  const minBill = Number(promo.min_bill) || 0;
  if (bill < minBill) return { valid: false, reason: `Minimum bill Rs ${minBill.toLocaleString('en-PK')} required` };

  let amount;
  if (promo.type === 'percent') {
    amount = (bill * (Number(promo.value) || 0)) / 100;
    if (promo.max_discount !== null && promo.max_discount !== undefined) {
      amount = Math.min(amount, Number(promo.max_discount));
    }
  } else {
    amount = Number(promo.value) || 0;
  }
  amount = Math.max(0, Math.min(amount, bill));
  amount = Math.round(amount * 100) / 100;

  return {
    valid: true,
    discount_amount: amount,
    promo_id: promo.id,
    code: promo.code,
    reason: null,
  };
}
