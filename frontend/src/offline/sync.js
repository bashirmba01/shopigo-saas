// Offline sync engine.
//   pullAll()   — GET /api/sync/pull, replace local snapshots (server-wins)
//   pushOutbox()— POST /api/sync/push, delete acknowledged sales from outbox
//   syncNow()   — push then pull, when online
import { api } from '../api';
import { db, metaSet } from './db';

// Replace the local snapshots with the server state (server-wins).
export async function pullAll() {
  const snap = await api('/api/sync/pull');
  const counts = { products: 0, customers: 0, sales: 0 };

  await db.transaction(
    'rw',
    db.products,
    db.categories,
    db.customers,
    db.promo_codes,
    db.settings,
    db.sales_cache,
    db.meta,
    async () => {
      const products = Array.isArray(snap.products) ? snap.products : [];
      await db.products.clear();
      if (products.length) await db.products.bulkPut(products);
      counts.products = products.length;

      const categories = Array.isArray(snap.categories)
        ? snap.categories
        : [...new Set(products.map((p) => p.category).filter(Boolean))];
      await db.categories.clear();
      if (categories.length) {
        const catRows = categories.map((c) =>
          typeof c === 'string' ? { name: c, pack: 'all', icon: '📦' } : c
        );
        await db.categories.bulkPut(catRows);
      }

      const customers = Array.isArray(snap.customers) ? snap.customers : [];
      await db.customers.clear();
      if (customers.length) await db.customers.bulkPut(customers);
      counts.customers = customers.length;

      const promos = Array.isArray(snap.promo_codes) ? snap.promo_codes : [];
      await db.promo_codes.clear();
      if (promos.length) await db.promo_codes.bulkPut(promos);

      const settings = snap.settings && typeof snap.settings === 'object' ? snap.settings : {};
      await db.settings.clear();
      const srows = Object.entries(settings).map(([key, value]) => ({ key, value }));
      if (srows.length) await db.settings.bulkPut(srows);

      const sales = Array.isArray(snap.sales) ? snap.sales : [];
      await db.sales_cache.clear();
      if (sales.length) await db.sales_cache.bulkPut(sales);
      counts.sales = sales.length;

      await db.meta.put({ key: 'lastSync', value: Date.now() });
      if (snap.server_time) await db.meta.put({ key: 'serverTime', value: snap.server_time });
    }
  );
  return counts;
}

// Push queued offline sales. Idempotent: the server dedupes by client_uuid,
// so entries are deleted locally once the server acknowledges them
// (including {duplicate:true} — the sale already exists server-side).
export async function pushOutbox() {
  const pending = await db.outbox.orderBy('id').toArray();
  if (!pending.length) return { pushed: 0, failed: 0, pending: 0 };

  const res = await api('/api/sync/push', { method: 'POST', body: { sales: pending } });
  const results = Array.isArray(res && res.results) ? res.results : [];
  let pushed = 0;
  let failed = 0;
  for (const r of results) {
    if (r && r.client_uuid && (r.sale_id || r.duplicate)) {
      await db.outbox.where('client_uuid').equals(r.client_uuid).delete();
      pushed += 1;
    } else {
      failed += 1;
    }
  }
  return { pushed, failed, pending: pending.length };
}

// Full sync cycle: push outbox first (so local sales land server-side),
// then pull fresh snapshots. Safe to call on a timer — no-ops when offline.
export async function syncNow() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { offline: true, pushed: 0, failed: 0, pulled: false };
  }
  let push = { pushed: 0, failed: 0 };
  try {
    push = await pushOutbox();
  } catch (err) {
    push = { pushed: 0, failed: 0, pushError: err && err.message };
  }
  let pulled = false;
  let pullError = null;
  try {
    await pullAll();
    pulled = true;
  } catch (err) {
    pullError = err && err.message;
  }
  return { offline: false, ...push, pulled, pullError };
}

export async function outboxCount() {
  try {
    return await db.outbox.count();
  } catch {
    return 0;
  }
}
