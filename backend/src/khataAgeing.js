// FIFO khata ageing: credits pay the oldest debits first; the oldest
// still-outstanding debit dates the customer's whole balance.
export function computeKhataAgeing(rows, nowMs = Date.now()) {
  const buckets = [
    { bucket: '0-7', label: '0–7 din', amount: 0, customers: 0 },
    { bucket: '8-30', label: '8–30 din', amount: 0, customers: 0 },
    { bucket: '31-60', label: '31–60 din', amount: 0, customers: 0 },
    { bucket: '60+', label: '60+ din', amount: 0, customers: 0 },
  ];
  const byCustomer = new Map();
  for (const r of rows || []) {
    if (!byCustomer.has(r.customer_id)) byCustomer.set(r.customer_id, []);
    byCustomer.get(r.customer_id).push(r);
  }
  for (const entries of byCustomer.values()) {
    const debits = [];
    let creditPool = 0;
    for (const e of entries) {
      const d = Number(e.debit) || 0;
      const c = Number(e.credit) || 0;
      if (d > 0) debits.push({ amount: d, at: new Date(e.created_at).getTime() });
      creditPool += c;
    }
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
    if (outstanding <= 0.005 || oldestAt === null) continue;
    const ageDays = Math.max(0, Math.floor((nowMs - oldestAt) / 86400000));
    const idx = ageDays <= 7 ? 0 : ageDays <= 30 ? 1 : ageDays <= 60 ? 2 : 3;
    buckets[idx].amount += Math.round(outstanding * 100) / 100;
    buckets[idx].customers += 1;
  }
  return buckets;
}

