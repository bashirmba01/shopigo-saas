// Offline sync engine.
//   pullAll()   — GET /api/sync/pull, replace local snapshots (server-wins)
//   pushOutbox()— POST /api/sync/push, delete acknowledged sales from outbox
//   syncNow()   — push then pull, when online
import { api } from '../api';
import { db } from './db';
import { pushSnapshotToCloud } from './cloudFallback';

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
      // Server-wins replace: an EMPTY array from the server means the
      // shop really has none (e.g. every product deleted) — clear the
      // local table too. Only skip when the key is absent entirely
      // (older backend), so deletions can never be masked by stale rows.
      const products = Array.isArray(snap.products) ? snap.products : null;
      if (products) {
        await db.products.clear();
        if (products.length) await db.products.bulkPut(products);
      }
      counts.products = products ? products.length : 0;

      const categories = Array.isArray(snap.categories)
        ? snap.categories
        : products
          ? [...new Set(products.map((p) => p.category).filter(Boolean))]
          : null;
      if (categories) {
        const catRows = categories.map((c) =>
          typeof c === 'string' ? { name: c, pack: 'all', icon: '📦' } : c
        );
        await db.categories.clear();
        if (catRows.length) await db.categories.bulkPut(catRows);
      }

      const customers = Array.isArray(snap.customers) ? snap.customers : null;
      if (customers) {
        await db.customers.clear();
        if (customers.length) await db.customers.bulkPut(customers);
      }
      counts.customers = customers ? customers.length : 0;

      const promos = Array.isArray(snap.promo_codes) ? snap.promo_codes : null;
      if (promos) {
        await db.promo_codes.clear();
        if (promos.length) await db.promo_codes.bulkPut(promos);
      }

      const settings = snap.settings && typeof snap.settings === 'object' ? snap.settings : {};
      const srows = Object.entries(settings).map(([key, value]) => ({ key, value }));
      if (srows.length) {
        await db.settings.clear();
        await db.settings.bulkPut(srows);
      }

      const sales = Array.isArray(snap.sales) ? snap.sales : null;
      if (sales) {
        await db.sales_cache.clear();
        if (sales.length) await db.sales_cache.bulkPut(sales);
      }
      counts.sales = sales ? sales.length : 0;

      // Soft-delete tombstones from the backend (ids deleted server-side
      // since the snapshot window). The full replace above already
      // excludes them; apply explicitly so a partial/older snapshot can
      // never resurrect a deleted row.
      const deleted = snap.deleted && typeof snap.deleted === 'object' ? snap.deleted : {};
      const tomb = async (table, ids) => {
        if (Array.isArray(ids) && ids.length) await table.bulkDelete(ids);
      };
      await tomb(db.products, deleted.products);
      await tomb(db.customers, deleted.customers);
      await tomb(db.promo_codes, deleted.promo_codes);

      await db.meta.put({ key: 'lastSync', value: Date.now() });
      if (snap.server_time) await db.meta.put({ key: 'serverTime', value: snap.server_time });
    }
  );
  return counts;
}

export async function pushOutbox() {
  const pending = await db.outbox.orderBy('id').toArray();
  if (!pending.length) {
    // Even without pending outbox sales, ensure cloud sync store stays warm when online
    await pushSnapshotToCloud().catch(() => {});
    return { pushed: 0, failed: 0, pending: 0 };
  }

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
