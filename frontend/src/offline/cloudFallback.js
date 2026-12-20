// Full-Stack Offline-First + Multi-Tenant Cloud Sync Fallback Engine for Shopigo Commercial ERP
// Serves zero-latency Dexie (IndexedDB) persistence on Cloudflare Pages / PWA and synchronizes
// multi-tenant store snapshots cleanly with https://api.mbasofthub.com/api/shopigo/sync*.
import { db, metaGet, metaSet } from './db';
import { getShopigoTenantDomain, isShopigoCloudSaasMode, shopigoSaasService } from '../services/saasSubscriptionService';
import {
  hashPin, makePasswordHash, mergeFallbackUser, publicFallbackUser,
  shouldProvisionSeedPassword, validPinFormat, verifyFallbackPassword, verifyFallbackPin,
} from '../utils/userPin';
import { buildSaasRenewPayload, isTenantTokenUsable, renewAuthHeaders, saasStatusToBilling } from '../utils/subscriptionRenew';
import { applyVariantSale, applyVariantReturn, hasVariants } from '../utils/variantStock';
import { fefoPick, addBatch, productBatches } from '../utils/fefo';
import {
  profitByProduct, profitByCategory, stockInsights, loyaltyEarnPoints, loyaltyRedeem,
  scheduleDueState, scheduleSummary, shiftExpectedCash, shiftDifference, priceChanges, round2,
} from '../utils/advanced';
import { provisionOfflineVerifier, verifyOfflineLogin } from './offlineAuth';
import { getActiveShopigoPack, getProductPack, packMatches, normalizeShopigoPack } from '../utils/packFilter';
import { defaultCategoriesForPack } from '../utils/packs.js';
import { validateSaleSerials } from '../utils/serialSale.js';
import {
  SAMPLE_PRODUCTS,
  SAMPLE_CUSTOMERS,
  SAMPLE_CUSTOMER_LEDGER,
  SAMPLE_CATEGORIES,
  SAMPLE_SUPPLIERS,
  SAMPLE_EXPENSES,
  SAMPLE_PURCHASE_ORDERS,
  SAMPLE_BOOKERS,
  SAMPLE_ROUTES,
  SAMPLE_DISTRIBUTION_ORDERS,
  SAMPLE_WAREHOUSES,
  SAMPLE_IMEI_SERIALS,
} from './sampleData';

const CLOUD_SYNC_BASE = 'https://api.mbasofthub.com';

// ---- Tenant credential for SaaS endpoints (renew-request etc.) ----
// verify-tenant-login returns a tenant_session JWT (tenantToken). It is
// stored tenant-scoped at login; the SaaS cache license key is the
// fallback credential, and /api/saas/tenant-token/refresh exchanges it
// for a fresh token when the stored one expires.
function tenantTokenKey() {
  return `shopigo_tenant_token::${getShopigoTenantDomain()}`;
}
function storeTenantToken(token) {
  if (!token || typeof localStorage === 'undefined') return;
  try { localStorage.setItem(tenantTokenKey(), String(token)); } catch {}
}
function getStoredTenantToken() {
  if (typeof localStorage === 'undefined') return '';
  try { return localStorage.getItem(tenantTokenKey()) || ''; } catch { return ''; }
}
function getCachedLicenseKey() {
  try { return shopigoSaasService.getSaasCache()?.licenseKey || ''; } catch { return ''; }
}
async function refreshTenantToken() {
  const licenseKey = getCachedLicenseKey();
  const tenantToken = getStoredTenantToken();
  if (!licenseKey && !isTenantTokenUsable(tenantToken)) return '';
  try {
    const res = await fetch(`${CLOUD_SYNC_BASE}/api/saas/tenant-token/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...renewAuthHeaders({ tenantToken, licenseKey }) },
      body: JSON.stringify({ domain: getShopigoTenantDomain() }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.tenantToken) {
      storeTenantToken(data.tenantToken);
      return data.tenantToken;
    }
  } catch {}
  return '';
}

// Direct delivery of a renewal request to the SaaS backend. Returns
// { delivered: 'sent' | 'already-pending' } on server acceptance, throws
// a status-carrying error on definitive 4xx rejection, and returns null
// when delivery could not be attempted/completed (offline, 5xx, network)
// so the caller queues it for later.
async function deliverRenewRequest(request) {
  if (!isShopigoCloudSaasMode()) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const domain = getShopigoTenantDomain();
  const payload = buildSaasRenewPayload(domain, request.months, request.ref || '');
  const attempt = async (tenantToken) => {
    const res = await fetch(`${CLOUD_SYNC_BASE}/api/saas/renew-request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-domain': domain,
        ...renewAuthHeaders({ tenantToken, licenseKey: getCachedLicenseKey() }),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    return { res, data };
  };
  let tenantToken = getStoredTenantToken();
  if (!isTenantTokenUsable(tenantToken)) tenantToken = (await refreshTenantToken()) || tenantToken;
  let { res, data } = await attempt(tenantToken);
  if (res.status === 401) {
    const fresh = await refreshTenantToken();
    if (fresh) ({ res, data } = await attempt(fresh));
  }
  if (res.ok && data?.ok) {
    return { delivered: data.alreadyPending ? 'already-pending' : 'sent', requestId: data.requestId, alreadyPending: Boolean(data.alreadyPending) };
  }
  if (res.status >= 400 && res.status < 500 && res.status !== 401) {
    const err = new Error(data?.error || `Renewal request rejected (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  return null;
}

// Flush a locally queued renewal request after login / reconnect.
async function flushQueuedRenewal() {
  try {
    const row = await db.settings.get('renewal_request_pending').catch(() => null);
    if (!row?.value) return;
    const queued = JSON.parse(row.value);
    if (!queued || queued.delivered === 'sent' || queued.delivered === 'already-pending') return;
    const out = await deliverRenewRequest(queued);
    if (out) {
      await db.settings.put({
        key: 'renewal_request_pending',
        value: JSON.stringify({ ...queued, delivered: out.delivered, requestId: out.requestId || null }),
      }).catch(() => {});
    }
  } catch {}
}

let seeded = false;
let initialCloudPullPromise = null;
let pushTimer = null;

function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function localDateKey(val) {
  if (!val) return '';
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dt = new Date(s);
  return Number.isNaN(dt.getTime()) ? s.slice(0, 10) : todayKey(dt);
}

function parseUrl(rawPath) {
  const [cleanPath, qs] = String(rawPath || '').split('?');
  const params = new URLSearchParams(qs || '');
  return { cleanPath, params };
}

function calcDistOrderTotal(o) {
  if (Array.isArray(o?.items) && o.items.length > 0) {
    const sum = o.items.reduce(
      (s, it) =>
        s +
        Number(
          it.line_total ??
            it.amount ??
            ((Number(it.qty ?? it.total_units ?? 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))
        ),
      0
    );
    return Math.round(sum * 100) / 100;
  }
  return Math.round(Number(o?.total || 0) * 100) / 100;
}

function daysBetween(dateStr, refNow = Date.now()) {
  const ts = new Date(dateStr || refNow).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((refNow - ts) / 86400000));
}

// FIFO Receivable Aging: settles oldest debits first using total payments/credits
export function computeCustomerAging(ledgerRows = [], fallbackBalance = 0) {
  const sorted = [...ledgerRows].sort(
    (a, b) => new Date(a.date || a.created_at) - new Date(b.date || b.created_at)
  );
  const debits = [];
  let totalCredit = 0;
  for (const row of sorted) {
    const d = Number(row.debit || 0);
    const c = Number(row.credit || 0);
    if (d > 0) debits.push({ date: row.date || row.created_at, amount: d });
    if (c > 0) totalCredit += c;
  }

  let remCredit = totalCredit;
  const openItems = [];
  for (const d of debits) {
    if (remCredit >= d.amount) {
      remCredit -= d.amount;
    } else {
      openItems.push({ date: d.date, amount: d.amount - remCredit });
      remCredit = 0;
    }
  }

  const aging = {
    current_0_15: 0,
    bucket_16_30: 0,
    bucket_31_60: 0,
    bucket_60_plus: 0,
    oldest_days: 0,
  };

  const now = Date.now();
  for (const it of openItems) {
    const age = daysBetween(it.date, now);
    if (age > aging.oldest_days) aging.oldest_days = age;
    if (age <= 15) aging.current_0_15 += it.amount;
    else if (age <= 30) aging.bucket_16_30 += it.amount;
    else if (age <= 60) aging.bucket_31_60 += it.amount;
    else aging.bucket_60_plus += it.amount;
  }

  const totalOpen =
    aging.current_0_15 + aging.bucket_16_30 + aging.bucket_31_60 + aging.bucket_60_plus;
  if (totalOpen === 0 && Number(fallbackBalance) > 0) {
    aging.current_0_15 = Number(fallbackBalance);
  }
  return aging;
}

const SYNC_TABLE_KEYS = [
  'products',
  'categories',
  'customers',
  'customer_ledger',
  'suppliers',
  'supplier_payments',
  'purchase_orders',
  'expenses',
  'day_closes',
  'distribution_bookers',
  'distribution_routes',
  'distribution_orders',
  'distribution_trips',
  'warehouses',
  'stock_transfers',
  'imei_serials',
  'chakki_runs',
  'sales_cache',
  'sales_returns',
  'settings',
  'users', // PIN hashes (never plaintext) sync so counter PINs work per-tenant, not per-device
  'loyalty_transactions',
  'supplier_schedules',
  'shifts',
  'price_history',
];

export async function pushSnapshotToCloud() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, offline: true };
  try {
    const tenantId = getShopigoTenantDomain();
    const tables = {};
    for (const key of SYNC_TABLE_KEYS) {
      if (!db[key]) continue;
      if (key === 'settings') {
        const srows = await db.settings.toArray();
        tables.settings = srows.reduce((acc, r) => {
          acc[r.key] = r.value;
          return acc;
        }, {});
      } else {
        tables[key] = await db[key].toArray();
      }
    }
    const res = await fetch(`${CLOUD_SYNC_BASE}/api/shopigo/sync-batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-domain': tenantId,
      },
      body: JSON.stringify({
        tenant_id: tenantId,
        tables,
        products: tables.products || [],
        sales: tables.sales_cache || [],
      }),
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = await res.json().catch(() => ({ ok: true }));
    await metaSet('lastCloudPush', Date.now());
    return data;
  } catch {
    return { ok: false };
  }
}

export function scheduleCloudSync() {
  if (typeof window === 'undefined') return;
  if (pushTimer) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    void pushSnapshotToCloud();
  }, 1500);
}

async function normalizeAndBackfillCatalog() {
  // Normalize legacy Hardware sample tags ('retail' -> 'hardware') & isolate Electronics in existing DBs
  const legacyHardware = ['prd_hrd_1', 'prd_hrd_2', 'prd_hrd_3'];
  for (const pid of legacyHardware) {
    const p = await db.products.get(pid);
    if (p && p.pack === 'retail') {
      await db.products.update(pid, { pack: 'hardware' });
    }
  }
  for (const elcId of ['prd_elc_1', 'prd_elc_2']) {
    const ep = await db.products.get(elcId);
    if (ep && ep.pack === 'all') {
      await db.products.update(elcId, { pack: 'electronics' });
    }
  }
  const allProds = await db.products.toArray();
  for (const p of allProds) {
    if (p.pack === 'all' && ((p.sku || '').toLowerCase().startsWith('elc-') || (p.category || '').toLowerCase().includes('electronics'))) {
      await db.products.update(p.id, { pack: 'electronics' });
    }
  }
  for (const catName of ['Tools & Machinery', 'Sanitary & Pipes', 'Paints & Chemicals']) {
    const c = await db.categories.get(catName);
    if (c && c.pack === 'retail') {
      await db.categories.update(catName, { pack: 'hardware' });
    }
  }
  const elcCat = await db.categories.get('Electronics & Mobiles');
  if (elcCat && elcCat.pack === 'all') {
    await db.categories.update('Electronics & Mobiles', { pack: 'electronics' });
  }
  // Distribution sample SKUs / suite categories are DEMO data: only
  // backfill them when demo data was explicitly loaded (Round 11 —
  // fresh shops start empty, no silent sample injection).
  if (await isDemoLoaded()) {
    for (const dstProd of SAMPLE_PRODUCTS.filter((sp) => sp.pack === 'distribution')) {
      const ex = await db.products.get(dstProd.id);
      if (!ex) await db.products.put(dstProd);
    }
    for (const sCat of SAMPLE_CATEGORIES) {
      const exCat = await db.categories.get(sCat.name);
      if (!exCat) await db.categories.put(sCat);
    }
  }
  // Upgrade legacy tenant rows (service SKUs, Lipstick shade variants, PO-2026-001 subtotal reconciliation)
  for (const p of allProds) {
    const nm = String(p.name || '').toLowerCase();
    if (p.id === 'prd_gro_3' && p.category === 'Pulses & Oil') {
      await db.products.update(p.id, { category: 'Rice & Flour' });
    }
    if (p.id === 'prd_chk_4' || p.sku === 'CHK-008' || nm.includes('grinding service') || nm.includes('پسائی اجرت')) {
      if (!p.is_service || Number(p.stock_qty || 0) >= 9000) {
        await db.products.update(p.id, { is_service: true, stock_qty: 0 });
      }
    }
    if (nm.includes('lipstick') && (!Array.isArray(p.variants) || p.variants.length === 0)) {
      await db.products.update(p.id, {
        variants: [
          { id: 'var_lip_01', variant_name: 'Shade #01 — Ruby Red', size: '01', color: 'Ruby Red', price: Number(p.sale_rate) || 650, wholesale_price: Number(p.wholesale_rate) || 560, stock_qty: 12 },
          { id: 'var_lip_02', variant_name: 'Shade #02 — Nude Pink', size: '02', color: 'Nude Pink', price: Number(p.sale_rate) || 650, wholesale_price: Number(p.wholesale_rate) || 560, stock_qty: 10 },
          { id: 'var_lip_03', variant_name: 'Shade #03 — Berry Plum', size: '03', color: 'Berry Plum', price: Number(p.sale_rate) || 650, wholesale_price: Number(p.wholesale_rate) || 560, stock_qty: 10 },
          { id: 'var_lip_04', variant_name: 'Shade #04 — Coral Rose', size: '04', color: 'Coral Rose', price: Number(p.sale_rate) || 650, wholesale_price: Number(p.wholesale_rate) || 560, stock_qty: 8 },
        ],
      });
    }
  }
  const po1 = await db.purchase_orders.get('po_1');
  if (po1 && Array.isArray(po1.items) && po1.items.length > 0) {
    const exactSum = po1.items.reduce((s, it) => s + (Number(it.qty || 0) * Number(it.rate || 0)), 0);
    if (exactSum > 0 && Math.abs(Number(po1.total || 0) - exactSum) > 0.5) {
      await db.purchase_orders.update('po_1', { total: exactSum, subtotal: exactSum });
    }
  }
  const distOrders = await db.distribution_orders.toArray();
  for (const dOrd of distOrders) {
    const exactDistTotal = calcDistOrderTotal(dOrd);
    if (Array.isArray(dOrd.items) && dOrd.items.length > 0 && Math.abs(Number(dOrd.total || 0) - exactDistTotal) > 0.01) {
      await db.distribution_orders.update(dOrd.id, { total: exactDistTotal });
    }
  }
}

export async function pullRemoteShopigoSnapshot() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const tenantId = getShopigoTenantDomain();
    const res = await fetch(
      `${CLOUD_SYNC_BASE}/api/shopigo/sync?tenant_id=${encodeURIComponent(tenantId)}`,
      { headers: { 'x-tenant-domain': tenantId } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const tables = data?.tables;
    if (tables && typeof tables === 'object' && Object.keys(tables).length > 0) {
      for (const [k, rows] of Object.entries(tables)) {
        if (!db[k]) continue;
        if (k === 'settings' && rows && typeof rows === 'object' && !Array.isArray(rows)) {
          const srows = Object.entries(rows).map(([key, value]) => ({ key, value }));
          if (srows.length) {
            await db.settings.clear();
            await db.settings.bulkPut(srows);
          }
        } else if (Array.isArray(rows) && rows.length > 0) {
          // Non-destructive merge by primary key (never wipe local rows missing from remote snapshot — N1)
          const existing = await db[k].toArray().catch(() => []);
          const byId = new Map(existing.map((x) => [x.id ?? x.key, x]));
          const merged = [...existing];
          for (const row of rows) {
            const rid = row?.id ?? row?.key;
            if (rid === undefined || rid === null) continue;
            const prev = byId.get(rid);
            if (!prev) {
              merged.push(row);
            } else {
              const pTs = new Date(prev.updated_at || prev.created_at || 0).getTime();
              const rTs = new Date(row.updated_at || row.created_at || 0).getTime();
              if (rTs >= pTs) {
                const idx = merged.findIndex((m) => (m.id ?? m.key) === rid);
                if (idx >= 0) merged[idx] = row;
              }
            }
          }
          await db[k].bulkPut(merged);
        }
      }
      await normalizeAndBackfillCatalog();
      await metaSet('lastCloudPull', Date.now());
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shopigo_products_updated'));
      }
      return data;
    }
    return data;
  } catch {
    return null;
  }
}

