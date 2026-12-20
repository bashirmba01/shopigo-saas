// Dexie (IndexedDB) local store for the Shopigo PWA.
// Holds full All-in-One Commercial ERP snapshots & offline mutations
// plus the outbox of offline-captured sales awaiting push.
import Dexie from 'dexie';

export const db = new Dexie('shopigo_offline');

db.version(1).stores({
  products: 'id',
  categories: 'name',
  customers: 'id',
  promo_codes: 'id, code',
  settings: 'key',
  users: 'id',
  sales_cache: 'id, invoice_no, created_at',
  outbox: '++id, &client_uuid',
  meta: 'key',
});

db.version(2).stores({
  products: 'id',
  categories: 'name',
  customers: 'id',
  customer_ledger: 'id, customer_id, date, created_at',
  suppliers: 'id',
  supplier_payments: 'id, supplier_id, created_at',
  purchase_orders: 'id, supplier_id, status, created_at',
  expenses: 'id, category, created_at',
  day_closes: 'date',
  distribution_bookers: 'id',
  distribution_routes: 'id',
  distribution_orders: 'id, status, route_area, booker_id, created_at',
  distribution_trips: 'id, status, started_at',
  chakki_runs: 'id, type, created_at',
  warehouses: 'id',
  stock_transfers: 'id, from_warehouse, to_warehouse, created_at',
  imei_serials: 'id, product_id, serial_no, status',
  promo_codes: 'id, code',
  settings: 'key',
  users: 'id',
  sales_cache: 'id, invoice_no, customer_id, created_at',
  outbox: '++id, &client_uuid',
  meta: 'key',
});

db.version(3).stores({
  products: 'id',
  categories: 'name',
  customers: 'id',
  customer_ledger: 'id, customer_id, date, created_at',
  suppliers: 'id',
  supplier_payments: 'id, supplier_id, created_at',
  purchase_orders: 'id, supplier_id, status, created_at',
  expenses: 'id, category, created_at',
  day_closes: 'date',
  distribution_bookers: 'id',
  distribution_routes: 'id',
  distribution_orders: 'id, status, route_area, booker_id, created_at',
  distribution_trips: 'id, status, started_at',
  chakki_runs: 'id, type, created_at',
  warehouses: 'id',
  stock_transfers: 'id, from_warehouse, to_warehouse, created_at',
  imei_serials: 'id, product_id, serial_no, status',
  promo_codes: 'id, code',
  settings: 'key',
  users: 'id',
  sales_cache: 'id, invoice_no, customer_id, created_at',
  sales_returns: 'id, sale_id, invoice_no, return_no, created_at',
  outbox: '++id, &client_uuid',
  meta: 'key',
});

db.version(4).stores({
  products: 'id',
  categories: 'name',
  customers: 'id',
  customer_ledger: 'id, customer_id, date, created_at',
  suppliers: 'id',
  supplier_payments: 'id, supplier_id, created_at',
  supplier_schedules: 'id, supplier_id, due_date, status, created_at',
  loyalty_transactions: 'id, customer_id, type, created_at',
  shifts: 'id, counter_name, status, started_at',
  price_history: 'id, product_id, created_at',
  purchase_orders: 'id, supplier_id, status, created_at',
  expenses: 'id, category, created_at',
  day_closes: 'date',
  distribution_bookers: 'id',
  distribution_routes: 'id',
  distribution_orders: 'id, status, route_area, booker_id, created_at',
  distribution_trips: 'id, status, started_at',
  chakki_runs: 'id, type, created_at',
  warehouses: 'id',
  stock_transfers: 'id, from_warehouse, to_warehouse, created_at',
  imei_serials: 'id, product_id, serial_no, status',
  promo_codes: 'id, code',
  settings: 'key',
  users: 'id',
  sales_cache: 'id, invoice_no, customer_id, created_at',
  sales_returns: 'id, sale_id, invoice_no, return_no, created_at',
  outbox: '++id, &client_uuid',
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
export async function nextLocalInvoiceNo() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const day = `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const key = `invseq_${day}`;
  const seq = (Number(await metaGet(key, 0)) || 0) + 1;
  await metaSet(key, seq);
  return `L-${day}-${String(seq).padStart(3, '0')}`;
}
