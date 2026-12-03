// Dexie (IndexedDB) local store for the Shopigo PWA.
// Holds the last server snapshot (products, customers, promos, settings,
// recent sales) plus the outbox of offline-captured sales awaiting push.
import Dexie from 'dexie';

export const db = new Dexie('shopigo_offline');

db.version(1).stores({
  // Server snapshots (server-wins; replaced wholesale on every pull)
  products: 'id',
  categories: 'name',
  customers: 'id',
  promo_codes: 'id, code',
  settings: 'key',
  users: 'id',
  sales_cache: 'id, invoice_no, created_at',
  // Outbox: offline-captured sales awaiting POST /api/sync/push.
  // client_uuid is the idempotency key (unique) shared with the server.
  outbox: '++id, &client_uuid',
  // Sync bookkeeping: lastSync, invseq_<YYMMDD>, ...
  meta: 'key',
});

export async function metaGet(key, fallback = null) {
  try {
    const row = await db.meta.get(key);
    return row ? row.value : fallback;
  } catch {
    return fallback;
  }
}

export async function metaSet(key, value) {
  try {
    await db.meta.put({ key, value });
  } catch {
    /* storage unavailable — non-fatal */
  }
}

// Local invoice numbers for offline sales: L-<YYMMDD>-<seq>.
// Provisional — the server mints the real INV- number when the sale syncs.
export async function nextLocalInvoiceNo() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const day = `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const key = `invseq_${day}`;
  const seq = (Number(await metaGet(key, 0)) || 0) + 1;
  await metaSet(key, seq);
  return `L-${day}-${String(seq).padStart(3, '0')}`;
}