// ---------- Demo data (explicit opt-in only, Round 11) ----------
// Fresh shops start EMPTY. Sample products/customers/khata load only
// when the owner taps "Demo data load karo", and "Demo data saaf karo"
// removes exactly the sample rows (by their sample ids) again.
const DEMO_TABLES = [
  ['products', SAMPLE_PRODUCTS],
  ['customers', SAMPLE_CUSTOMERS],
  ['customer_ledger', SAMPLE_CUSTOMER_LEDGER],
  ['suppliers', SAMPLE_SUPPLIERS],
  ['expenses', SAMPLE_EXPENSES],
  ['purchase_orders', SAMPLE_PURCHASE_ORDERS],
  ['distribution_bookers', SAMPLE_BOOKERS],
  ['distribution_routes', SAMPLE_ROUTES],
  ['distribution_orders', SAMPLE_DISTRIBUTION_ORDERS],
  ['imei_serials', SAMPLE_IMEI_SERIALS],
];

export async function isDemoLoaded() {
  try {
    if (await metaGet('demo_loaded', false)) return true;
    // Tenants auto-seeded before Round 11 have sample rows but no flag.
    const probe = await db.products.get(SAMPLE_PRODUCTS[0].id).catch(() => null);
    return Boolean(probe);
  } catch {
    return false;
  }
}

/**
 * Seed the default categories for a business pack (idempotent upsert by
 * category name). Called on onboarding finish and on every pack switch
 * so a fresh shop of any type starts with its own categories, while
 * switching types never deletes existing categories or products.
 */
export async function seedPackCategories(packId) {
  const cats = defaultCategoriesForPack(packId);
  if (!cats.length || !db.categories) return { seeded: 0 };
  let seeded = 0;
  for (const c of cats) {
    const existing = await db.categories.get(c.name).catch(() => null);
    if (!existing) {
      await db.categories.put(c).catch(() => {});
      seeded += 1;
    }
  }
  if (seeded > 0) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shopigo_products_updated'));
    }
    scheduleCloudSync();
  }
  return { seeded };
}

export async function loadDemoData() {
  for (const [table, rows] of DEMO_TABLES) {
    if (db[table] && rows?.length) await db[table].bulkPut(rows);
  }
  await db.categories.bulkPut(SAMPLE_CATEGORIES);
  await db.warehouses.bulkPut(SAMPLE_WAREHOUSES);
  await metaSet('demo_loaded', true);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shopigo_products_updated'));
  }
  scheduleCloudSync();
}

export async function clearDemoData() {
  for (const [table, rows] of DEMO_TABLES) {
    if (!db[table] || !rows?.length) continue;
    const ids = rows.map((r) => r.id).filter(Boolean);
    if (ids.length) await db[table].bulkDelete(ids);
  }
  // Sample categories go only when no remaining product uses them.
  const remaining = await db.products.toArray().catch(() => []);
  const usedCats = new Set(remaining.map((p) => p.category).filter(Boolean));
  for (const cat of SAMPLE_CATEGORIES) {
    if (!usedCats.has(cat.name)) await db.categories.delete(cat.name).catch(() => {});
  }
  // wh_shop is the system counter warehouse — keep it.
  await db.warehouses.bulkDelete(SAMPLE_WAREHOUSES.map((w) => w.id).filter((id) => id !== 'wh_shop')).catch(() => {});
  await metaSet('demo_loaded', false);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shopigo_products_updated'));
  }
  scheduleCloudSync();
}

export async function ensureDexieSeeded() {
  if (seeded) return;
  try {
    const prodCount = await db.products.count();
    if (prodCount === 0) {
      // Fresh shop: settings defaults only — NO sample products,
      // customers or khata. Demo data is an explicit owner action.
      const settingsCount = await db.settings.count().catch(() => 0);
      if (settingsCount === 0) {
        await db.settings.bulkPut([
          { key: 'store_name', value: localStorage.getItem('shopigo_store_name') || '' },
          { key: 'business_pack', value: 'grocery' },
          { key: 'currency', value: 'PKR' },
          { key: 'tax_rate', value: '0' },
          { key: 'loyalty_rate', value: '100' },
          { key: 'loyalty_enabled', value: 'true' },
          { key: 'loyalty_point_value', value: '1' },
          { key: 'loyalty_min_redeem', value: '0' },
          { key: 'loyalty_expiry_days', value: '0' },
        ]);
      }
    } else {
      await normalizeAndBackfillCatalog();
    }

    // Pull latest remote multi-tenant cloud snapshot once per session so first-load Dashboard & Reports match immediately
    if (typeof navigator !== 'undefined' && navigator.onLine && !initialCloudPullPromise) {
      initialCloudPullPromise = Promise.race([
        pullRemoteShopigoSnapshot().catch(() => null),
        new Promise((resolve) => setTimeout(resolve, 4500)),
      ]);
      await initialCloudPullPromise;
    }

    seeded = true;
  } catch (err) {
    console.warn('Dexie seed warning:', err);
  }
}

ensureDexieSeeded().catch(() => {});

async function getSettingsMap() {
  const rows = await db.settings.toArray();
  const activePack = normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery');
  const defaultExp = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const map = {
    store_name: localStorage.getItem('shopigo_store_name') || '',
    store_address: localStorage.getItem('shopigo_store_address') || '',
    store_phone: localStorage.getItem('shopigo_store_phone') || '',
    store_whatsapp: localStorage.getItem('shopigo_store_whatsapp') || '',
    store_email: '',
    business_pack: activePack,
    cashmemo_preset: activePack,
    currency: localStorage.getItem('shopigo_currency') || 'PKR',
    tax_rate: '0',
    loyalty_rate: '100',
    loyalty_enabled: 'true',
    loyalty_point_value: '1',
    loyalty_min_redeem: '0',
    loyalty_expiry_days: '0',
    country_code: localStorage.getItem('shopigo_country_code') || '',
    country_phone_code: localStorage.getItem('shopigo_country_phone_code') || '92',
    onboarded: '1',
    subscription_status: 'active',
    subscription_plan: 'Cloud SaaS ERP',
    subscription_expiry: defaultExp,
  };
  for (const r of rows) {
    if (r.value !== undefined && r.value !== null && String(r.value) !== '') {
      map[r.key] = r.value;
    } else if (!(r.key in map)) {
      map[r.key] = r.value;
    }
  }
  if (!map.subscription_expiry) map.subscription_expiry = defaultExp;
  // Self-heal a stale subscription mirror: for SaaS tenants the MBA
  // SoftHub SaaS record (cached by shopigoSaasService) outranks settings
  // rows written by older builds — a pre-fix 'expired'/'trial' mirror must
  // not gate a tenant whose SaaS trial runs to a future date.
  if (isShopigoCloudSaasMode()) {
    const billing = saasStatusToBilling(shopigoSaasService.getSaasCache());
    if (billing) {
      map.subscription_status = billing.status;
      map.subscription_plan = billing.plan_name;
      if (billing.expires_at) map.subscription_expiry = billing.expires_at;
    }
  }
  // Generic product defaults from old seeds are not the shop's name: treat
  // them as unset so the tenant's real business name (synced into
  // shopigo_store_name at login/settings fetch) is what shows.
  const GENERIC_STORE_NAMES = new Set([
    'shopigo', 'shopigo erp', 'shopigo pos', 'shopigo store',
    'shopigo demo store', 'shopigo enterprise pos',
    'shopigo commercial pos', 'shopigo commercial erp',
  ]);
  if (GENERIC_STORE_NAMES.has(String(map.store_name || '').trim().toLowerCase())) {
    map.store_name = '';
  }
  return map;
}

