/**
 * FEFO (first-expiry-first-out) batch handling for grocery / cosmetics /
 * distribution packs. A product may carry batches[] [{batch_no, expiry_date,
 * qty}]; legacy products only have batch_no + expiry_date at product level,
 * which is treated as a single batch covering current stock.
 */

export function normalizeExpiry(exp) {
  const s = String(exp || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return `${s}-${String(last).padStart(2, '0')}`;
  }
  const d = s.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

export function isExpired(exp, today = new Date()) {
  const norm = normalizeExpiry(exp);
  if (!norm) return false;
  const t = today instanceof Date ? today : new Date(today);
  const todayStr = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  return norm < todayStr;
}

/** Effective batch list for a product (synthesizes legacy single batch). */
export function productBatches(p) {
  if (Array.isArray(p?.batches) && p.batches.length > 0) {
    return p.batches.map((b) => ({
      batch_no: b.batch_no || 'BATCH-01',
      expiry_date: normalizeExpiry(b.expiry_date),
      qty: Number(b.qty) || 0,
    }));
  }
  if (p?.expiry_date || p?.batch_no) {
    return [{
      batch_no: p.batch_no || 'BATCH-01',
      expiry_date: normalizeExpiry(p.expiry_date),
      qty: Number(p.stock_qty) || 0,
    }];
  }
  return [];
}

/**
 * Pick FEFO batches for a sale quantity. Returns { ok, picks, batches,
 * error } where picks = [{batch_no, expiry_date, qty}] earliest expiry
 * first. Expired batches are never picked; if only expired stock remains
 * the sale is hard-blocked.
 */
export function fefoPick(p, units, today = new Date()) {
  const qty = Math.round(Number(units) * 1000) / 1000;
  const batches = productBatches(p);
  if (batches.length === 0) return { ok: true, picks: [], batches: p?.batches };
  const sellable = batches
    .filter((b) => b.qty > 0 && !isExpired(b.expiry_date, today))
    .sort((a, b) => String(a.expiry_date || '9999-12-31').localeCompare(String(b.expiry_date || '9999-12-31')));
  const avail = sellable.reduce((s, b) => s + b.qty, 0);
  if (avail <= 0) {
    return { ok: false, error: `Expired stock blocked: ${p.name || 'item'} has no sellable (non-expired) batch` };
  }
  if (qty > avail) {
    return { ok: false, error: `Only ${avail} non-expired available for ${p.name || 'item'}` };
  }
  let remaining = qty;
  const picks = [];
  const next = batches.map((b) => ({ ...b }));
  for (const b of sellable) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.qty);
    picks.push({ batch_no: b.batch_no, expiry_date: b.expiry_date, qty: take });
    const idx = next.findIndex((x) => x.batch_no === b.batch_no && x.expiry_date === b.expiry_date);
    if (idx >= 0) next[idx] = { ...next[idx], qty: Math.round((next[idx].qty - take) * 1000) / 1000 };
    remaining = Math.round((remaining - take) * 1000) / 1000;
  }
  return { ok: true, picks, batches: next };
}

/** Add a received batch (merge same batch_no+expiry). */
export function addBatch(p, { batch_no, expiry_date, qty }) {
  const batches = productBatches(p).map((b) => ({ ...b }));
  const norm = normalizeExpiry(expiry_date);
  const idx = batches.findIndex((b) => b.batch_no === (batch_no || 'BATCH-01') && b.expiry_date === norm);
  if (idx >= 0) batches[idx].qty = Math.round((batches[idx].qty + Number(qty || 0)) * 1000) / 1000;
  else batches.push({ batch_no: batch_no || 'BATCH-01', expiry_date: norm, qty: Number(qty) || 0 });
  return batches;
}