export async function handleCloudFallback(path, method, body) {
  await ensureDexieSeeded();
  const { cleanPath, params } = parseUrl(path);
  const m = String(method || 'GET').toUpperCase();

  // Seed rows MUST be written to db.users: previously the GET returned
  // hardcoded admin/cashier rows without persisting them, so a PUT
  // (Dexie update on a missing key) silently no-oped — a Counter PIN
  // "saved" with a success toast yet never persisted (table stayed "—").
  const ensureFallbackUsers = async () => {
    const count = await db.users.count().catch(() => 0);
    if (!count) {
      const now = new Date().toISOString();
      await db.users.bulkPut([
        { id: 'usr_admin', username: 'admin', role: 'admin', is_active: true, created_at: now, updated_at: now },
        { id: 'usr_cashier', username: 'cashier', role: 'cashier', is_active: true, created_at: now, updated_at: now },
      ]);
    }
  };

  // Seed rows start WITHOUT a password (no default credential exists).
  // When a real credential is proven (cloud login, or offline-verifier
  // login), provision the salted hash onto the seed row so later
  // fallback password logins verify against db.users. Never overwrites
  // an existing (user-changed) hash; seed usernames only.
  const provisionSeedPassword = async (username, password) => {
    try {
      await ensureFallbackUsers();
      const users = await db.users.toArray();
      const row = users.find((x) => String(x.username || '').trim().toLowerCase() === username);
      if (!shouldProvisionSeedPassword(row, username)) return;
      const pair = await makePasswordHash(password);
      await db.users.put({ ...row, ...pair, updated_at: new Date().toISOString() });
      scheduleCloudSync();
    } catch { /* provisioning is best-effort; login already succeeded */ }
  };

  const verifyLocalPassword = async (username, password) => {
    await ensureFallbackUsers();
    const users = await db.users.toArray();
    const row = users.find((x) => String(x.username || '').trim().toLowerCase() === username);
    if (!row || !(await verifyFallbackPassword(row, password))) return null;
    return {
      id: row.id,
      username: row.username,
      role: row.role || 'cashier',
      tenant_id: getShopigoTenantDomain(),
      branch_id: row.branch_id || 'br_main',
    };
  };

  // 1. Auth Login — fail closed. There are NO hardcoded or guessable
  // credentials. Legitimate paths only:
  //   a) Cloud tenant verification (server-side check at api.mbasofthub.com)
  //      — on success the offline verifier + seed password hash are
  //      provisioned for later offline logins.
  //   b) Local fallback: db.users salted password_hash, then the offline
  //      verifier (lockout + expiry). Reached only when the cloud check
  //      could not decide (network error / 5xx / no cloud account). A
  //      reachable server that knows the tenant and rejects the password
  //      is a DEFINITIVE rejection — a stale local credential must not
  //      override it.
  if (cleanPath === '/api/auth/login' && m === 'POST') {
    const { username, password } = body || {};
    const u = String(username || '').trim().toLowerCase();
    const p = String(password || '');

    if (u && p) {
      try {
        const res = await fetch(`${CLOUD_SYNC_BASE}/api/saas/verify-tenant-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ domain: getShopigoTenantDomain(), username: u, password: p }),
        });
        const d = await res.json().catch(() => null);
        if (res.ok && d?.authenticated) {
          const user = {
            id: d.user?.id || d.id || `usr_${u}`,
            username: d.username || d.user?.username || String(username).trim(),
            role: d.role || d.user?.role || 'admin',
            tenant_id: d.tenant_id || d.tenant?.id || getShopigoTenantDomain(),
            branch_id: d.branch_id || 'br_main',
            phone: d.phone || d.tenant?.phone || null,
          };
          await provisionOfflineVerifier(u, p, user);
          await provisionSeedPassword(u, p);
          // Keep the tenant_session JWT for SaaS endpoints (renewal
          // requests) and flush any renewal queued while offline.
          storeTenantToken(d.tenantToken || d.token || '');
          void flushQueuedRenewal();
          // Tenant shop name becomes the store name until the owner
          // renames it in Settings (never a generic placeholder).
          const shopName = d.shopName || d.tenant?.business_name || d.business_name || '';
          if (shopName && !localStorage.getItem('shopigo_store_name')) {
            localStorage.setItem('shopigo_store_name', shopName);
          }
          return { token: `shopigo_cloud_session_${u}_${Date.now()}`, user, cloud_verified: true };
        }
        if (res.status === 401 || res.status === 403 || d?.rejected
          || (res.ok && d && d.authenticated === false && d.hasCloudAccount === true)) {
          const err = new Error('Invalid username or password');
          err.status = 401;
          throw err;
        }
      } catch (err) {
        if (err && err.status === 401) throw err;
        // Network/unexpected error: fall through to local verification.
      }
    }

    const localProfile = u && p ? await verifyLocalPassword(u, p) : null;
    if (localProfile) {
      return { token: `shopigo_offline_session_${u}_${Date.now()}`, user: localProfile, offline: true };
    }
    const profile = await verifyOfflineLogin(u, p);
    await provisionSeedPassword(u, p);
    return { token: `shopigo_offline_session_${u}_${Date.now()}`, user: profile, offline: true };
  }

  // 2. Settings
  if (cleanPath === '/api/settings') {
    if (m === 'PUT' && body) {
      if (body.store_name !== undefined) localStorage.setItem('shopigo_store_name', String(body.store_name));
      if (body.store_address !== undefined) localStorage.setItem('shopigo_store_address', String(body.store_address));
      if (body.store_phone !== undefined) localStorage.setItem('shopigo_store_phone', String(body.store_phone));
      if (body.store_whatsapp !== undefined) localStorage.setItem('shopigo_store_whatsapp', String(body.store_whatsapp));
      if (body.business_pack) localStorage.setItem('shopigo_active_pack', body.business_pack);
      if (body.currency) localStorage.setItem('shopigo_currency', body.currency);
      localStorage.setItem('shopigo_onboarded', '1');
      if (body.key !== undefined) {
        await db.settings.put({ key: String(body.key), value: body.value === undefined ? '' : String(body.value) });
      } else {
        for (const [k, v] of Object.entries(body)) {
          await db.settings.put({ key: k, value: v === undefined || v === null ? '' : String(v) });
        }
      }
      scheduleCloudSync();
      return { ok: true };
    }
    return await getSettingsMap();
  }

  // 3. Users (ensureFallbackUsers defined above, before Auth Login)
  if (cleanPath === '/api/auth/pin-login' && m === 'POST') {
    await ensureFallbackUsers();
    const pin = String(body?.pin ?? '');
    const users = await db.users.toArray();
    let matched = null;
    for (const u of users) {
      if (await verifyFallbackPin(u, pin)) { matched = u; break; }
    }
    if (!matched) {
      const err = new Error('Wrong PIN');
      err.status = 401;
      throw err;
    }
    // Upgrade a legacy plaintext PIN row to a hash on first good login.
    if (!matched.pin_hash && matched.pin) {
      await db.users.put(mergeFallbackUser(matched, {}, await hashPin(matched.username, pin)));
    }
    return {
      token: `shopigo_pin_session_${matched.username}_${Date.now()}`,
      user: {
        id: matched.id,
        username: matched.username,
        role: matched.role || 'cashier',
        tenant_id: getShopigoTenantDomain(),
        branch_id: matched.branch_id || 'br_main',
      },
    };
  }
  if (cleanPath === '/api/users' || cleanPath.startsWith('/api/users/')) {
    await ensureFallbackUsers();
    if (m === 'POST') {
      if (body?.pin && !validPinFormat(body.pin)) {
        const err = new Error('PIN must be 4 to 6 digits');
        err.status = 400;
        throw err;
      }
      const username = String(body?.username || 'staff').trim();
      const u = {
        id: `usr_${Date.now()}`,
        username,
        role: body?.role || 'cashier',
        phone: body?.phone || null,
        assigned_route: body?.assigned_route || null,
        vehicle_no: body?.vehicle_no || null,
        vehicle_type: body?.vehicle_type || null,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (body?.pin) u.pin_hash = await hashPin(username, body.pin);
      if (body?.password) Object.assign(u, await makePasswordHash(body.password));
      await db.users.put(u);
      scheduleCloudSync();
      return { ok: true, id: u.id, user: publicFallbackUser(u) };
    }
    if (m === 'PUT') {
      const id = cleanPath.replace('/api/users/', '');
      if (body?.pin && !validPinFormat(body.pin)) {
        const err = new Error('PIN must be 4 to 6 digits');
        err.status = 400;
        throw err;
      }
      const existing = await db.users.get(id);
      const base = existing || {
        id,
        username: String(body?.username || id).trim(),
        role: 'cashier',
        is_active: true,
        created_at: new Date().toISOString(),
      };
      let pinHash;
      if (body && body.pin !== undefined) {
        pinHash = body.pin ? await hashPin(base.username, body.pin) : null;
      }
      // Password: only a non-empty value changes it (blank = keep current,
      // matching the backend users route).
      let passwordHash;
      if (body?.password) passwordHash = await makePasswordHash(body.password);
      const merged = { ...mergeFallbackUser(base, body || {}, pinHash, passwordHash), updated_at: new Date().toISOString() };
      await db.users.put(merged); // upsert — never a silent no-op
      scheduleCloudSync();
      return { ok: true, user: publicFallbackUser(merged) };
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/users/', '');
      await db.users.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
    const list = await db.users.toArray();
    return list.map(publicFallbackUser);
  }

  // 3b. Billing (subscription card + renewal requests)
  // SaaS tenants: the MBA SoftHub SaaS record (api.mbasofthub.com
  // /api/saas/status) is the source of truth. Previously this path fell
  // through to the `{ ok: true }` tail, which the Settings card treated
  // as "billing answered" and rendered Expired / — for live trials.
  if (cleanPath === '/api/billing/status' && m === 'GET') {
    if (isShopigoCloudSaasMode()) {
      await shopigoSaasService.syncSaasDomainStatus().catch(() => null);
      const billing = saasStatusToBilling(shopigoSaasService.getSaasCache());
      if (billing) {
        // Mirror into settings rows so offline renders agree with SaaS.
        await db.settings.bulkPut([
          { key: 'subscription_status', value: billing.status },
          { key: 'subscription_plan', value: billing.plan_name },
          { key: 'subscription_expiry', value: billing.expires_at || '' },
        ]).catch(() => {});
        return billing;
      }
    }
    const map = await getSettingsMap();
    return {
      plan_name: map.subscription_plan || '1-Month Free Trial',
      status: map.subscription_status || 'trial',
      expires_at: map.subscription_expiry || '',
      trial_ends_at: map.subscription_expiry || '',
    };
  }
  if (cleanPath === '/api/billing/renew-request' && m === 'POST') {
    const months = Number(body?.months);
    if (!Number.isInteger(months) || months < 1 || months > 36) {
      const err = new Error('months must be an integer between 1 and 36');
      err.status = 400;
      throw err;
    }
    const request = {
      months,
      ref: body?.ref ? String(body.ref).slice(0, 120) : null,
      status: 'pending',
      created_at: new Date().toISOString(),
    };
    // Direct delivery to the SaaS backend with tenant credentials
    // (tenant token / license key, one refresh retry on 401). A
    // definitive 4xx rejection surfaces honestly; offline/5xx/network
    // falls back to the local queue below.
    let delivered = 'queued';
    let requestId = null;
    let alreadyPending = false;
    const out = await deliverRenewRequest(request);
    if (out) {
      delivered = out.delivered;
      requestId = out.requestId || null;
      alreadyPending = out.alreadyPending;
    }
    // Persist + cloud-sync the request so the owner can act on it; the
    // subscription itself only changes after owner approval.
    await db.settings.put({
      key: 'renewal_request_pending',
      value: JSON.stringify({ ...request, delivered, requestId }),
    }).catch(() => {});
    scheduleCloudSync();
    return { ok: true, ...request, delivered, requestId, alreadyPending };
  }

  // 4. License / Edition Status
  if (cleanPath === '/api/license/edition-info' || cleanPath === '/api/license/status') {
    return {
      ok: true,
      active_pack: localStorage.getItem('shopigo_active_pack') || 'grocery',
      trial_active: false,
      mode: 'saas',
      status: 'active',
    };
  }

  // 5. Warehouses & Godown Stock Transfers
  if (cleanPath === '/api/warehouses') {
    if (m === 'POST') {
      const w = { id: body?.id || `wh_${Date.now()}`, ...body, created_at: new Date().toISOString() };
      await db.warehouses.put(w);
      scheduleCloudSync();
      return w;
    }
    return await db.warehouses.toArray();
  }

  if (cleanPath === '/api/stock-transfers') {
    if (m === 'POST') {
      const { product_id, from_warehouse, to_warehouse, qty, note } = body || {};
      const amount = Math.max(0, Number(qty) || 0);
      const prod = await db.products.get(product_id);
      if (!prod || !amount || from_warehouse === to_warehouse) {
        const err = new Error('Invalid product or transfer quantity');
        err.status = 400;
        throw err;
      }
      const ws = { wh_shop: Number(prod.stock_qty || 0), wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
      const avail = Number(ws[from_warehouse] || 0);
      if (avail < amount) {
        const err = new Error(`Insufficient stock in source godown (${avail} available)`);
        err.status = 400;
        throw err;
      }
      ws[from_warehouse] = avail - amount;
      ws[to_warehouse] = Number(ws[to_warehouse] || 0) + amount;
      const totalStock = Object.values(ws).reduce((s, v) => s + (Number(v) || 0), 0);
      await db.products.update(product_id, { warehouse_stocks: ws, stock_qty: totalStock });

      const transfer = {
        id: `trf_${Date.now()}`,
        product_id,
        product_name: prod.name,
        from_warehouse,
        to_warehouse,
        qty: amount,
        note: note || '',
        created_at: new Date().toISOString(),
      };
      await db.stock_transfers.put(transfer);
      scheduleCloudSync();
      return { ok: true, transfer, warehouse_stocks: ws };
    }
    const list = await db.stock_transfers.toArray();
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  // 6. IMEI / Serial Numbers & Warranty Tracking
  if (cleanPath === '/api/serials' || cleanPath.startsWith('/api/serials/')) {
    if (m === 'POST') {
      const serialNo = String(body?.serial_no || '').trim();
      if (!serialNo) {
        const err = new Error('Serial / IMEI is required');
        err.status = 400;
        throw err;
      }
      const dupSerial = await db.imei_serials.where('serial_no').equals(serialNo).first().catch(() => null);
      if (dupSerial) {
        const err = new Error(`Serial / IMEI already registered: ${serialNo}`);
        err.status = 409;
        throw err;
      }
      const prod = body?.product_id ? await db.products.get(body.product_id) : null;
      const entry = {
        id: `ser_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        product_id: body.product_id,
        product_name: prod?.name || body.product_name || 'Product',
        serial_no: serialNo,
        warehouse_id: body.warehouse_id || 'wh_shop',
        warranty_months: Number(body.warranty_months ?? prod?.warranty_months ?? 12) || 0,
        status: body.status || 'in_stock',
        created_at: new Date().toISOString(),
      };
      await db.imei_serials.put(entry);
      scheduleCloudSync();
      return entry;
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/serials/', '');
      await db.imei_serials.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
    const q = (params.get('q') || '').toLowerCase();
    const pid = params.get('product_id') || '';
    const status = params.get('status') || '';
    let list = await db.imei_serials.toArray();
    if (pid) list = list.filter((x) => x.product_id === pid);
    if (status) list = list.filter((x) => x.status === status);
    if (q) list = list.filter((x) => `${x.serial_no} ${x.product_name} ${x.invoice_no || ''}`.toLowerCase().includes(q));
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  // 7. Products API
  if (cleanPath === '/api/products' || cleanPath.startsWith('/api/products/')) {
    if (cleanPath === '/api/products' && m === 'GET') {
      let all = await db.products.toArray();
      const q = (params.get('q') || '').trim().toLowerCase();
      const cat = params.get('category') || '';
      if (cat) all = all.filter((p) => p.category === cat);
      if (q) {
        all = all.filter((p) =>
          [p.name, p.name_ur, p.sku, p.barcode, p.category, p.brand]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        );
      }
      return all;
    }
    if (cleanPath === '/api/products/price-changes/all' && m === 'GET') {
      const from = params.get('from') || '2000-01-01';
      const to = params.get('to') || '2099-12-31';
      const [hist, prods] = await Promise.all([db.price_history.toArray(), db.products.toArray()]);
      const nameById = new Map(prods.map((p) => [p.id, p.name]));
      const data = hist
        .filter((h) => { const d = localDateKey(h.created_at); return d >= from && d <= to; })
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 500)
        .map((h) => ({ ...h, product_name: nameById.get(h.product_id) || '' }));
      return { from, to, data };
    }
    if (cleanPath.startsWith('/api/products/') && cleanPath.endsWith('/price-history') && m === 'GET') {
      const id = cleanPath.replace('/api/products/', '').replace('/price-history', '');
      const prod = await db.products.get(id);
      if (!prod) { const err = new Error('Product not found'); err.status = 404; throw err; }
      const data = (await db.price_history.toArray())
        .filter((h) => String(h.product_id) === String(id))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 100);
      return { product_id: id, product_name: prod.name, data };
    }
    if (cleanPath.startsWith('/api/products/') && m === 'GET') {
      const id = cleanPath.replace('/api/products/', '');
      return (await db.products.get(id)) || null;
    }
    if (m === 'POST') {
      const stockNum = Number(body?.stock_qty) || 0;
      const ws = body?.warehouse_stocks || { wh_shop: stockNum, wh_godown: 0, wh_van: 0 };
      const newProd = {
        ...body,
        id: body?.id || `prd_${Date.now()}`,
        stock_qty: stockNum,
        warehouse_stocks: ws,
        created_at: new Date().toISOString(),
        is_active: true,
      };
      await db.products.put(newProd);
      for (const ch of priceChanges(null, newProd)) {
        await db.price_history.put({
          id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          product_id: newProd.id, field: ch.field, old_value: ch.old_value, new_value: ch.new_value,
          changed_by_name: body?.changed_by_name || '', created_at: new Date().toISOString(),
        });
      }
      scheduleCloudSync();
      return newProd;
    }
    if (m === 'PUT') {
      const id = cleanPath.replace('/api/products/', '');
      const before = await db.products.get(id);
      await db.products.update(id, body || {});
      if (before) {
        for (const ch of priceChanges(before, body || {})) {
          await db.price_history.put({
            id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            product_id: id, field: ch.field, old_value: ch.old_value, new_value: ch.new_value,
            changed_by_name: body?.changed_by_name || '', created_at: new Date().toISOString(),
          });
        }
      }
      scheduleCloudSync();
      return (await db.products.get(id)) || body;
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/products/', '');
      await db.products.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
  }

  // 8. Batches & Expiry Dashboard
  if (cleanPath === '/api/batches/expiry') {
    const days = Number(params.get('days') || 90);
    const cutoff = Date.now() + days * 86400000;
    const activePack = getActiveShopigoPack();
    const products = await db.products.toArray();
    const out = [];
    for (const p of products) {
      if (!p.expiry_date || p.is_active === false) continue;
      if (!packMatches(getProductPack(p), activePack)) continue;
      const exp = p.expiry_date.length === 7 ? `${p.expiry_date}-28` : p.expiry_date;
      const ts = new Date(exp).getTime();
      if (Number.isFinite(ts) && ts <= cutoff && Number(p.stock_qty || 0) > 0) {
        out.push({
          id: p.id,
          product_id: p.id,
          product_name: p.name,
          batch_no: p.batch_no || 'BATCH-01',
          expiry_date: exp,
          qty: Number(p.stock_qty || 0),
          purchase_rate: Number(p.purchase_rate || 0),
          sale_rate: Number(p.sale_rate || 0),
        });
      }
    }
    return out;
  }
  if (cleanPath.startsWith('/api/batches/') && (m === 'PUT' || cleanPath.endsWith('/write-off'))) {
    const pid = cleanPath.replace('/api/batches/', '').replace('/write-off', '');
    const qtyPatch = body?.qty !== undefined ? Number(body.qty) : 0;
    await db.products.update(pid, { stock_qty: Math.max(0, qtyPatch) });
    scheduleCloudSync();
    return { ok: true };
  }

  // 9. Categories API (Primary key is `name` in Dexie)
  if (cleanPath === '/api/categories' || cleanPath.startsWith('/api/categories/')) {
    const resolveCatKey = async (rawKey) => {
      const dec = decodeURIComponent(rawKey || '');
      const byName = await db.categories.get(dec);
      if (byName) return byName;
      const all = await db.categories.toArray();
      return all.find((c) => String(c.id || '') === dec || String(c.name || '').toLowerCase() === dec.toLowerCase()) || null;
    };
    if (m === 'POST') {
      const cat = { id: body?.id || `cat_${Date.now()}`, sort_order: 99, icon: '📦', pack: 'all', ...body };
      await db.categories.put(cat);
      scheduleCloudSync();
      return cat;
    }
    if (m === 'PUT') {
      const rawKey = cleanPath.replace('/api/categories/', '');
      const existing = await resolveCatKey(rawKey);
      const nextCat = { ...(existing || {}), ...(body || {}) };
      if (existing && body?.name && body.name !== existing.name) {
        await db.categories.delete(existing.name);
      }
      if (nextCat.name) await db.categories.put(nextCat);
      scheduleCloudSync();
      return nextCat;
    }
    if (m === 'DELETE') {
      const rawKey = cleanPath.replace('/api/categories/', '');
      const existing = await resolveCatKey(rawKey);
      if (existing?.name) await db.categories.delete(existing.name);
      scheduleCloudSync();
      return { ok: true };
    }
    const cats = await db.categories.toArray();
    return cats.map((c) => ({ ...c, id: c.id || c.name }));
  }

  // 10. Customers + Khata Ledger + Payment + FIFO Aging
  if (cleanPath === '/api/customers' || cleanPath.startsWith('/api/customers/')) {
    if (cleanPath.endsWith('/pay') && m === 'POST') {
      const id = cleanPath.replace('/api/customers/', '').replace('/pay', '');
      const cust = await db.customers.get(id);
      if (!cust) {
        const err = new Error('Customer not found');
        err.status = 404;
        throw err;
      }
      const amt = Math.max(0, Number(body?.amount) || 0);
      const nextBal = Math.max(0, (Number(cust.balance ?? cust.current_balance ?? 0)) - amt);
      await db.customers.update(id, { balance: nextBal, current_balance: nextBal });
      await db.customer_ledger.put({
        id: `cl_${Date.now()}`,
        customer_id: id,
        date: todayKey(),
        ref: body?.ref || `PAY-${Date.now().toString().slice(-4)}`,
        description: body?.note || 'Khata Cash Recovery',
        debit: 0,
        credit: amt,
        note: body?.note || '',
        created_at: new Date().toISOString(),
      });
      scheduleCloudSync();
      return { ok: true, balance: nextBal };
    }

    if (cleanPath.startsWith('/api/customers/') && m === 'GET') {
      const id = cleanPath.replace('/api/customers/', '');
      const cust = await db.customers.get(id);
      const ledger = await db.customer_ledger.where('customer_id').equals(id).toArray();
      const aging = computeCustomerAging(ledger, cust?.balance ?? 0);
      return { customer: cust, ledger, aging };
    }

    if (cleanPath === '/api/customers' && m === 'GET') {
      const [custs, allLedger] = await Promise.all([
        db.customers.toArray(),
        db.customer_ledger.toArray(),
      ]);
      const byCust = new Map();
      for (const l of allLedger) {
        if (!byCust.has(l.customer_id)) byCust.set(l.customer_id, []);
        byCust.get(l.customer_id).push(l);
      }
      return custs.map((c) => ({
        ...c,
        aging: computeCustomerAging(byCust.get(c.id) || [], c.balance ?? c.current_balance ?? 0),
      }));
    }

    if (m === 'POST') {
      const newCust = {
        balance: 0,
        current_balance: 0,
        credit_limit: 0,
        loyalty_points: 0,
        price_tier: 'retail',
        ...body,
        id: body?.id || `cust_${Date.now()}`,
      };
      await db.customers.put(newCust);
      scheduleCloudSync();
      return newCust;
    }

    if (m === 'PUT') {
      const id = cleanPath.replace('/api/customers/', '');
      await db.customers.update(id, body || {});
      scheduleCloudSync();
      return await db.customers.get(id);
    }

    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/customers/', '');
      await db.customers.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
  }

  // 11. Suppliers + Payables + Payment
  if (cleanPath === '/api/suppliers' || cleanPath.startsWith('/api/suppliers/')) {
    // Payment schedules + due alerts (checked before generic /:id routes)
    if (cleanPath === '/api/suppliers/schedules/all' && m === 'GET') {
      const [rows, sups] = await Promise.all([db.supplier_schedules.toArray(), db.suppliers.toArray()]);
      const nameById = new Map(sups.map((s) => [s.id, s.name]));
      const today = todayKey();
      const data = rows
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
        .map((r) => ({ ...r, supplier_name: nameById.get(r.supplier_id) || '', due_state: scheduleDueState(r.due_date, today, r.status) }));
      return { today, summary: scheduleSummary(rows, today), data };
    }
    if (cleanPath === '/api/suppliers/schedules/due' && m === 'GET') {
      const [rows, sups] = await Promise.all([db.supplier_schedules.toArray(), db.suppliers.toArray()]);
      const nameById = new Map(sups.map((s) => [s.id, s.name]));
      const today = todayKey();
      const pending = rows.filter((r) => r.status === 'pending');
      const data = pending
        .map((r) => ({ ...r, supplier_name: nameById.get(r.supplier_id) || '', due_state: scheduleDueState(r.due_date, today, r.status) }))
        .filter((r) => r.due_state === 'overdue' || r.due_state === 'due_soon')
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
      return { today, summary: scheduleSummary(rows, today), data };
    }
    if (/^\/api\/suppliers\/schedules\/[^/]+\/pay$/.test(cleanPath) && m === 'POST') {
      const sid = cleanPath.split('/')[4];
      const sc = await db.supplier_schedules.get(sid);
      if (!sc || sc.status !== 'pending') { const err = new Error('pending schedule not found'); err.status = 404; throw err; }
      const sup = await db.suppliers.get(sc.supplier_id);
      const amt = round2(sc.amount);
      const payId = `sp_${Date.now()}`;
      await db.supplier_payments.put({
        id: payId, supplier_id: sc.supplier_id, amount: amt,
        payment_mode: body?.payment_mode || 'cash', note: `Scheduled payment #${sid}${sc.note ? `: ${sc.note}` : ''}`,
        date: todayKey(), created_at: new Date().toISOString(),
      });
      if (sup) {
        const nextBal = Math.max(0, Number(sup.balance ?? sup.payable ?? 0) - amt);
        await db.suppliers.update(sup.id, { balance: nextBal, payable: nextBal });
      }
      const updated = { ...sc, status: 'paid', paid_at: new Date().toISOString(), supplier_payment_id: payId, updated_at: new Date().toISOString() };
      await db.supplier_schedules.put(updated);
      scheduleCloudSync();
      return { ok: true, payment_id: payId, schedule: { ...updated, due_state: 'paid' } };
    }
    if (/^\/api\/suppliers\/schedules\/[^/]+\/cancel$/.test(cleanPath) && m === 'POST') {
      const sid = cleanPath.split('/')[4];
      const sc = await db.supplier_schedules.get(sid);
      if (!sc || sc.status !== 'pending') { const err = new Error('pending schedule not found'); err.status = 404; throw err; }
      await db.supplier_schedules.update(sid, { status: 'cancelled', updated_at: new Date().toISOString() });
      scheduleCloudSync();
      return { ok: true };
    }
    if (/^\/api\/suppliers\/[^/]+\/schedules$/.test(cleanPath) && m === 'POST') {
      const id = cleanPath.split('/')[3];
      const sup = await db.suppliers.get(id);
      if (!sup) { const err = new Error('Supplier not found'); err.status = 404; throw err; }
      const due = String(body?.due_date || '').slice(0, 10);
      const amount = round2(body?.amount);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) { const err = new Error('due_date (YYYY-MM-DD) required'); err.status = 400; throw err; }
      if (!(amount > 0)) { const err = new Error('amount must be > 0'); err.status = 400; throw err; }
      const row = {
        id: `sch_${Date.now()}`, supplier_id: id, due_date: due, amount,
        note: body?.note ? String(body.note).slice(0, 200) : null, status: 'pending',
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      await db.supplier_schedules.put(row);
      scheduleCloudSync();
      return { ...row, due_state: scheduleDueState(due, todayKey(), 'pending') };
    }

    if (cleanPath.endsWith('/pay') && m === 'POST') {
      const id = cleanPath.replace('/api/suppliers/', '').replace('/pay', '');
      const sup = await db.suppliers.get(id);
      if (!sup) {
        const err = new Error('Supplier not found');
        err.status = 404;
        throw err;
      }
      const amt = Math.max(0, Number(body?.amount) || 0);
      const nextBal = Math.max(0, Number(sup.balance ?? sup.payable ?? 0) - amt);
      await db.suppliers.update(id, { balance: nextBal, payable: nextBal });
      await db.supplier_payments.put({
        id: `sp_${Date.now()}`,
        supplier_id: id,
        amount: amt,
        payment_mode: body?.payment_mode || 'cash',
        note: body?.note || '',
        created_at: new Date().toISOString(),
      });
      scheduleCloudSync();
      return { ok: true, balance: nextBal };
    }

    if (cleanPath.startsWith('/api/suppliers/') && m === 'GET') {
      const id = cleanPath.replace('/api/suppliers/', '');
      const supplier = await db.suppliers.get(id);
      const purchases = (await db.purchase_orders.toArray()).filter((po) => po.supplier_id === id);
      const payments = (await db.supplier_payments.toArray())
        .filter((p) => p.supplier_id === id)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const rates = [];
      for (const po of purchases) {
        for (const it of po.items || []) {
          rates.push({
            product_id: it.product_id,
            product_name: it.product_name || it.name,
            rate: Number(it.rate || 0),
            date: po.created_at,
          });
        }
      }
      return { supplier, purchases, payments, rates };
    }

    if (cleanPath === '/api/suppliers' && m === 'GET') {
      const [sups, pos] = await Promise.all([db.suppliers.toArray(), db.purchase_orders.toArray()]);
      const latestBySup = new Map();
      const latestByName = new Map();
      for (const po of pos) {
        const dt = po.created_at || po.expected_date;
        if (!dt) continue;
        if (po.supplier_id) {
          const prev = latestBySup.get(po.supplier_id);
          if (!prev || new Date(dt) > new Date(prev)) latestBySup.set(po.supplier_id, dt);
        }
        if (po.supplier_name) {
          const nmKey = String(po.supplier_name).trim().toLowerCase();
          const prevN = latestByName.get(nmKey);
          if (!prevN || new Date(dt) > new Date(prevN)) latestByName.set(nmKey, dt);
        }
      }
      return sups.map((s) => {
        const nmKey = String(s.name || '').trim().toLowerCase();
        const poDt = latestBySup.get(s.id) || (nmKey ? latestByName.get(nmKey) : null);
        const curDt = s.last_purchase_at;
        const bestDt = poDt && (!curDt || new Date(poDt) > new Date(curDt)) ? poDt : (curDt || poDt || null);
        return bestDt ? { ...s, last_purchase_at: bestDt } : s;
      });
    }
    if (m === 'POST') {
      const bal = Number(body?.opening_balance ?? body?.balance ?? 0) || 0;
      const sup = {
        ...body,
        id: body?.id || `sup_${Date.now()}`,
        balance: bal,
        payable: bal,
        created_at: new Date().toISOString(),
      };
      await db.suppliers.put(sup);
      scheduleCloudSync();
      return sup;
    }
    if (m === 'PUT') {
      const id = cleanPath.replace('/api/suppliers/', '');
      await db.suppliers.update(id, body || {});
      scheduleCloudSync();
      return await db.suppliers.get(id);
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/suppliers/', '');
      await db.suppliers.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
  }

  // 12. Purchase Orders & GRN Receiving (increments stock & supplier payable!)
  if (cleanPath === '/api/purchase-orders' || cleanPath.startsWith('/api/purchase-orders/')) {
    if (cleanPath.endsWith('/receive') && m === 'POST') {
      const id = cleanPath.replace('/api/purchase-orders/', '').replace('/receive', '');
      const po = await db.purchase_orders.get(id);
      if (!po) return { ok: false };
      const recvItems = body?.items || [];
      let totalRecvValue = 0;

      const updatedItems = (po.items || []).map((it) => {
        const match = recvItems.find((r) => String(r.product_id) === String(it.product_id));
        if (!match) return it;
        const addQty = Math.max(0, Number(match.qty) || 0);
        totalRecvValue += addQty * Number(it.rate || 0);
        return {
          ...it,
          received_qty: Number(it.received_qty || 0) + addQty,
          batch_no: match.batch_no || it.batch_no || '',
          expiry_date: match.expiry_date || it.expiry_date || '',
        };
      });

      for (const r of recvItems) {
        const addQty = Math.max(0, Number(r.qty) || 0);
        if (!addQty || !r.product_id) continue;
        const prod = await db.products.get(r.product_id);
        if (prod) {
          const mult = Math.max(1, Number(r.unit_multiplier) || 1);
          const unitsToAdd = addQty * mult;
          const ws = { wh_shop: Number(prod.stock_qty || 0), wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
          ws.wh_godown = Number(ws.wh_godown || 0) + unitsToAdd;
          const patch = {
            stock_qty: Number(prod.stock_qty || 0) + unitsToAdd,
            warehouse_stocks: ws,
          };
          if (r.batch_no) patch.batch_no = r.batch_no;
          if (r.expiry_date) patch.expiry_date = r.expiry_date;
          if (r.batch_no || r.expiry_date) {
            patch.batches = addBatch(prod, { batch_no: r.batch_no, expiry_date: r.expiry_date, qty: unitsToAdd });
          }
          await db.products.update(prod.id, patch);
        }
      }

      const allReceived = updatedItems.every((it) => Number(it.received_qty || 0) >= Number(it.qty || 0));
      const newStatus = allReceived ? 'received' : 'partial';
      await db.purchase_orders.update(id, { items: updatedItems, status: newStatus });

      if (po.supplier_id && totalRecvValue > 0) {
        const sup = await db.suppliers.get(po.supplier_id);
        if (sup) {
          const nextBal = Number(sup.balance ?? sup.payable ?? 0) + totalRecvValue;
          await db.suppliers.update(sup.id, { balance: nextBal, payable: nextBal, last_purchase_at: new Date().toISOString() });
        }
      }
      scheduleCloudSync();
      const updatedPo = await db.purchase_orders.get(id);
      return { po: updatedPo, items: updatedPo?.items || [] };
    }

    if (cleanPath.startsWith('/api/purchase-orders/') && m === 'GET') {
      const id = cleanPath.replace('/api/purchase-orders/', '');
      const po = await db.purchase_orders.get(id);
      if (!po) {
        const err = new Error('Purchase order not found');
        err.status = 404;
        throw err;
      }
      return { po, items: po.items || [] };
    }
    if (cleanPath.startsWith('/api/purchase-orders/') && m === 'DELETE') {
      const id = cleanPath.replace('/api/purchase-orders/', '');
      await db.purchase_orders.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/purchase-orders/') && m === 'PUT') {
      const id = cleanPath.replace('/api/purchase-orders/', '');
      await db.purchase_orders.update(id, body || {});
      scheduleCloudSync();
      return await db.purchase_orders.get(id);
    }
    if (cleanPath === '/api/purchase-orders' && m === 'POST') {
      const sup = body?.supplier_id ? await db.suppliers.get(body.supplier_id) : null;
      const items = await Promise.all(
        (body?.items || []).map(async (it) => {
          const prod = await db.products.get(it.product_id);
          return {
            product_id: it.product_id,
            product_name: prod?.name || it.name || 'Item',
            qty: Number(it.qty) || 0,
            ordered_qty: Number(it.qty) || 0,
            received_qty: 0,
            rate: Number(it.rate) || 0,
          };
        })
      );
      const total = items.reduce((s, x) => s + x.qty * x.rate, 0);
      const po = {
        id: `po_${Date.now()}`,
        po_no: `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(Math.random() * 900 + 100))}`,
        supplier_id: body?.supplier_id,
        supplier_name: sup?.name || 'Supplier',
        expected_date: body?.expected_date || todayKey(),
        status: body?.status || 'draft',
        items,
        subtotal: total,
        total,
        created_at: new Date().toISOString(),
      };
      await db.purchase_orders.put(po);
      if (sup) {
        await db.suppliers.update(sup.id, { last_purchase_at: po.created_at });
      }
      scheduleCloudSync();
      return po;
    }
    const list = await db.purchase_orders.toArray();
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  // 13. Expenses
  if (cleanPath === '/api/expenses' || cleanPath.startsWith('/api/expenses/')) {
    if (m === 'POST') {
      const allExps = await db.expenses.toArray();
      const dateTag = (body?.date || todayKey()).replace(/-/g, '');
      const seq = String(allExps.length + 1).padStart(3, '0');
      const exp = {
        id: `exp_${Date.now()}`,
        voucher_no: `VCH-${dateTag}-${seq}`,
        title: body?.note || body?.title || body?.category || 'Expense',
        category: body?.category || 'Other',
        amount: Number(body?.amount) || 0,
        payment_mode: body?.payment_mode || 'cash',
        paid_to: body?.paid_to || 'General',
        note: body?.note || '',
        date: body?.date || todayKey(),
        created_at: new Date().toISOString(),
      };
      await db.expenses.put(exp);
      scheduleCloudSync();
      return exp;
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/expenses/', '');
      await db.expenses.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
    const dateFilter = params.get('date');
    const fromFilter = params.get('from');
    const toFilter = params.get('to');
    let list = await db.expenses.toArray();
    if (dateFilter) {
      list = list.filter((e) => (e.date || String(e.created_at || '').slice(0, 10)) === dateFilter);
    } else if (fromFilter || toFilter) {
      list = list.filter((e) => {
        const d = e.date || String(e.created_at || '').slice(0, 10);
        if (fromFilter && d < fromFilter) return false;
        if (toFilter && d > toFilter) return false;
        return true;
      });
    }
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { data: list, rows: list, total: list.length };
  }

  // 14. Day Close / Z-Report
  if (cleanPath === '/api/day-close') {
    const date = params.get('date') || todayKey();
    if (m === 'GET') {
      const existing = await db.day_closes.get(date);
      if (!existing) {
        const err = new Error('Not closed');
        err.status = 404;
        throw err;
      }
      return existing;
    }
    if (m === 'POST') {
      const existing = await db.day_closes.get(date);
      if (existing) {
        const err = new Error('Day already closed');
        err.status = 400;
        throw err;
      }
      const sales = (await db.sales_cache.toArray()).filter(
        (s) => !s.voided && String(s.created_at || '').slice(0, 10) === date
      );
      const dayReturns = (await db.sales_returns.toArray()).filter(
        (r) => String(r.created_at || '').slice(0, 10) === date
      );
      const cashRefunds = dayReturns
        .filter((r) => (r.refund_method || 'cash') === 'cash')
        .reduce((sum, r) => sum + Number(r.refund_total || 0), 0);
      const exps = (await db.expenses.toArray()).filter(
        (e) => (e.date || String(e.created_at || '').slice(0, 10)) === date
      );
      const totalSales = Math.max(
        0,
        sales.reduce((sum, s) => sum + Math.max(0, Number(s.total || 0) - Number(s.returned_total || 0)), 0)
      );
      const grossCashSales = sales
        .filter((s) => ['cash', 'split'].includes(String(s.payment_method || 'cash').toLowerCase()))
        .reduce((sum, s) => sum + Number(s.paid_amount ?? s.total ?? 0), 0);
      const cashSales = Math.max(0, grossCashSales - cashRefunds);
      const expTotal = exps.reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const expected = cashSales - expTotal;
      const counted = Number(body?.counted_cash) || 0;
      const zrep = {
        date,
        total_sales: totalSales,
        cash_sales: cashSales,
        expenses_total: expTotal,
        expected_cash: expected,
        counted_cash: counted,
        difference: counted - expected,
        orders_count: sales.length,
        closed_at: new Date().toISOString(),
      };
      await db.day_closes.put(zrep);
      scheduleCloudSync();
      return zrep;
    }
  }

  // 14B. Loyalty points (balance, history, admin adjust)
  if (cleanPath === '/api/loyalty/summary' && m === 'GET') {
    const settings = await getSettingsMap();
    const custs = await db.customers.toArray();
    const withPts = custs.filter((c) => Number(c.loyalty_points || 0) > 0);
    const outstanding = round2(withPts.reduce((s, c) => s + Number(c.loyalty_points || 0), 0));
    const pv = Number(settings.loyalty_point_value || 1) || 1;
    return {
      customers_with_points: withPts.length,
      points_outstanding: outstanding,
      points_value: round2(outstanding * pv),
      settings: {
        enabled: settings.loyalty_enabled !== 'false',
        rate: Number(settings.loyalty_rate || 100) || 100,
        point_value: pv,
        min_redeem: Number(settings.loyalty_min_redeem || 0) || 0,
        expiry_days: Number(settings.loyalty_expiry_days || 0) || 0,
      },
    };
  }
  if (/^\/api\/loyalty\/[^/]+\/adjust$/.test(cleanPath) && m === 'POST') {
    const cid = cleanPath.split('/')[3];
    const cust = await db.customers.get(cid);
    if (!cust) { const err = new Error('customer not found'); err.status = 404; throw err; }
    const delta = Math.trunc(Number(body?.points) || 0);
    if (!delta) { const err = new Error('points (non-zero) required'); err.status = 400; throw err; }
    const next = Math.max(0, round2(Number(cust.loyalty_points || 0) + delta));
    await db.customers.update(cid, { loyalty_points: next });
    await db.loyalty_transactions.put({
      id: `lt_${Date.now()}`, customer_id: cid, type: 'adjust', points: delta, balance_after: next,
      note: String(body?.note || 'Manual adjustment').slice(0, 200), created_at: new Date().toISOString(),
    });
    scheduleCloudSync();
    return { ok: true, balance: next };
  }
  if (/^\/api\/loyalty\/[^/]+$/.test(cleanPath) && m === 'GET') {
    const cid = cleanPath.split('/')[3];
    const cust = await db.customers.get(cid);
    if (!cust) { const err = new Error('customer not found'); err.status = 404; throw err; }
    const settings = await getSettingsMap();
    const history = (await db.loyalty_transactions.toArray())
      .filter((x) => String(x.customer_id) === String(cid))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 100);
    return {
      customer_id: cid, name: cust.name, balance: round2(cust.loyalty_points),
      settings: {
        enabled: settings.loyalty_enabled !== 'false',
        rate: Number(settings.loyalty_rate || 100) || 100,
        point_value: Number(settings.loyalty_point_value || 1) || 1,
        min_redeem: Number(settings.loyalty_min_redeem || 0) || 0,
        expiry_days: Number(settings.loyalty_expiry_days || 0) || 0,
      },
      history,
    };
  }

  // 14C. Multi-counter shifts + handover
  if (cleanPath === '/api/shifts/start' && m === 'POST') {
    const counter = String(body?.counter_name || 'Counter 1').slice(0, 60);
    const existing = (await db.shifts.toArray()).find((s) => s.counter_name === counter && s.status === 'open');
    if (existing) { const err = new Error(`shift already open on ${counter}`); err.status = 409; throw err; }
    const shift = {
      id: `sh_${Date.now()}`, counter_name: counter,
      cashier_id: body?.cashier_id || null, cashier_name: body?.cashier_name || '',
      started_at: new Date().toISOString(), ended_at: null,
      opening_cash: round2(body?.opening_cash), closing_cash: null, expected_cash: null, difference: null,
      sales_count: 0, total_sales: 0, cash_sales: 0, handover_to: null, note: null, status: 'open',
      created_at: new Date().toISOString(),
    };
    await db.shifts.put(shift);
    scheduleCloudSync();
    return shift;
  }
  if (/^\/api\/shifts\/[^/]+\/end$/.test(cleanPath) && m === 'POST') {
    const sid = cleanPath.split('/')[3];
    const shift = await db.shifts.get(sid);
    if (!shift || shift.status !== 'open') { const err = new Error('open shift not found'); err.status = 404; throw err; }
    if (body?.closing_cash === undefined || body?.closing_cash === null || Number.isNaN(Number(body.closing_cash))) {
      const err = new Error('closing_cash required'); err.status = 400; throw err;
    }
    const from = new Date(shift.started_at).getTime();
    const to = Date.now();
    const [sales, exps] = await Promise.all([db.sales_cache.toArray(), db.expenses.toArray()]);
    let cashSales = 0; let totalSales = 0; let salesCount = 0;
    for (const s of sales) {
      if (s.voided) continue;
      const ts = new Date(s.created_at).getTime();
      if (ts < from || ts > to) continue;
      if (shift.cashier_id && s.cashier_id && String(s.cashier_id) !== String(shift.cashier_id)) continue;
      salesCount += 1;
      totalSales += Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
      if (String(s.payment_method || 'cash').toLowerCase() === 'cash') {
        cashSales += Math.max(0, Number(s.paid_amount ?? s.total ?? 0) - Number(s.returned_total || 0));
      }
    }
    const cashExpenses = exps
      .filter((e) => { const ts = new Date(e.created_at || e.date).getTime(); return ts >= from && ts <= to && String(e.payment_mode || 'cash').toLowerCase() === 'cash'; })
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const expected = shiftExpectedCash({ openingCash: shift.opening_cash, cashSales, cashExpenses });
    const updated = {
      ...shift, status: 'closed', ended_at: new Date().toISOString(),
      closing_cash: round2(body.closing_cash), expected_cash: expected,
      difference: shiftDifference(body.closing_cash, expected),
      sales_count: salesCount, total_sales: round2(totalSales), cash_sales: round2(cashSales),
      handover_to: body?.handover_to ? String(body.handover_to).slice(0, 80) : null,
      note: body?.note ? String(body.note).slice(0, 300) : null,
    };
    await db.shifts.put(updated);
    scheduleCloudSync();
    return updated;
  }
  if (cleanPath === '/api/shifts/report' && m === 'GET') {
    const from = params.get('from') || '2000-01-01';
    const to = params.get('to') || '2099-12-31';
    const rows = (await db.shifts.toArray()).filter((s) => {
      if (s.status !== 'closed') return false;
      const d = localDateKey(s.started_at);
      return d >= from && d <= to;
    });
    const byKey = new Map();
    for (const s of rows) {
      const key = `${s.counter_name}|${s.cashier_name || '—'}`;
      const cur = byKey.get(key) || { counter_name: s.counter_name, cashier_name: s.cashier_name || '—', shifts: 0, total_sales: 0, cash_sales: 0, total_difference: 0, sales_count: 0 };
      cur.shifts += 1;
      cur.total_sales = round2(cur.total_sales + Number(s.total_sales || 0));
      cur.cash_sales = round2(cur.cash_sales + Number(s.cash_sales || 0));
      cur.total_difference = round2(cur.total_difference + Number(s.difference || 0));
      cur.sales_count += Number(s.sales_count || 0);
      byKey.set(key, cur);
    }
    return { from, to, data: [...byKey.values()].sort((a, b) => b.total_sales - a.total_sales) };
  }
  if (cleanPath === '/api/shifts' && m === 'GET') {
    const status = params.get('status');
    const limit = Math.min(200, Math.max(1, Number(params.get('limit') || 50)));
    const data = (await db.shifts.toArray())
      .filter((s) => !status || s.status === status)
      .sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
      .slice(0, limit);
    return { data };
  }

  // 15. Reports Engine (100% Real Computed From Sales, Products & Expenses)
  if (cleanPath.startsWith('/api/reports/')) {
    const from = params.get('from') || '2000-01-01';
    const to = params.get('to') || '2099-12-31';
    const [allSales, allProducts, allExpenses] = await Promise.all([
      db.sales_cache.toArray(),
      db.products.toArray(),
      db.expenses.toArray(),
    ]);
    const validSales = allSales.filter((s) => {
      if (s.voided) return false;
      const d = localDateKey(s.created_at);
      return d >= from && d <= to;
    });

    if (cleanPath === '/api/reports/daily') {
      const byDay = new Map();
      for (const s of validSales) {
        const d = localDateKey(s.created_at);
        const cur = byDay.get(d) || { date: d, revenue: 0, cash_sales: 0, orders: 0 };
        const tot = Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
        cur.revenue += tot;
        if (String(s.payment_method || 'cash').toLowerCase() === 'cash') {
          cur.cash_sales += Math.max(0, Number(s.paid_amount ?? tot) - Number(s.returned_total || 0));
        }
        cur.orders += 1;
        byDay.set(d, cur);
      }
      return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
    }

    // ?pack= scopes item-level reports; absent = shop-wide.
    const reportPack = (() => {
      const raw = String(params.get('pack') || '').trim().toLowerCase();
      return (!raw || raw === 'all') ? null : raw;
    })();
    const prodByIdForReport = new Map(allProducts.map((p) => [p.id, p]));
    const inReportPack = (productId) => {
      if (!reportPack) return true;
      const p = prodByIdForReport.get(productId);
      if (!p) return false;
      const pp = getProductPack(p);
      return pp === reportPack || pp === 'all';
    };

    if (cleanPath === '/api/reports/product-wise') {
      const byProd = new Map();
      for (const s of validSales) {
        const discFactor = Number(s.subtotal || 0) > 0 && Number(s.discount || 0) > 0
          ? Math.max(0, (Number(s.subtotal) - Number(s.discount || 0) - Number(s.promo_discount || 0)) / Number(s.subtotal))
          : 1;
        for (const it of s.items || []) {
          if (!inReportPack(it.product_id)) continue;
          const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
          if (netQty <= 0) continue;
          const name = it.product_name || it.name || 'Item';
          const cur = byProd.get(name) || { product: name, qty: 0, revenue: 0 };
          cur.qty += netQty;
          cur.revenue += Math.round(netQty * Number(it.rate || 0) * discFactor * 100) / 100;
          byProd.set(name, cur);
        }
      }
      return Array.from(byProd.values()).sort((a, b) => b.revenue - a.revenue);
    }

    if (cleanPath === '/api/reports/cashier-wise') {
      const byCashier = new Map();
      for (const s of validSales) {
        const name = s.cashier || s.cashier_name || 'Admin';
        const cur = byCashier.get(name) || { cashier: name, orders: 0, sales: 0 };
        cur.orders += 1;
        cur.sales += Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
        byCashier.set(name, cur);
      }
      return Array.from(byCashier.values()).sort((a, b) => b.sales - a.sales);
    }

    if (cleanPath === '/api/reports/profit') {
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      let revenue = 0;
      let cogs = 0;
      for (const s of validSales) {
        if (!reportPack) revenue += Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
        for (const it of s.items || []) {
          if (!inReportPack(it.product_id)) continue;
          const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
          if (netQty <= 0) continue;
          if (reportPack) revenue += netQty * Number(it.rate || 0);
          const p = prodMap.get(it.product_id);
          // Prefer historical cost snapshot captured at sale time so deleted SKUs do not erase historical COGS
          const cost = Number(it.cost_rate ?? p?.purchase_rate ?? 0);
          cogs += cost * netQty * Number(it.unit_multiplier || 1);
        }
      }
      const exps = allExpenses.filter((e) => {
        const d = localDateKey(e.date || e.created_at);
        return d >= from && d <= to;
      });
      const expenses = Math.round(exps.reduce((sum, e) => sum + Number(e.amount || 0), 0) * 100) / 100;
      revenue = Math.round(revenue * 100) / 100;
      cogs = Math.round(cogs * 100) / 100;
      const netVal = Math.round((revenue - cogs - expenses) * 100) / 100;
      return { revenue, cogs, expenses, net: netVal, net_profit: netVal };
    }

    if (cleanPath === '/api/reports/tax') {
      const byDay = new Map();
      for (const s of validSales) {
        const d = localDateKey(s.created_at);
        const cur = byDay.get(d) || { date: d, tax: 0 };
        cur.tax += Number(s.tax || 0);
        byDay.set(d, cur);
      }
      return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
    }

    if (cleanPath === '/api/reports/stock') {
      const activePack = reportPack || getActiveShopigoPack();
      return allProducts
        .filter((p) => p.is_active !== false && !p.is_service && packMatches(getProductPack(p), activePack))
        .map((p) => ({
          product: p.name,
          stock_qty: Number(p.stock_qty || 0),
          min_stock: Number(p.min_stock || 0),
        }));
    }

    if (cleanPath === '/api/reports/expiry') {
      const activePack = getActiveShopigoPack();
      const days = Number(params.get('days') || 30);
      const cutoff = Date.now() + days * 86400000;
      return allProducts
        .filter((p) => p.expiry_date && p.is_active !== false && packMatches(getProductPack(p), activePack) && new Date(p.expiry_date.length === 7 ? `${p.expiry_date}-28T00:00:00` : p.expiry_date).getTime() <= cutoff)
        .map((p) => ({
          product: p.name,
          expiry_date: p.expiry_date,
          stock_qty: Number(p.stock_qty || 0),
        }));
    }

    // Profit analytics: revenue/COGS per product from sale lines
    // (historical cost_rate snapshot preferred, same rule as /profit).
    const productProfitRows = () => {
      const prodMap = new Map(allProducts.map((p) => [p.id, p]));
      const byProd = new Map();
      for (const s of validSales) {
        const discFactor = Number(s.subtotal || 0) > 0 && Number(s.discount || 0) > 0
          ? Math.max(0, (Number(s.subtotal) - Number(s.discount || 0) - Number(s.promo_discount || 0)) / Number(s.subtotal))
          : 1;
        for (const it of s.items || []) {
          const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
          if (netQty <= 0) continue;
          const pid = it.product_id || it.id || it.product_name || it.name;
          const p = prodMap.get(it.product_id);
          const cur = byProd.get(pid) || {
            product_id: pid, product_name: it.product_name || it.name || p?.name || 'Item',
            category: p?.category || it.category || 'Uncategorized', qty: 0, revenue: 0, cogs: 0,
          };
          const mult = Number(it.unit_multiplier || 1);
          cur.qty += netQty * mult;
          cur.revenue += Math.round(netQty * Number(it.rate || 0) * discFactor * 100) / 100;
          cur.cogs += Number(it.cost_rate ?? p?.purchase_rate ?? 0) * netQty * mult;
          byProd.set(pid, cur);
        }
      }
      return [...byProd.values()];
    };

    if (cleanPath === '/api/reports/profit-by-product') {
      return { from, to, ...profitByProduct(productProfitRows()) };
    }

    if (cleanPath === '/api/reports/profit-by-category') {
      return { from, to, ...profitByCategory(productProfitRows()) };
    }

    if (cleanPath === '/api/reports/stock-insights') {
      const windowDays = Math.min(365, Math.max(1, Number(params.get('days') || 30)));
      const deadDays = Math.min(730, Math.max(1, Number(params.get('deadDays') || 90)));
      const cutoff = Date.now() - windowDays * 86400000;
      const sold = new Map();
      for (const s of allSales) {
        if (s.voided) continue;
        const ts = new Date(s.created_at).getTime();
        for (const it of s.items || []) {
          const pid = it.product_id || it.id;
          if (!pid) continue;
          const cur = sold.get(pid) || { qty: 0, revenue: 0, lastSoldAt: null };
          if (ts >= cutoff) {
            const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
            cur.qty += netQty * Number(it.unit_multiplier || 1);
            cur.revenue += netQty * Number(it.rate || 0);
          }
          if (!cur.lastSoldAt || ts > cur.lastSoldAt) cur.lastSoldAt = ts;
          sold.set(pid, cur);
        }
      }
      const activePack = getActiveShopigoPack();
      const prods = allProducts.filter((p) => p.is_active !== false && !p.is_service && packMatches(getProductPack(p), activePack));
      return stockInsights(prods, sold, { windowDays, deadDays });
    }
  }

  // 16. Dashboard Stats (Real Calculations + Dead Stock + Khata Receivables)
  if (cleanPath === '/api/dashboard/stats') {
    const activePack = getActiveShopigoPack();
    const [sales, products, customers, suppliers, allExpenses, ledgerRows] = await Promise.all([
      db.sales_cache.toArray(),
      db.products.toArray(),
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.expenses.toArray(),
      db.customer_ledger.toArray().catch(() => []),
    ]);
    const validSales = sales.filter((s) => !s.voided);
    const today = todayKey();
    const todayRows = validSales.filter((s) => localDateKey(s.created_at) === today);
    const prodMap = new Map(products.map((p) => [p.id, p]));

    const todaySales = Math.round(todayRows.reduce((sum, s) => sum + Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0)), 0) * 100) / 100;
    const allSalesTotal = Math.round(validSales.reduce((sum, s) => sum + Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0)), 0) * 100) / 100;
    const transCount = todayRows.length;

    let todayCogs = 0;
    let cashTotal = 0;
    let cardTotal = 0;
    let khataTotal = 0;
    for (const s of todayRows) {
      const pm = String(s.payment_method || 'cash').toLowerCase();
      const amt = Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
      if (amt <= 0) continue;
      if (pm === 'khata' || pm === 'credit' || Number(s.due_amount || 0) > 0) khataTotal += Number(s.due_amount || amt);
      if (pm === 'card' || pm === 'bank') cardTotal += Math.min(amt, Number(s.paid_amount ?? amt));
      else if (pm === 'split' && Array.isArray(s.split)) {
        for (const sp of s.split) {
          if (sp.method === 'card') cardTotal += Number(sp.amount || 0);
          else if (sp.method === 'cash') cashTotal += Number(sp.amount || 0);
        }
      } else if (pm !== 'khata' && pm !== 'credit') {
        cashTotal += Math.min(amt, Number(s.paid_amount ?? amt));
      }
      for (const it of s.items || []) {
        const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
        if (netQty <= 0) continue;
        const p = prodMap.get(it.product_id);
        todayCogs += Number(it.cost_rate ?? p?.purchase_rate ?? 0) * netQty * Number(it.unit_multiplier || 1);
      }
    }
    const todayExpenses = allExpenses
      .filter((e) => localDateKey(e.date || e.created_at) === today)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const todayNetProfit = Math.round((todaySales - todayCogs - todayExpenses) * 100) / 100;
    const splitSum = cashTotal + cardTotal + khataTotal || 1;

    // 30-day trend from real sales using local calendar date keys;
    // `trend` is the last-7 slice. Dates are ISO so the chart can
    // label real calendar dates on both ranges.
    const trend30 = [];
    for (let i = 29; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const dk = todayKey(dt);
      const daySales = validSales.filter((s) => localDateKey(s.created_at) === dk);
      trend30.push({
        date: dk,
        isoDate: dk,
        total: Math.round(daySales.reduce((sum, s) => sum + Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0)), 0) * 100) / 100,
        count: daySales.length,
      });
    }
    const trend = trend30.slice(-7);

    // Real hourly sales for today from sale timestamps (no fabricated
    // rush distribution).
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, total: 0, count: 0 }));
    for (const s of todayRows) {
      const h = new Date(s.created_at).getHours();
      if (h >= 0 && h < 24) {
        hourly[h].total += Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
        hourly[h].count += 1;
      }
    }

    // Khata ageing (FIFO, reconciled with customer balances exactly
    // like the backend — seeded/opening balances without ledger rows
    // still age, so the ageing total matches the KPI receivables).
    const khataAgeing = (() => {
      const buckets = [
        { bucket: '0-7', label: '0–7 din', amount: 0, customers: 0 },
        { bucket: '8-30', label: '8–30 din', amount: 0, customers: 0 },
        { bucket: '31-60', label: '31–60 din', amount: 0, customers: 0 },
        { bucket: '60+', label: '60+ din', amount: 0, customers: 0 },
      ];
      const nowMs = Date.now();
      const byCust = new Map();
      for (const r of ledgerRows || []) {
        const key = String(r.customer_id);
        if (!byCust.has(key)) byCust.set(key, []);
        byCust.get(key).push(r);
      }
      const custIds = new Set([...byCust.keys(), ...customers.map((c) => String(c.id))]);
      for (const cid of custIds) {
        const debits = [];
        let creditPool = 0;
        for (const e of byCust.get(cid) || []) {
          const d = Number(e.debit) || 0;
          if (d > 0) debits.push({ amount: d, at: new Date(e.created_at || e.date || nowMs).getTime() });
          creditPool += Number(e.credit) || 0;
        }
        debits.sort((a, b) => a.at - b.at);
        let outstanding = 0;
        let oldestAt = null;
        for (const d of debits) {
          const applied = Math.min(creditPool, d.amount);
          creditPool -= applied;
          const left = d.amount - applied;
          if (left > 0.005) { outstanding += left; if (oldestAt === null) oldestAt = d.at; }
        }
        const cust = customers.find((c) => String(c.id) === cid);
        const balance = Math.max(0, Number(cust?.balance ?? cust?.current_balance) || 0);
        if (cust) {
          if (balance > outstanding + 0.005) {
            outstanding = balance;
            const custAt = new Date(cust.created_at || nowMs).getTime();
            oldestAt = oldestAt === null ? custAt : Math.min(oldestAt, custAt);
          } else if (balance < outstanding - 0.005) {
            outstanding = balance;
          }
        }
        if (outstanding <= 0.005 || oldestAt === null) continue;
        const ageDays = Math.max(0, Math.floor((nowMs - oldestAt) / 86400000));
        const idx = ageDays <= 7 ? 0 : ageDays <= 30 ? 1 : ageDays <= 60 ? 2 : 3;
        buckets[idx].amount += Math.round(outstanding * 100) / 100;
        buckets[idx].customers += 1;
      }
      return buckets;
    })();

    // Top selling products from sales history (only active non-deleted SKUs in current business suite)
    const prodAgg = new Map();
    for (const s of validSales) {
      for (const it of s.items || []) {
        const prodRec = it.product_id ? prodMap.get(it.product_id) : null;
        if (it.product_id && !prodRec) continue;
        if (prodRec && !packMatches(getProductPack(prodRec), activePack)) continue;
        const netQty = Math.max(0, Number(it.qty || 0) - Number(it.returned_qty || 0));
        if (netQty <= 0) continue;
        const key = it.name || it.product_name || 'Item';
        const cur = prodAgg.get(key) || { name: key, qty: 0, revenue: 0 };
        cur.qty += netQty;
        cur.revenue += Math.round(netQty * Number(it.rate || 0) * 100) / 100;
        prodAgg.set(key, cur);
      }
    }
    const topProducts = Array.from(prodAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    const deadStockCount = products.filter((p) => !p.is_service && Number(p.stock_qty || 0) > 0 && !validSales.some((s) => (s.items || []).some((it) => it.product_id === p.id))).length;
    const totalReceivable = customers.reduce((s, c) => s + Number(c.balance || 0), 0);
    const totalPayable = suppliers.reduce((s, p) => s + Number(p.balance ?? p.payable ?? 0), 0);

    return {
      todaySales,
      allSalesTotal,
      todayCogs: Math.round(todayCogs * 100) / 100,
      todayExpenses: Math.round(todayExpenses * 100) / 100,
      netProfit: todayNetProfit,
      transactions: transCount,
      avgBill: transCount ? Math.round(todaySales / transCount) : 0,
      cashInHand: Math.round(cashTotal * 100) / 100,
      bankTotal: Math.round(cardTotal * 100) / 100,
      totalReceivable,
      totalPayable,
      deadStockCount,
      lowStockCount: products.filter((p) => !p.is_service && Number(p.stock_qty) <= Number(p.min_stock || 0)).length,
      trend,
      trend30,
      hourly,
      khataAgeing,
      paymentSplit: [
        { method: 'cash', total: cashTotal, name: 'Cash', value: Math.round((cashTotal / splitSum) * 100) },
        { method: 'bank', total: cardTotal, name: 'Card / Bank', value: Math.round((cardTotal / splitSum) * 100) },
        { method: 'credit', total: khataTotal, name: 'Khata / Credit', value: Math.round((khataTotal / splitSum) * 100) },
      ],
      topProducts,
    };
  }

  // 17. Chakki Stats & Operations
  if (cleanPath === '/api/chakki/stats') {
    const [products, runs] = await Promise.all([db.products.toArray(), db.chakki_runs.toArray()]);
    const wheat = products.find((p) => p.sku === 'CHK-001');
    const bags20 = Number(products.find((p) => p.sku === 'CHK-002')?.stock_qty || 0);
    const bags10 = Number(products.find((p) => p.sku === 'CHK-003')?.stock_qty || 0);
    const millingRuns = runs.filter((r) => r.type === 'milling').sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const peesaiRuns = runs.filter((r) => r.type === 'peesai').sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const baggingRuns = runs.filter((r) => r.type === 'bagging');

    const milledFlour = millingRuns.reduce((s, r) => s + Number(r.flour_output_kg ?? r.flour_kg ?? 0), 0);
    const extraMilledWheat = millingRuns.reduce((s, r) => s + Number(r.wheat_input_kg ?? r.wheat_kg ?? 0), 0);
    const extraLossKg = millingRuns.reduce((s, r) => {
      const wIn = Number(r.wheat_input_kg ?? r.wheat_kg ?? 0);
      const fOut = Number(r.flour_output_kg ?? r.flour_kg ?? 0);
      const cOut = Number(r.chokar_output_kg ?? r.chokar_kg ?? 0);
      return s + Math.max(0, wIn - fOut - cOut);
    }, 0);
    const baggedKgFromRuns = baggingRuns.reduce((s, r) => s + Number(r.flour_consumed_kg ?? (Number(r.bag_count || 0) * Number(r.bag_size_kg || 20))), 0);
    const baggedKg = (bags20 * 20) + (bags10 * 10);
    // Reconciled mass balance baseline (0 kg unexplained gap):
    // Historical milled wheat 2,000 kg = 530 kg loose flour + 950 kg packed bags (60 bags) + 460 kg chokar bran + 60 kg (3%) cleaning/moisture loss.
    const looseFlourKg = Math.max(0, 530 + milledFlour - baggedKgFromRuns);
    const chokarTotal = 460 + millingRuns.reduce((s, r) => s + Number(r.chokar_output_kg ?? r.chokar_kg ?? 0), 0);
    const totalLossKg = 60 + extraLossKg;
    const totalMilledWheatKg = 2000 + extraMilledWheat;
    const wheatKg = Math.max(0, Number(wheat?.stock_qty || 0) * 50);

    const tk = todayKey();
    const todayPeesai = peesaiRuns.filter((r) => String(r.created_at || '').slice(0, 10) === tk);
    const todayMilling = millingRuns.filter((r) => String(r.created_at || '').slice(0, 10) === tk);
    const peesaiRev = todayPeesai.reduce((s, r) => s + Number(r.amount_paid ?? r.charges ?? 0), 0);
    const peesaiWheat = todayPeesai.reduce((s, r) => s + Number(r.wheat_weight_kg ?? r.wheat_kg ?? 0), 0);
    const millingOut = todayMilling.reduce((s, r) => s + Number(r.flour_output_kg ?? r.flour_kg ?? 0), 0);

    return {
      ok: true,
      stock: {
        wheat_kg: wheatKg,
        flour_kg: looseFlourKg,
        chokar_kg: chokarTotal,
        bagged_kg: baggedKg,
        loss_kg: totalLossKg,
        milled_wheat_kg: totalMilledWheatKg,
      },
      today: {
        milling_output_kg: millingOut,
        peesai_revenue: peesaiRev,
        peesai_orders: todayPeesai.length,
      },
      recent_milling: millingRuns.slice(0, 15),
      recent_peesai: peesaiRuns.slice(0, 15),
      raw_wheat_kg: wheatKg,
      loose_flour_kg: looseFlourKg,
      total_bags: bags20 + bags10,
      chokar_kg: chokarTotal,
      today_peesai: {
        income: peesaiRev,
        count: todayPeesai.length,
        wheat_kg: peesaiWheat,
      },
    };
  }
  if (cleanPath.startsWith('/api/chakki/') && m === 'POST') {
    const opType = cleanPath.replace('/api/chakki/', '');
    const entry = { id: `chk_${Date.now()}`, type: opType, ...(body || {}), created_at: new Date().toISOString() };
    await db.chakki_runs.put(entry);
    if (opType === 'milling' && Number(body?.wheat_input_kg) > 0) {
      const prods = await db.products.toArray();
      const wheat = prods.find((p) => p.sku === 'CHK-001');
      if (wheat) {
        const bagsUsed = Number(body.wheat_input_kg) / 50;
        await db.products.update(wheat.id, { stock_qty: Math.max(0, Number(wheat.stock_qty || 0) - bagsUsed) });
      }
    } else if (opType === 'peesai' && Number(body?.wheat_katai_kg) > 0) {
      const prods = await db.products.toArray();
      const wheat = prods.find((p) => p.sku === 'CHK-001');
      if (wheat) {
        const bagsEarned = Number(body.wheat_katai_kg) / 50;
        await db.products.update(wheat.id, { stock_qty: Number(wheat.stock_qty || 0) + bagsEarned });
      }
    } else if (opType === 'bagging' && Number(body?.bag_count) > 0) {
      const sz = Number(body?.bag_size_kg || 20);
      const sku = sz === 10 ? 'CHK-003' : 'CHK-002';
      const prods = await db.products.toArray();
      const targetBag = prods.find((p) => p.sku === sku);
      if (targetBag) {
        const eqUnits = sku === 'CHK-002' && sz !== 20 ? (Number(body.bag_count) * sz) / 20 : Number(body.bag_count);
        await db.products.update(targetBag.id, { stock_qty: Math.round((Number(targetBag.stock_qty || 0) + eqUnits) * 100) / 100 });
      }
    }
    scheduleCloudSync();
    return { ok: true, id: entry.id, entry };
  }

  // 18. Uniform / Garment Matrix
  if (cleanPath.startsWith('/api/school/matrix')) {
    if (m === 'POST' && body?.product_id) {
      const p = await db.products.get(body.product_id);
      if (p) {
        const incoming = body.cells || body.rows || body.variants || [];
        const prevByCell = new Map((p.variants || []).map((v) => [`${v.size || ''}::${v.color || ''}`, v]));
        const variants = incoming.map((r, i) => ({
          id: r.id || prevByCell.get(`${r.size || ''}::${r.color || ''}`)?.id || `var_${Date.now()}_${i}`,
          size: r.size || '',
          color: r.color || '',
          variant_name: r.size ? `${r.size}${r.color ? ` (${r.color})` : ''}` : (r.variant_name || 'Variant'),
          additional_price: Number(r.additional_price || 0),
          price: Number(r.price ?? (Number(p.sale_rate || 0) + Number(r.additional_price || 0))) || 0,
          stock_qty: Number(r.stock_qty) || 0,
          barcode: r.barcode || '',
          sku: r.sku || '',
        }));
        const totalStock = variants.reduce((s, v) => s + v.stock_qty, 0);
        // Matrix save is a full replace: zeroing every cell zeroes stock.
        await db.products.update(p.id, { variants, stock_qty: totalStock });
        scheduleCloudSync();
      }
      return { ok: true };
    }
    const pid = cleanPath.replace('/api/school/matrix/', '');
    const prod = await db.products.get(pid);
    const matrixRows = (prod?.variants || []).map((v) => {
      let size = v.size || '';
      let color = v.color || '';
      if (!size && v.variant_name) {
        const mParts = String(v.variant_name).match(/^([^(]+?)(?:\s*\(([^)]+)\))?$/);
        if (mParts) {
          size = mParts[1].trim();
          color = (mParts[2] || '').trim() || 'Black';
        }
      }
      return {
        size: size || 'M',
        color: color || 'Black',
        stock_qty: Number(v.stock_qty || 0),
        additional_price: Number(v.additional_price ?? Math.max(0, Number(v.price || 0) - Number(prod?.sale_rate || 0))),
        barcode: v.barcode || '',
        sku: v.sku || '',
      };
    });
    return { product: prod, matrix: matrixRows, rows: prod?.variants || [] };
  }

  // 19. Distribution & Order Booker & Van Trips
  if (cleanPath === '/api/distribution/bookers') return await db.distribution_bookers.toArray();
  if (cleanPath === '/api/distribution/routes') {
    const rList = await db.distribution_routes.toArray();
    return rList.map((r) => (typeof r === 'string' ? r : r.name)).filter(Boolean);
  }
  if (cleanPath === '/api/distribution/distributors') {
    return [
      { id: 'dst_1', name: 'Tariq Mehmood (Van #1)', phone: '0301-9988112', vehicle_no: 'LHR-4510' },
      { id: 'dst_2', name: 'Salman Khan (Van #2)', phone: '0302-4455991', vehicle_no: 'LHR-8821' },
    ];
  }
  if (cleanPath === '/api/distribution/shops' && m === 'POST') {
    const newCust = {
      id: `cust_${Date.now()}`,
      name: body?.shop_name || body?.name || 'New Shop',
      shop_name: body?.shop_name || body?.name,
      shopkeeper_name: body?.shopkeeper_name || body?.name,
      phone: body?.phone || '',
      address: body?.address || '',
      route_area: body?.route_area || 'Main City Route',
      balance: 0,
      price_tier: 'wholesale',
    };
    await db.customers.put(newCust);
    scheduleCloudSync();
    return newCust;
  }
  if (cleanPath === '/api/distribution/stats') {
    const [orders, trips] = await Promise.all([db.distribution_orders.toArray(), db.distribution_trips.toArray()]);
    const today = todayKey();
    const sumAmt = (arr) => arr.reduce((s, o) => s + calcDistOrderTotal(o), 0);
    const todayOrders = orders.filter((o) => String(o.created_at || '').slice(0, 10) === today);
    const pending = orders.filter((o) => ['booked', 'packed'].includes(o.status));
    const dispatched = orders.filter((o) => o.status === 'dispatched');
    const delivered = orders.filter((o) => o.status === 'delivered');
    const todayTrips = trips.filter((t) => String(t.started_at || t.trip_date || '').slice(0, 10) === today);
    return {
      today_orders_count: todayOrders.length,
      today_orders_amount: sumAmt(todayOrders),
      pending_packing_count: pending.length,
      pending_packing_amount: sumAmt(pending),
      dispatched_count: dispatched.length,
      dispatched_amount: sumAmt(dispatched),
      delivered_count: delivered.length,
      delivered_amount: sumAmt(delivered),
      today_trips_count: todayTrips.length,
      today_km_travelled: todayTrips.reduce((s, t) => s + Number(t.total_km || 0), 0),
      today_closed_shops_visited: 0,
      today_photo_verified_visits: orders.filter((o) => Boolean(o.visit_photo)).length,
    };
  }
  if (cleanPath === '/api/distribution/trips' || cleanPath.startsWith('/api/distribution/trips/')) {
    if (cleanPath === '/api/distribution/trips/start' && m === 'POST') {
      const trip = {
        id: `trp_${Date.now()}`,
        trip_no: `TRP-${Date.now().toString().slice(-5)}`,
        trip_date: todayKey(),
        status: 'in_progress',
        started_at: new Date().toISOString(),
        start_time: new Date().toISOString(),
        total_orders: 0,
        delivered_orders: 0,
        total_cash_collected: 0,
        ...(body || {}),
      };
      await db.distribution_trips.put(trip);
      scheduleCloudSync();
      return trip;
    }
    if (cleanPath.endsWith('/end') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/trips/', '').replace('/end', '');
      const cur = await db.distribution_trips.get(id);
      const totalKm = Math.max(0, Number(body?.end_km || 0) - Number(cur?.start_km || 0));
      await db.distribution_trips.update(id, { ...(body || {}), status: 'ended', end_time: new Date().toISOString(), total_km: totalKm });
      scheduleCloudSync();
      return await db.distribution_trips.get(id);
    }
    if (cleanPath.endsWith('/reconcile') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/trips/', '').replace('/reconcile', '');
      await db.distribution_trips.update(id, { status: 'reconciled', reconciled_at: new Date().toISOString() });
      scheduleCloudSync();
      return await db.distribution_trips.get(id);
    }
    return await db.distribution_trips.toArray();
  }
  if (cleanPath === '/api/distribution/orders' || cleanPath.startsWith('/api/distribution/orders/')) {
    if (cleanPath === '/api/distribution/orders' && m === 'POST') {
      const cust = body?.customer_id ? await db.customers.get(body.customer_id) : null;
      const items = Array.isArray(body?.items) ? body.items : [];
      const lineTotal = items.length > 0
        ? items.reduce((s, it) => s + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
        : Number(body?.total || 0);
      const ord = {
        id: `ord_${Date.now()}`,
        order_no: `ORD-${Date.now().toString().slice(-4)}`,
        status: 'booked',
        customer_name: cust?.name || body?.customer_name || 'Shop',
        shop_name: cust?.shop_name || cust?.name || body?.shop_name || 'Shop',
        route_area: body?.route_area || cust?.route_area || 'Main City Route',
        created_at: new Date().toISOString(),
        ...(body || {}),
        total: Math.round(lineTotal * 100) / 100,
      };
      await db.distribution_orders.put(ord);
      scheduleCloudSync();
      return ord;
    }
    if (cleanPath.endsWith('/status') && m === 'PUT') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/status', '');
      await db.distribution_orders.update(id, { status: body?.status || 'packed' });
      scheduleCloudSync();
      return await db.distribution_orders.get(id);
    }
    if (cleanPath.endsWith('/dispatch') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/dispatch', '');
      await db.distribution_orders.update(id, { status: 'dispatched', dispatch_info: body || {}, dispatched_at: new Date().toISOString() });
      scheduleCloudSync();
      return await db.distribution_orders.get(id);
    }
    if (cleanPath.endsWith('/deliver') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/deliver', '');
      const ord = await db.distribution_orders.get(id);
      await db.distribution_orders.update(id, { status: 'delivered', delivered_at: new Date().toISOString(), ...(body || {}) });
      if (ord?.customer_id) {
        const due = Math.max(0, Number(ord.total || 0) - Number(body?.cash_collected || 0));
        if (due > 0) {
          const cust = await db.customers.get(ord.customer_id);
          if (cust) {
            const nextBal = Number(cust.balance || 0) + due;
            await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal });
            await db.customer_ledger.put({
              id: `cl_${Date.now()}`,
              customer_id: cust.id,
              date: todayKey(),
              ref: ord.order_no,
              description: `Van Delivery (${ord.order_no})`,
              debit: due,
              credit: 0,
              created_at: new Date().toISOString(),
            });
          }
        }
      }
      scheduleCloudSync();
      return await db.distribution_orders.get(id);
    }
    if (cleanPath.startsWith('/api/distribution/orders/') && m === 'GET') {
      const id = cleanPath.replace('/api/distribution/orders/', '');
      const ord = await db.distribution_orders.get(id);
      return ord ? { ...ord, total: calcDistOrderTotal(ord) } : ord;
    }
    const rawList = await db.distribution_orders.toArray();
    const list = rawList.map((o) => ({ ...o, total: calcDistOrderTotal(o) }));
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return { data: list, total: list.length };
  }

  // 20. Sales API (Checkout + Khata Update + Multi-Unit + IMEI Serial + Void Fix + Sales Returns)
  if (cleanPath === '/api/sales/returns' && m === 'GET') {
    const rets = await db.sales_returns.toArray();
    return rets.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  if (cleanPath === '/api/sales' || cleanPath.startsWith('/api/sales/')) {
    if (cleanPath.endsWith('/return') && m === 'POST') {
      const id = cleanPath.replace('/api/sales/', '').replace('/return', '');
      const sale = await db.sales_cache.get(id);
      if (!sale) {
        const err = new Error('Sale invoice not found');
        err.status = 404;
        throw err;
      }
      if (sale.voided) {
        const err = new Error('Cannot return items from a voided invoice');
        err.status = 400;
        throw err;
      }
      const reqItems = Array.isArray(body?.items) ? body.items : [];
      const validLines = [];
      let refundTotal = 0;

      const updatedSaleItems = (sale.items || []).map((orig, idx) => {
        const match = reqItems.find(
          (r) =>
            (r.line_index !== undefined && Number(r.line_index) === idx) ||
            (String(r.product_id || '') === String(orig.product_id || '') &&
              String(r.variant_id || '') === String(orig.variant_id || '') &&
              String(r.name || '') === String(orig.name || ''))
        );
        if (!match || !(Number(match.qty) > 0)) return orig;
        const maxAvail = Math.max(0, Number(orig.qty || 0) - Number(orig.returned_qty || 0));
        const retQty = Math.min(maxAvail, Number(match.qty) || 0);
        if (retQty <= 0) return orig;
        const unitRate = Number(orig.rate || 0);
        const lineRefund = Math.round(retQty * unitRate * 100) / 100;
        refundTotal += lineRefund;
        validLines.push({
          product_id: orig.product_id,
          variant_id: orig.variant_id || null,
          name: orig.name || orig.product_name || 'Item',
          qty: retQty,
          rate: unitRate,
          amount: lineRefund,
          unit_multiplier: Number(orig.unit_multiplier || 1),
          serial_no: match.serial_no || orig.serial_no || '',
          condition: match.condition === 'damaged' ? 'damaged' : 'good',
        });
        return { ...orig, returned_qty: Number(orig.returned_qty || 0) + retQty };
      });

      if (!validLines.length) {
        const err = new Error('Enter at least one valid return quantity');
        err.status = 400;
        throw err;
      }

      const returnNo = `RTN-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(Math.random() * 9000 + 1000))}`;
      const wh = sale.warehouse_id || 'wh_shop';
      for (const line of validLines) {
        if (line.condition === 'good' && line.product_id) {
          const prod = await db.products.get(line.product_id);
          if (prod) {
            const units = line.qty * Number(line.unit_multiplier || 1);
            const ws = { wh_shop: Number(prod.stock_qty || 0), wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
            ws[wh] = Number(ws[wh] || 0) + units;
            const restored = applyVariantReturn(prod, line.variant_id || null, units);
            await db.products.update(prod.id, { variants: restored.variants, stock_qty: restored.stock_qty, warehouse_stocks: ws });
          }
          if (line.serial_no) {
            const sr = await db.imei_serials.where('serial_no').equals(line.serial_no).first();
            if (sr) await db.imei_serials.update(sr.id, { status: 'in_stock', invoice_no: null, customer_name: null });
          }
        }
      }

      const refundMethod = body?.refund_method === 'khata_credit' && sale.customer_id ? 'khata_credit' : 'cash';
      if (refundMethod === 'khata_credit' && sale.customer_id) {
        const cust = await db.customers.get(sale.customer_id);
        if (cust) {
          const nextBal = Math.max(0, Number(cust.balance || 0) - refundTotal);
          await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal });
          await db.customer_ledger.put({
            id: `cl_${Date.now()}`,
            customer_id: cust.id,
            date: todayKey(),
            ref: returnNo,
            description: `Sales Return (${sale.invoice_no})`,
            debit: 0,
            credit: refundTotal,
            note: body?.reason || '',
            created_at: new Date().toISOString(),
          });
        }
      }

      const allReturned = updatedSaleItems.every((it) => Number(it.returned_qty || 0) >= Number(it.qty || 0));
      await db.sales_cache.update(sale.id, {
        items: updatedSaleItems,
        return_status: allReturned ? 'returned' : 'partial_return',
        returned_total: Number(sale.returned_total || 0) + refundTotal,
      });

      const returnDoc = {
        id: `rtn_${Date.now()}`,
        return_no: returnNo,
        sale_id: sale.id,
        invoice_no: sale.invoice_no,
        customer_id: sale.customer_id || null,
        customer_name: sale.customer_name || 'Walk-in',
        items: validLines,
        refund_total: Math.round(refundTotal * 100) / 100,
        refund_method: refundMethod,
        reason: body?.reason || 'Customer Return',
        created_at: new Date().toISOString(),
      };
      await db.sales_returns.put(returnDoc);
      scheduleCloudSync();
      return returnDoc;
    }

    if (cleanPath.endsWith('/void') && m === 'POST') {
      const id = cleanPath.replace('/api/sales/', '').replace('/void', '');
      const sale = await db.sales_cache.get(id);
      if (!sale) {
        const err = new Error('Sale not found');
        err.status = 404;
        throw err;
      }
      if (sale.voided) {
        const err = new Error('Sale already voided');
        err.status = 400;
        throw err;
      }
      await db.sales_cache.update(id, { voided: true, void_reason: body?.reason || '' });
      for (const it of sale.items || []) {
        const prod = it.product_id ? await db.products.get(it.product_id) : null;
        if (prod) {
          const units = Number(it.base_qty ?? (Number(it.qty || 0) * Number(it.unit_multiplier || 1)));
          const wh = sale.warehouse_id || 'wh_shop';
          const ws = { wh_shop: Number(prod.stock_qty || 0), wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
          ws[wh] = Number(ws[wh] || 0) + units;
          const restored = applyVariantReturn(prod, it.variant_id || null, units);
          await db.products.update(prod.id, { variants: restored.variants, stock_qty: restored.stock_qty, warehouse_stocks: ws });
        }
        if (it.serial_no) {
          const sr = await db.imei_serials.where('serial_no').equals(it.serial_no).first();
          if (sr) await db.imei_serials.update(sr.id, { status: 'in_stock', invoice_no: null, customer_name: null });
        }
      }
      // Reverse ONLY the unpaid Khata portion (due_amount)
      const creditToReverse = Math.max(0, Number(sale.due_amount ?? 0) || 0);
      if (sale.customer_id && creditToReverse > 0) {
        const cust = await db.customers.get(sale.customer_id);
        if (cust) {
          const nextBal = Math.max(0, Number(cust.balance || 0) - creditToReverse);
          await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal });
          await db.customer_ledger.put({
            id: `cl_${Date.now()}`,
            customer_id: cust.id,
            date: todayKey(),
            ref: `VOID-${sale.invoice_no}`,
            description: 'Sale voided',
            debit: 0,
            credit: creditToReverse,
            created_at: new Date().toISOString(),
          });
        }
      }
      scheduleCloudSync();
      return { ok: true, id };
    }

    if (m === 'POST') {
      const settings = await getSettingsMap();
      const localTag = todayKey().replace(/-/g, '');
      const existingToday = (await db.sales_cache.toArray().catch(() => []))
        .filter((x) => String(x.invoice_no || '').startsWith(`INV-${localTag}-`));
      const nextSeq = String(existingToday.length + 1).padStart(4, '0');
      const invNo = body?.invoice_no || `INV-${localTag}-${nextSeq}`;
      const subtotal = Number(body?.subtotal ?? (body?.items || []).reduce((s, x) => s + Number(x.qty || 0) * Number(x.rate || 0), 0)) || 0;
      const total = Number(body?.total ?? Math.max(0, subtotal - Number(body?.discount || 0) - Number(body?.promo_discount || 0) + Number(body?.tax || 0))) || 0;
      const paidAmt = Number(body?.paid_amount ?? (body?.payment_method === 'khata' ? 0 : total)) || 0;
      const dueAmt = Math.max(0, Number(body?.due_amount ?? (total - paidAmt)) || 0);
      const warehouseId = body?.warehouse_id || 'wh_shop';
      const fbrEnabled = settings.fbr_enabled === '1' || settings.fbr_enabled === 'true' || Boolean(settings.fbr_pos_id);

      const sale = {
        ...body,
        id: body?.id || `sl_${Date.now()}`,
        invoice_no: invNo,
        items: await Promise.all((body?.items || []).map(async (it) => {
          const p = it.product_id ? await db.products.get(it.product_id) : null;
          return { ...it, cost_rate: Number(it.cost_rate ?? p?.purchase_rate ?? 0) };
        })),
        subtotal,
        total,
        paid_amount: paidAmt,
        due_amount: dueAmt,
        warehouse_id: warehouseId,
        fbr_pos_id: fbrEnabled ? (settings.fbr_pos_id || '') : undefined,
        fbr_invoice_no: fbrEnabled && settings.fbr_pos_id ? `${settings.fbr_pos_id}-${Date.now().toString().slice(-6)}` : undefined,
        created_at: new Date().toISOString(),
      };
      // Validate EVERYTHING before persisting the sale: a rejected sale
      // must leave no orphan row in sales_cache.
      // Serial / IMEI validation: track_serial lines need one serial per
      // unit, duplicates and already-sold serials are hard-blocked.
      if (Array.isArray(body?.items) && body.items.length) {
        const productsById = {};
        for (const it of body.items) {
          const pid = it.product_id || it.id;
          if (pid && !productsById[pid]) productsById[pid] = await db.products.get(pid).catch(() => null);
        }
        const registry = await db.imei_serials.toArray().catch(() => []);
        const pastSales = await db.sales_cache.toArray().catch(() => []);
        const soldSerials = new Set();
        for (const ps of pastSales) {
          for (const pi of ps.items || []) {
            if (pi.serial_no) soldSerials.add(String(pi.serial_no));
          }
        }
        const serialCheck = validateSaleSerials(
          body.items.map((it) => ({ ...it, product_id: it.product_id || it.id })),
          { serialRegistry: registry, soldSerials, productsById }
        );
        if (!serialCheck.ok) {
          const err = new Error(serialCheck.error);
          err.status = 400;
          throw err;
        }
      }

      // Variant-aware stock validation: aggregate per product+variant so a
      // sale can never oversell one size/color/weight-type. Validate ALL
      // lines before deducting any.
      if (Array.isArray(body?.items)) {
        const wanted = new Map();
        for (const item of body.items) {
          const pid = item.product_id || item.id;
          if (!pid) continue;
          const mult = Math.max(1, Number(item.unit_multiplier) || 1);
          const key = `${pid}::${item.variant_id || ''}`;
          wanted.set(key, (wanted.get(key) || 0) + Number(item.qty || 1) * mult);
        }
        for (const [key, units] of wanted) {
          const [pid, variantId] = key.split('::');
          const p = await db.products.get(pid);
          if (!p || p.is_service) continue;
          const check = applyVariantSale(p, variantId || null, units);
          if (!check.ok) {
            const err = new Error(check.error || 'Insufficient stock');
            err.status = 400;
            throw err;
          }
        }
        // Expiry hard-block + FEFO availability per product (grocery /
        // cosmetics / distribution): expired batches can never be sold.
        const perProduct = new Map();
        for (const [key, units] of wanted) {
          const pid = key.split('::')[0];
          perProduct.set(pid, (perProduct.get(pid) || 0) + units);
        }
        for (const [pid, units] of perProduct) {
          const p = await db.products.get(pid);
          if (!p || p.is_service) continue;
          if (productBatches(p).length === 0) continue;
          const fefo = fefoPick(p, units);
          if (!fefo.ok) {
            const err = new Error(fefo.error);
            err.status = 400;
            throw err;
          }
        }
      }

      // All validations passed — now persist the sale, then deduct stock.
      await db.sales_cache.put(sale);

      if (Array.isArray(body?.items)) {
        for (const item of body.items) {
          const pid = item.product_id || item.id;
          const mult = Math.max(1, Number(item.unit_multiplier) || 1);
          const deductUnits = Number(item.qty || 1) * mult;
          if (pid) {
            const p = await db.products.get(pid);
            if (p) {
              const ws = { wh_shop: Number(p.stock_qty || 0), wh_godown: 0, wh_van: 0, ...(p.warehouse_stocks || {}) };
              ws[warehouseId] = Math.max(0, Number(ws[warehouseId] ?? p.stock_qty ?? 0) - deductUnits);
              const fefo = productBatches(p).length > 0 ? fefoPick(p, deductUnits) : null;
              if (fefo?.ok && fefo.picks.length > 0) {
                item.batch_no = fefo.picks[0].batch_no;
                item.batch_picks = fefo.picks;
              }
              if (hasVariants(p) && item.variant_id) {
                const applied = applyVariantSale(p, item.variant_id, deductUnits);
                await db.products.update(pid, { variants: applied.variants, stock_qty: applied.stock_qty, warehouse_stocks: ws, ...(fefo?.ok ? { batches: fefo.batches } : {}) });
              } else {
                const newQty = Math.max(0, Number(p.stock_qty || 0) - deductUnits);
                await db.products.update(pid, { stock_qty: newQty, warehouse_stocks: ws, ...(fefo?.ok ? { batches: fefo.batches } : {}) });
              }
            }
          }
          if (item.serial_no) {
            const sr = await db.imei_serials.where('serial_no').equals(item.serial_no).first();
            if (sr) {
              await db.imei_serials.update(sr.id, {
                status: 'sold',
                invoice_no: invNo,
                customer_name: body?.customer_name || 'Walk-in',
                sold_at: sale.created_at,
              });
            } else if (pid) {
              const prod = await db.products.get(pid);
              await db.imei_serials.put({
                id: `ser_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                product_id: pid,
                product_name: prod?.name || item.name || 'Item',
                serial_no: item.serial_no,
                warehouse_id: warehouseId,
                warranty_months: Number(prod?.warranty_months || 12),
                status: 'sold',
                invoice_no: invNo,
                customer_name: body?.customer_name || 'Walk-in',
                sold_at: sale.created_at,
                created_at: sale.created_at,
              });
            }
          }
        }
      }

      // Persist FEFO batch stamps onto the saved sale items
      if (Array.isArray(body?.items) && body.items.some((it) => it.batch_picks)) {
        const stamped = sale.items.map((it, idx) => {
          const src = body.items[idx];
          return src?.batch_picks ? { ...it, batch_no: src.batch_no, batch_picks: src.batch_picks } : it;
        });
        await db.sales_cache.update(sale.id, { items: stamped });
        sale.items = stamped;
      }

      if (body?.customer_id) {
        const cust = await db.customers.get(body.customer_id);
        if (cust) {
          // Loyalty: clamp redemption to balance/bill/min-redeem, write the
          // earn+redeem ledger with running balance (mirrors backend).
          const loyaltyEnabled = settings.loyalty_enabled !== 'false';
          const pointValue = Number(settings.loyalty_point_value || 1) || 1;
          const minRedeem = Number(settings.loyalty_min_redeem || 0) || 0;
          let bal = Math.max(0, Number(cust.loyalty_points || 0));
          let redeemedPts = 0;
          let earnedPts = 0;
          if (loyaltyEnabled) {
            const clamped = loyaltyRedeem(body?.loyalty_points_redeemed || 0, bal, pointValue, total + Number(body?.loyalty_discount || 0), minRedeem);
            redeemedPts = clamped.points;
            if (redeemedPts > 0) {
              bal = Math.max(0, bal - redeemedPts);
              await db.loyalty_transactions.put({
                id: `lt_${Date.now()}_r`, customer_id: cust.id, type: 'redeem', points: -redeemedPts,
                balance_after: bal, sale_id: sale.id, invoice_no: invNo, note: 'POS redemption',
                created_at: sale.created_at,
              });
            }
            earnedPts = loyaltyEarnPoints(total, Number(settings.loyalty_rate || 100) || 100);
            if (earnedPts > 0) {
              bal += earnedPts;
              const expiryDays = Number(settings.loyalty_expiry_days || 0) || 0;
              await db.loyalty_transactions.put({
                id: `lt_${Date.now()}_e`, customer_id: cust.id, type: 'earn', points: earnedPts,
                balance_after: bal, sale_id: sale.id, invoice_no: invNo, note: 'POS earn',
                expires_at: expiryDays > 0 ? new Date(Date.now() + expiryDays * 86400000).toISOString() : null,
                created_at: sale.created_at,
              });
            }
            await db.sales_cache.update(sale.id, { loyalty_points_earned: earnedPts, loyalty_points_redeemed: redeemedPts });
          }
          const nextBal = Number(cust.balance || 0) + dueAmt;
          await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal, loyalty_points: bal });

          if (dueAmt > 0) {
            await db.customer_ledger.put({
              id: `cl_${Date.now()}`,
              customer_id: cust.id,
              date: todayKey(),
              ref: invNo,
              description: `POS Sale (${body.payment_method || 'khata'})`,
              debit: dueAmt,
              credit: 0,
              created_at: sale.created_at,
            });
          }
        }
      }
      scheduleCloudSync();
      return sale;
    }

    if (cleanPath.startsWith('/api/sales/') && m === 'GET') {
      const id = cleanPath.replace('/api/sales/', '');
      return await db.sales_cache.get(id);
    }

    const list = (await db.sales_cache.toArray()).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const page = Math.max(1, Number(params.get('page') || 1));
    const limit = Math.max(1, Number(params.get('limit') || 15));
    const start = (page - 1) * limit;
    return { data: list.slice(start, start + limit), sales: list.slice(start, start + limit), total: list.length, page, limit };
  }

  // 21. Promo Codes Validate
  if (cleanPath === '/api/promo-codes/validate' && m === 'POST') {
    const code = String(body?.code || '').trim().toUpperCase();
    if (code === 'SAVE10' || code === 'WELCOME10') {
      return { id: 'prm_10', code, discount_type: 'percent', discount_value: 10, max_discount: 5000 };
    }
    const err = new Error('Promo code not found');
    err.status = 404;
    throw err;
  }

  // 22. Alerts / WhatsApp / Templates / Logs
  const appendAlertLog = async (entry) => {
    const existing = (await metaGet('alerts_log', [])) || [];
    const next = [{ id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, created_at: new Date().toISOString(), ...entry }, ...existing].slice(0, 300);
    await metaSet('alerts_log', next);
    return next[0];
  };

  if (cleanPath === '/api/alerts/config') {
    if (m === 'PUT' || m === 'POST') {
      const prev = (await metaGet('alerts_config', { provider: 'log', enabled: {} })) || {};
      const next = { ...prev, ...(body || {}) };
      await metaSet('alerts_config', next);
      return next;
    }
    return await metaGet('alerts_config', { provider: 'log', enabled: {} });
  }

  if (cleanPath === '/api/alerts/templates') {
    if (m === 'PUT' || m === 'POST') {
      const tpls = Array.isArray(body?.templates) ? body.templates : [];
      await metaSet('alerts_templates', tpls);
      return tpls;
    }
    return await metaGet('alerts_templates', []);
  }

  if (cleanPath === '/api/alerts/log') {
    const statusFilter = params.get('status') || '';
    const limit = Math.max(1, Number(params.get('limit') || 25));
    const offset = Math.max(0, Number(params.get('offset') || 0));
    let list = (await metaGet('alerts_log', [])) || [];
    if (statusFilter) list = list.filter((x) => x.status === statusFilter);
    return { rows: list.slice(offset, offset + limit), total: list.length };
  }

  if (cleanPath.startsWith('/api/alerts/retry/') && m === 'POST') {
    const id = cleanPath.replace('/api/alerts/retry/', '');
    const list = (await metaGet('alerts_log', [])) || [];
    const next = list.map((x) => (String(x.id) === String(id) ? { ...x, status: 'sent', retried_at: new Date().toISOString() } : x));
    await metaSet('alerts_log', next);
    return { ok: true };
  }

  if (cleanPath === '/api/alerts/test' && m === 'POST') {
    const row = await appendAlertLog({
      channel: body?.channel || 'whatsapp',
      to: body?.to || '',
      template_key: 'test',
      message: body?.message || 'Shopigo test alert',
      status: 'sent',
    });
    return { ok: true, status: 'sent', entry: row };
  }

  if (cleanPath === '/api/alerts/udhar-reminder' && m === 'POST') {
    const ids = body?.customer_ids || [];
    const allCusts = await db.customers.toArray();
    const skipped = [];
    let queued = 0;
    for (const id of ids) {
      const c = allCusts.find((x) => String(x.id) === String(id));
      if (!c || !c.phone) {
        skipped.push(id);
        continue;
      }
      queued += 1;
      await appendAlertLog({
        channel: 'whatsapp',
        to: c.phone,
        customer_name: c.name,
        template_key: 'udhar_reminder',
        message: `Khata reminder sent to ${c.name} (${c.phone}) for balance Rs. ${c.balance ?? 0}`,
        status: 'sent',
      });
    }
    return { ok: true, queued, skipped };
  }

  if (cleanPath === '/api/alerts/receipt-share' && m === 'POST') {
    await appendAlertLog({
      channel: 'whatsapp',
      to: body?.to || '',
      template_key: 'receipt_share',
      message: `Digital receipt shared for invoice ${body?.invoice_no || body?.sale_id || ''}`,
      status: 'sent',
    });
    return { ok: true };
  }

  // 22B. Database Backup Export & Restore
  if (cleanPath === '/api/backup/export') {
    const tables = {};
    for (const key of SYNC_TABLE_KEYS) {
      if (!db[key]) continue;
      if (key === 'settings') {
        const srows = await db.settings.toArray();
        tables.settings = srows.reduce((acc, r) => {
          acc[r.key] = r.value;
          return acc;
        }, {});
      } else {
        tables[key] = await db[key].toArray();
      }
    }
    return { ok: true, app: 'shopigo', exported_at: new Date().toISOString(), tables };
  }

  if (cleanPath === '/api/backup/restore' && m === 'POST') {
    const tables = body?.tables || body || {};
    let restored_rows = 0;
    for (const [key, val] of Object.entries(tables)) {
      if (!db[key]) continue;
      if (key === 'settings' && val && typeof val === 'object' && !Array.isArray(val)) {
        const entries = Object.entries(val).map(([k, v]) => ({ key: k, value: v }));
        if (entries.length) {
          await db.settings.bulkPut(entries);
          restored_rows += entries.length;
        }
      } else if (Array.isArray(val)) {
        await db[key].clear();
        if (val.length) await db[key].bulkPut(val);
        restored_rows += val.length;
      }
    }
    scheduleCloudSync();
    return { ok: true, restored_rows };
  }

  // 22C. AI Key Verification Endpoint
  if (cleanPath === '/api/ai/test-key' && m === 'POST') {
    const apiKey = String(body?.api_key || '').trim();
    const provider = String(body?.provider || 'auto');
    if (!apiKey) {
      const err = new Error('API key is required');
      err.status = 400;
      throw err;
    }
    const t0 = performance.now();
    const isGroq = provider === 'groq' || apiKey.startsWith('gsk_');
    if (isGroq) {
      const r = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) {
        const err = new Error(`Groq rejected key (HTTP ${r.status})`);
        err.status = 400;
        throw err;
      }
      return { ok: true, model: 'llama-3.3-70b-versatile', latency_ms: Math.round(performance.now() - t0) };
    }
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!r.ok) {
      const err = new Error(`Gemini rejected key (HTTP ${r.status})`);
      err.status = 400;
      throw err;
    }
    return { ok: true, model: 'gemini-2.5-flash', latency_ms: Math.round(performance.now() - t0) };
  }

  // 22D. Role Permissions Matrix & Factory Reset
  if (cleanPath === '/api/roles/permissions') {
    const defaultMatrix = {
      manager: { discount: true, void: true, refund: true, reports: true, settings: false },
      cashier: { discount: true, void: false, refund: false, reports: false, settings: false },
      order_booker: { discount: true, void: false, refund: false, reports: false, settings: false },
      distributor: { discount: false, void: false, refund: false, reports: true, settings: false },
    };
    if (m === 'PUT' && body?.matrix) {
      await db.settings.put({ key: 'roles_permissions_matrix', value: JSON.stringify(body.matrix) });
      scheduleCloudSync();
      return { ok: true, matrix: body.matrix };
    }
    const savedRow = await db.settings.get('roles_permissions_matrix');
    let parsed = defaultMatrix;
    if (savedRow?.value) {
      try { parsed = { ...defaultMatrix, ...JSON.parse(savedRow.value) }; } catch {}
    }
    return { roles: Object.keys(parsed), matrix: parsed };
  }

  if (cleanPath === '/api/factory-reset' && m === 'POST') {
    for (const k of ['products', 'categories', 'customers', 'customer_ledger', 'suppliers', 'supplier_payments', 'purchase_orders', 'expenses', 'day_closes', 'distribution_orders', 'distribution_trips', 'sales_cache', 'sales_returns', 'chakki_runs', 'imei_serials']) {
      if (db[k]) await db[k].clear();
    }
    await db.customers.put({ id: 'cust_walkin', name: 'Walk-in Customer', phone: '', address: '', balance: 0, current_balance: 0, credit_limit: 0, loyalty_points: 0, price_tier: 'retail', is_walkin: true });
    scheduleCloudSync();
    return { ok: true };
  }

  // 23. Sync pull / push (Dexie + Remote Multi-Tenant Cloud Store)
  if (cleanPath === '/api/sync/pull') {
    await pullRemoteShopigoSnapshot();
    await normalizeAndBackfillCatalog();
    const [prods, cats, custs, sales] = await Promise.all([
      db.products.toArray(),
      db.categories.toArray(),
      db.customers.toArray(),
      db.sales_cache.toArray(),
    ]);
    return {
      products: prods.length ? prods : SAMPLE_PRODUCTS,
      categories: cats.length ? cats : SAMPLE_CATEGORIES,
      customers: custs.length ? custs : SAMPLE_CUSTOMERS,
      settings: await getSettingsMap(),
      sales,
      server_time: new Date().toISOString(),
    };
  }

  if (cleanPath === '/api/sync/push') {
    const pushedSales = body?.sales || [];
    for (const s of pushedSales) {
      await db.sales_cache.put({ ...s, id: s.id || s.client_uuid || `sl_${Date.now()}` });
    }
    await pushSnapshotToCloud();
    return {
      results: pushedSales.map((s) => ({
        client_uuid: s.client_uuid,
        sale_id: s.id || `sl_${Date.now()}`,
        duplicate: false,
      })),
    };
  }

  return { ok: true };
}
