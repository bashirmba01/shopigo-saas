// Full-Stack Offline-First + Multi-Tenant Cloud Sync Fallback Engine for Shopigo Commercial ERP
// Serves zero-latency Dexie (IndexedDB) persistence on Cloudflare Pages / PWA and synchronizes
// multi-tenant store snapshots cleanly with https://api.mbasofthub.com/api/shopigo/sync*.
import { db, metaGet, metaSet } from './db';
import { getShopigoTenantDomain, isShopigoCloudSaasMode, normalizeTenantDomainInput, setShopigoTenantDomain, shopigoSaasService } from '../services/saasSubscriptionService';
import {
  hashPin, makePasswordHash, mergeFallbackUser, publicFallbackUser,
  shouldProvisionSeedPassword, validPinFormat, verifyFallbackPassword, verifyFallbackPin,
} from '../utils/userPin';
import { buildSaasRenewPayload, isTenantTokenUsable, renewAuthHeaders, saasStatusToBilling } from '../utils/subscriptionRenew';
import { applyVariantSale, applyVariantReturn, hasVariants } from '../utils/variantStock';
import { fefoPick, addBatch, productBatches } from '../utils/fefo';
import {
  profitByProduct, profitByCategory, stockInsights, loyaltyEarnPoints, loyaltyRedeem,
  scheduleDueState, scheduleSummary, shiftExpectedCash, shiftDifference, priceChanges,
} from '../utils/advanced';
import { provisionOfflineVerifier, verifyOfflineLogin } from './offlineAuth';
import { normalizePhonePk, buildWaPayload, waErrorDetail, normalizeAlertLogRow, buildTestResult, resolveWaTemplateFromCfg, buildWaParamsFor } from '../utils/waAlert';
import { getActiveShopigoPack, getProductPack, packMatches, normalizeShopigoPack } from '../utils/packFilter';
import { defaultCategoriesForPack } from '../utils/packs.js';
import { validateSaleSerials } from '../utils/serialSale.js';
import { round2, computeSaleTotals, computePayments, computeRefund, loyaltyReturnAdjustment, isLoyaltyEnabledSetting } from '../utils/saleMath.mjs';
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

// Tenant-authenticated fetch for the SaaS snapshot sync endpoints
// (/api/shopigo/sync*). The backend requires a session token there:
// without Authorization it answers 401 "session token required", so a
// bare x-tenant-domain call silently syncs nothing (products created
// on one device never reach another). Mirror the renewal flow: attach
// the stored tenant token (license key fallback), and on 401 exchange
// it via /api/saas/tenant-token/refresh and retry once.
async function fetchTenantSync(url, init = {}) {
  const attempt = (tenantToken) => fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      'x-tenant-domain': getShopigoTenantDomain(),
      ...renewAuthHeaders({ tenantToken, licenseKey: getCachedLicenseKey() }),
    },
  });
  let tenantToken = getStoredTenantToken();
  if (!isTenantTokenUsable(tenantToken)) tenantToken = (await refreshTenantToken()) || tenantToken;
  let res = await attempt(tenantToken);
  if (res.status === 401) {
    const fresh = await refreshTenantToken();
    if (fresh) res = await attempt(fresh);
  }
  return res;
}

// Direct delivery of a renewal request to the SaaS backend. Returns
// { delivered: 'sent' | 'already-pending' } on server acceptance, throws
// a status-carrying error on definitive 4xx rejection, and returns
// { delivered: 'queued', queueReason } when delivery could not complete
// so the caller queues it for later. queueReason distinguishes WHY:
//   'offline' — browser reports offline;
//   'network' — fetch itself failed (connection dropped mid-flight);
//   'auth'    — no usable tenant credential in this session (token
//               never stored for a restored/local session, license
//               cache empty) or the server answered 401 after a
//               refresh retry: delivery resumes after next sign-in,
//               which flushes the queue;
//   'server'  — 5xx from the SaaS backend;
//   'local'   — not cloud SaaS mode (installer): local queue + sync.
// The UI wording follows the reason — "back online" is only claimed
// for offline/network, never while the app itself shows Online.
async function deliverRenewRequest(request) {
  if (!isShopigoCloudSaasMode()) return { delivered: 'queued', queueReason: 'local' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { delivered: 'queued', queueReason: 'offline' };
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
  // No credential at all: the backend would 401 for certain. Queue as
  // 'auth' so the UI can say "sign in again" instead of "back online";
  // the login handler flushes the queue once a token is stored.
  if (!isTenantTokenUsable(tenantToken) && !getCachedLicenseKey()) {
    return { delivered: 'queued', queueReason: 'auth' };
  }
  let res;
  let data;
  try {
    ({ res, data } = await attempt(tenantToken));
    if (res.status === 401) {
      const fresh = await refreshTenantToken();
      if (fresh) ({ res, data } = await attempt(fresh));
    }
  } catch {
    return { delivered: 'queued', queueReason: 'network' };
  }
  if (res.ok && data?.ok) {
    return { delivered: data.alreadyPending ? 'already-pending' : 'sent', requestId: data.requestId, alreadyPending: Boolean(data.alreadyPending) };
  }
  if (res.status === 401) return { delivered: 'queued', queueReason: 'auth' };
  if (res.status >= 400 && res.status < 500) {
    const err = new Error(data?.error || `Renewal request rejected (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  return { delivered: 'queued', queueReason: 'server' };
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
        value: JSON.stringify({ ...queued, delivered: out.delivered, queueReason: out.queueReason || null, requestId: out.requestId || null }),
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
    const subtotal = o.items.reduce((s, it) => {
      const units = Number(it.total_units ?? it.qty ?? 0) || 0;
      const tp = Number(it.unit_tp ?? it.rate ?? 0) || 0;
      const discPct = Math.min(100, Math.max(0, Number(it.discount_percent) || 0));
      const computed = units * tp * (1 - discPct / 100);
      // Prefer recomputed value; fall back to stored line_total only when
      // the line carries no rate information (legacy rows).
      return s + (tp > 0 ? computed : Number(it.line_total ?? it.amount ?? 0) || 0);
    }, 0);
    const discount = Math.min(subtotal, Math.max(0, Number(o.discount) || 0));
    const schemeDiscount = Math.min(subtotal - discount, Math.max(0, Number(o.scheme_discount) || 0));
    const tax = Math.max(0, Number(o.tax) || 0);
    return Math.round(Math.max(0, subtotal - discount - schemeDiscount + tax) * 100) / 100;
  }
  return Math.round(Number(o?.total || 0) * 100) / 100;
}

function daysBetween(dateStr, refNow = Date.now()) {
  const ts = new Date(dateStr || refNow).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((refNow - ts) / 86400000));
}

// Calendar days between two local date keys ("din" ageing, matching the
// backend khataAgeing semantics — not 24h wall-clock spans).
function calendarDaysBetweenKeys(aKey, bKey) {
  const toMs = (k) => {
    const [y, m, d] = String(k).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toMs(bKey) - toMs(aKey)) / 86400000);
}

// round2 comes from ../utils/saleMath.mjs (shared sale-math mirror).

// FIFO Receivable Aging: settles oldest debits first using total
// payments/credits, then RECONCILES against the customer balance (the
// KPI source) exactly like backend khataAgeing: ledger-open above the
// balance is trimmed from the newest items; a balance above the ledger
// (seeded/opening khata with no rows) is aged from the customer's
// created_at. Bucket totals therefore always equal the balance.
export function computeCustomerAging(ledgerRows = [], fallbackBalance = 0, customerCreatedAt = null) {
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
      openItems.push({ date: d.date, amount: round2(d.amount - remCredit) });
      remCredit = 0;
    }
  }

  const balance = Math.max(0, round2(fallbackBalance));
  let openTotal = round2(openItems.reduce((s, i) => s + i.amount, 0));
  if (openTotal > balance + 0.005) {
    // Balance is authoritative: stale ledger excess comes off the
    // newest open items first (FIFO keeps the oldest outstanding).
    let excess = round2(openTotal - balance);
    for (let i = openItems.length - 1; i >= 0 && excess > 0; i--) {
      const cut = Math.min(openItems[i].amount, excess);
      openItems[i] = { ...openItems[i], amount: round2(openItems[i].amount - cut) };
      excess = round2(excess - cut);
    }
  } else if (balance > openTotal + 0.005) {
    // Opening/seeded debit with no ledger row: it predates the ledger,
    // so it is aged from the customer's creation date.
    openItems.unshift({ date: customerCreatedAt || new Date().toISOString(), amount: round2(balance - openTotal) });
  }

  const aging = {
    current_0_15: 0,
    bucket_16_30: 0,
    bucket_31_60: 0,
    bucket_60_plus: 0,
    oldest_days: 0,
  };

  const today = todayKey();
  for (const it of openItems) {
    if (!(it.amount > 0.005)) continue;
    const age = Math.max(0, calendarDaysBetweenKeys(localDateKey(it.date), today));
    if (age > aging.oldest_days) aging.oldest_days = age;
    if (age <= 15) aging.current_0_15 += it.amount;
    else if (age <= 30) aging.bucket_16_30 += it.amount;
    else if (age <= 60) aging.bucket_31_60 += it.amount;
    else aging.bucket_60_plus += it.amount;
  }
  aging.current_0_15 = round2(aging.current_0_15);
  aging.bucket_16_30 = round2(aging.bucket_16_30);
  aging.bucket_31_60 = round2(aging.bucket_31_60);
  aging.bucket_60_plus = round2(aging.bucket_60_plus);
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
  'employees',
  'attendance',
  'payroll',
  'appointments',
  'settings',
  'users', // PIN hashes (never plaintext) sync so counter PINs work per-tenant, not per-device
  'loyalty_transactions',
  'supplier_schedules',
  'shifts',
  'price_history',
];

// Settings keys that must never leave the device in a cloud snapshot
// (mirrors backend secrets.js): credentials stay local even though the
// snapshot store is tenant-scoped.
const SECRET_SETTING_RE = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|license_key|_pin$|pin_hash|credential)/i;
export function isSecretFallbackSettingKey(key) {
  return SECRET_SETTING_RE.test(String(key || ''));
}

// Settings recency: a locally-saved setting must never be clobbered by
// a cloud pull that raced ahead of the debounced push (the pull merge
// is remote-wins per key and snapshot settings carry no timestamps).
// Local PUTs mark keys dirty; a successful push clears them; pulls
// skip dirty keys so the newest local value always wins.
const SETTINGS_DIRTY_META = 'settings_dirty_keys';
export async function getDirtySettingKeys() {
  const raw = await metaGet(SETTINGS_DIRTY_META, {}).catch(() => ({}));
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}
export async function markSettingsDirty(keys) {
  const list = [...new Set((keys || []).map((k) => String(k)).filter(Boolean))];
  if (!list.length) return;
  const cur = await getDirtySettingKeys();
  const now = Date.now();
  for (const k of list) cur[k] = now;
  await metaSet(SETTINGS_DIRTY_META, cur).catch(() => {});
}
export async function clearSettingsDirty(keys) {
  const list = [...new Set((keys || []).map((k) => String(k)).filter(Boolean))];
  if (!list.length) return;
  const cur = await getDirtySettingKeys();
  let changed = false;
  for (const k of list) {
    if (k in cur) { delete cur[k]; changed = true; }
  }
  if (changed) await metaSet(SETTINGS_DIRTY_META, cur).catch(() => {});
}
// Pull-merge decision for one remote settings row: local dirty (saved
// here, not yet pushed) always wins over the stale cloud copy.
export function shouldApplyRemoteSetting(key, dirtyMap) {
  return !(dirtyMap && Object.prototype.hasOwnProperty.call(dirtyMap, String(key)));
}

export async function pushSnapshotToCloud() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, offline: true };
  try {
    const tenantId = getShopigoTenantDomain();
    const dirtyAtStart = await getDirtySettingKeys();
    const tables = {};
    for (const key of SYNC_TABLE_KEYS) {
      if (!db[key]) continue;
      if (key === 'settings') {
        const srows = await db.settings.toArray();
        tables.settings = srows.reduce((acc, r) => {
          if (!isSecretFallbackSettingKey(r.key)) acc[r.key] = r.value;
          return acc;
        }, {});
      } else if (key === 'users') {
        // Hashes sync (cross-device PIN/password login); plaintext
        // fields never do.
        tables.users = (await db.users.toArray()).map((u) => {
          const { pin, password, ...rest } = u;
          return rest;
        });
      } else {
        tables[key] = await db[key].toArray();
      }
    }
    const res = await fetchTenantSync(`${CLOUD_SYNC_BASE}/api/shopigo/sync-batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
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
    // The snapshot now carries these settings: they are no longer
    // local-only, so future pulls may apply remote values again.
    await clearSettingsDirty(Object.keys(dirtyAtStart));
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
    const res = await fetchTenantSync(
      `${CLOUD_SYNC_BASE}/api/shopigo/sync?tenant_id=${encodeURIComponent(tenantId)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const tables = data?.tables;
    if (tables && typeof tables === 'object' && Object.keys(tables).length > 0) {
      for (const [k, rows] of Object.entries(tables)) {
        if (!db[k]) continue;
        if (k === 'settings' && rows && typeof rows === 'object' && !Array.isArray(rows)) {
          // Per-key merge (remote wins for keys it carries): clearing
          // first would wipe local-only keys (roles matrix, pending
          // renewal request, device prefs) the snapshot does not hold.
          // Keys saved locally but not yet pushed (dirty) are skipped:
          // the cloud copy is stale for them and must not revert a
          // just-saved setting (e.g. loyalty_enabled=false).
          const dirtyMap = await getDirtySettingKeys();
          const srows = Object.entries(rows)
            .filter(([key]) => !isSecretFallbackSettingKey(key))
            .filter(([key]) => shouldApplyRemoteSetting(key, dirtyMap))
            .map(([key, value]) => ({ key, value }));
          if (srows.length) await db.settings.bulkPut(srows);
          if (Object.keys(dirtyMap).length) scheduleCloudSync();
        } else if (Array.isArray(rows) && rows.length > 0) {
          // Non-destructive merge by primary key (never wipe local rows missing from remote snapshot — N1).
          // Last-write-wins by updated_at/created_at; when neither side
          // carries a timestamp the LOCAL row wins (a remote row with no
          // clock must not overwrite a local edit).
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
              if (rTs > pTs || (rTs === pTs && rTs > 0)) {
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
    // Domain optional in cloud mode (2026-12-28 defect): username+password
    // find the shop server-side, so a wrong/stale domain no longer reads
    // as wrong credentials. An explicit domain (needsDomain retry) and
    // non-cloud (installer/local) logins keep the scoped check.
    const explicitDomain = normalizeTenantDomainInput(body?.domain);
    const scopedDomain = explicitDomain || (isShopigoCloudSaasMode() ? '' : getShopigoTenantDomain());

    if (u && p) {
      try {
        const res = await fetch(`${CLOUD_SYNC_BASE}/api/saas/verify-tenant-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(scopedDomain ? { domain: scopedDomain } : {}),
            username: u,
            password: p,
            productCode: 'SHP',
          }),
        });
        const d = await res.json().catch(() => null);
        if (res.ok && d?.authenticated) {
          // Auto-detected shop may differ from this portal's domain:
          // follow it so data/sync land on the right shop.
          const detectedDomain = normalizeTenantDomainInput(d.domain);
          if (detectedDomain && detectedDomain !== getShopigoTenantDomain()) {
            setShopigoTenantDomain(detectedDomain);
          }
          const user = {
            id: d.user?.id || d.id || `usr_${u}`,
            username: d.username || d.user?.username || String(username).trim(),
            role: d.role || d.user?.role || 'admin',
            tenant_id: d.tenant_id || d.tenant?.id || detectedDomain || getShopigoTenantDomain(),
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
        if (d?.needsDomain) {
          // Same username+password on more than one shop: UI asks for the
          // domain and retries — not a credential failure, no local fallback.
          const err = new Error(d.message || 'Ye username ek se zyada shop par hai — apni shop ka domain likhein.');
          err.status = 400;
          err.needsDomain = true;
          err.serverMessage = err.message;
          throw err;
        }
        if (res.status === 401 || res.status === 403 || d?.rejected
          || (res.ok && d && d.authenticated === false && d.hasCloudAccount === true)) {
          const err = new Error(d?.message || 'Username ya password sahi nahi hai — dobara check karke dalen.');
          err.status = 401;
          err.serverMessage = d?.message || '';
          throw err;
        }
        if (res.status === 429) {
          // Rate-limited by the SaaS verifier: fail closed with the
          // server's message. Falling through to local verification
          // would both misreport this as bad credentials and let a
          // stale local credential bypass the cloud lockout.
          const err = new Error(d?.message || d?.error || 'Bohat zyada koshishain ho gayi hain — thodi dair baad dobara try karein.');
          err.status = 429;
          err.serverMessage = d?.message || '';
          throw err;
        }
      } catch (err) {
        if (err && (err.status === 401 || err.status === 429 || err.needsDomain)) throw err;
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
      // Mirror the backend: billing/license/trial-owned keys are not
      // writable through settings (the SaaS mirror writes them directly
      // to db.settings, never through this handler).
      const BLOCKED_SETTING_KEYS = new Set([
        'subscription_status', 'subscription_expiry', 'subscription_plan',
        'license_key', 'license_status', 'license_pack',
        'trial_started_at', 'trial_pack', 'trial_device_id', 'last_close_date',
        'permissions',
      ]);
      const pairs = body.key !== undefined
        ? [[String(body.key), body.value]]
        : Object.entries(body);
      const ignored = [];
      const updated = [];
      for (const [k, v] of pairs) {
        if (BLOCKED_SETTING_KEYS.has(k)) { ignored.push(k); continue; }
        if (k === 'tax_rate' && v !== '' && v !== null && v !== undefined) {
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > 100) {
            const err = new Error('tax_rate must be a number between 0 and 100');
            err.status = 400;
            throw err;
          }
        }
        // Loyalty settings parity with backend settingsUtil clamps:
        // junk must never persist into the sale engines.
        if (k === 'loyalty_enabled') {
          const stored = ['false', '0', 'no', 'off'].includes(String(v).toLowerCase()) || v === false ? 'false' : 'true';
          await db.settings.put({ key: k, value: stored });
          updated.push(k);
          continue;
        }
        // Sidebar background parity with backend settingsUtil: unknown
        // modes fall back to Default Art, visibility clamps to 0..100,
        // and the image data URL is size-bounded like the logo.
        if (k === 'sidebar_bg_mode') {
          const stored = ['default', 'custom_image', 'logo', 'brand', 'none'].includes(v) ? v : 'default';
          await db.settings.put({ key: k, value: stored });
          updated.push(k);
          continue;
        }
        if (k === 'sidebar_bg_visibility') {
          const n = Number(v);
          const stored = String(Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 100);
          await db.settings.put({ key: k, value: stored });
          updated.push(k);
          continue;
        }
        if (k === 'sidebar_bg_image' && String(v ?? '').length > 5_000_000) {
          const err = new Error('sidebar background image is too large (max ~5 MB)');
          err.status = 400;
          throw err;
        }
        if ((k === 'loyalty_rate' || k === 'loyalty_point_value' || k === 'loyalty_min_redeem' || k === 'loyalty_expiry_days')
          && v !== '' && v !== null && v !== undefined) {
          const n = Number(v);
          const min = k === 'loyalty_rate' ? 1 : 0;
          if (!Number.isFinite(n) || n < min || (k === 'loyalty_point_value' && n <= 0)) {
            const err = new Error(`${k} must be a valid number`);
            err.status = 400;
            throw err;
          }
        }
        // Object values (cashmemo_columns...) persist as JSON text.
        const stored = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
        await db.settings.put({ key: k, value: stored === undefined || stored === null ? '' : String(stored) });
        updated.push(k);
      }
      if (body.store_name !== undefined) localStorage.setItem('shopigo_store_name', String(body.store_name));
      if (body.store_address !== undefined) localStorage.setItem('shopigo_store_address', String(body.store_address));
      if (body.store_phone !== undefined) localStorage.setItem('shopigo_store_phone', String(body.store_phone));
      if (body.store_whatsapp !== undefined) localStorage.setItem('shopigo_store_whatsapp', String(body.store_whatsapp));
      if (body.business_pack) localStorage.setItem('shopigo_active_pack', body.business_pack);
      if (body.currency) localStorage.setItem('shopigo_currency', body.currency);
      localStorage.setItem('shopigo_onboarded', '1');
      // These keys are newer than the cloud snapshot until the push
      // lands; pulls must not revert them in the meantime.
      await markSettingsDirty(updated);
      scheduleCloudSync();
      return { ok: true, updated, ...(ignored.length ? { ignored } : {}) };
    }
    return await getSettingsMap();
  }

  // 2b. Change password (offline/cloud mode): verify the current
  // password against the local hash/verifier, then store the new hash.
  // Previously this fell through to the {ok:true} tail — a false success.
  if (cleanPath === '/api/auth/change-password' && m === 'POST') {
    const { oldPassword, newPassword } = body || {};
    if (!oldPassword || !newPassword || String(newPassword).length < 8) {
      const err = new Error('New password must be at least 8 characters');
      err.status = 400;
      throw err;
    }
    if (String(newPassword) === String(oldPassword)) {
      const err = new Error('New password must be different from the current password');
      err.status = 400;
      throw err;
    }
    let profile = null;
    try {
      const cur = JSON.parse(localStorage.getItem('shopigo_user') || 'null');
      if (cur?.username) profile = await verifyLocalPassword(String(cur.username).toLowerCase(), String(oldPassword));
    } catch {}
    if (!profile) {
      // Fall back to the offline verifier (throws 401/429 on failure).
      const cur = JSON.parse(localStorage.getItem('shopigo_user') || 'null');
      profile = await verifyOfflineLogin(String(cur?.username || '').toLowerCase(), String(oldPassword));
    }
    await ensureFallbackUsers();
    const users = await db.users.toArray();
    const row = users.find((x) => String(x.username || '').trim().toLowerCase() === String(profile.username || '').toLowerCase());
    if (row) {
      const pair = await makePasswordHash(String(newPassword));
      await db.users.put({ ...row, ...pair, updated_at: new Date().toISOString() });
    }
    await provisionOfflineVerifier(String(profile.username || '').toLowerCase(), String(newPassword), profile);
    scheduleCloudSync();
    return { ok: true };
  }

  // 3. Users (ensureFallbackUsers defined above, before Auth Login)
  if (cleanPath === '/api/auth/pin-login' && m === 'POST') {
    await ensureFallbackUsers();
    const pin = String(body?.pin ?? '');
    // Brute-force lockout mirrors the backend (5 failures -> 15 min).
    const PIN_LOCK_KEY = 'shopigo_pin_lockout';
    let lock = { attempts: 0, lockedUntil: 0 };
    try { lock = JSON.parse(localStorage.getItem(PIN_LOCK_KEY) || 'null') || lock; } catch {}
    if (lock.lockedUntil && lock.lockedUntil > Date.now()) {
      const err = new Error('Too many failed PIN attempts — try again in 15 minutes');
      err.status = 429;
      throw err;
    }
    const users = (await db.users.toArray()).sort(
      (a, b) => String(a.created_at || a.id).localeCompare(String(b.created_at || b.id))
    );
    let matched = null;
    for (const u of users) {
      if (await verifyFallbackPin(u, pin)) { matched = u; break; }
    }
    if (!matched) {
      lock.attempts = (lock.attempts || 0) + 1;
      if (lock.attempts >= 5) {
        lock.lockedUntil = Date.now() + 15 * 60 * 1000;
        lock.attempts = 0;
      }
      try { localStorage.setItem(PIN_LOCK_KEY, JSON.stringify(lock)); } catch {}
      const err = new Error('Wrong PIN');
      err.status = 401;
      throw err;
    }
    try { localStorage.removeItem(PIN_LOCK_KEY); } catch {}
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
      const username = String(body?.username || '').trim();
      if (!username) {
        const err = new Error('username is required');
        err.status = 400;
        throw err;
      }
      if (body?.password && String(body.password).length < 8) {
        const err = new Error('password must be at least 8 characters');
        err.status = 400;
        throw err;
      }
      const VALID_FALLBACK_ROLES = ['admin', 'manager', 'cashier', 'chef', 'teacher', 'order_booker', 'distributor'];
      if (body?.role && !VALID_FALLBACK_ROLES.includes(body.role)) {
        const err = new Error(`role must be one of: ${VALID_FALLBACK_ROLES.join(', ')}`);
        err.status = 400;
        throw err;
      }
      const existingUsers = await db.users.toArray();
      if (existingUsers.some((x) => String(x.username || '').trim().toLowerCase() === username.toLowerCase())) {
        const err = new Error('username already exists');
        err.status = 400;
        throw err;
      }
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
      if (body?.password && String(body.password).length < 8) {
        const err = new Error('password must be at least 8 characters');
        err.status = 400;
        throw err;
      }
      // Never strand the shop without an active admin (mirrors backend).
      if (body && (body.role !== undefined || body.is_active !== undefined)) {
        const all = await db.users.toArray();
        const target = all.find((x) => String(x.id) === String(id));
        if (target && target.role === 'admin' && target.is_active !== false) {
          const demotes = body.role !== undefined && body.role !== 'admin';
          const deactivates = body.is_active !== undefined && !body.is_active;
          const activeAdmins = all.filter((x) => x.role === 'admin' && x.is_active !== false);
          if ((demotes || deactivates) && activeAdmins.length <= 1) {
            const err = new Error('Cannot demote or deactivate the last active admin');
            err.status = 400;
            throw err;
          }
        }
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
      // Soft-delete like the backend (deactivate, never hard-delete):
      // a hard delete would resurrect on the next cloud merge, and the
      // tombstone row (is_active:false + fresh updated_at) is what
      // propagates the removal to other devices.
      const existing = await db.users.get(id);
      if (existing) {
        await db.users.put({ ...existing, is_active: false, updated_at: new Date().toISOString() });
      }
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
    let queueReason = 'network';
    let requestId = null;
    let alreadyPending = false;
    const out = await deliverRenewRequest(request);
    if (out) {
      delivered = out.delivered;
      queueReason = out.queueReason || null;
      requestId = out.requestId || null;
      alreadyPending = out.alreadyPending;
    }
    // Persist + cloud-sync the request so the owner can act on it; the
    // subscription itself only changes after owner approval.
    await db.settings.put({
      key: 'renewal_request_pending',
      value: JSON.stringify({ ...request, delivered, queueReason, requestId }),
    }).catch(() => {});
    scheduleCloudSync();
    return { ok: true, ...request, delivered, queueReason, requestId, alreadyPending };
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
    const prodBad = (b, partial) => {
      const nn = (v) => Number.isFinite(Number(v)) && Number(v) >= 0;
      if (!partial && (!b?.name || !String(b.name).trim())) return 'name is required';
      if (b?.name !== undefined && !String(b.name).trim()) return 'name cannot be empty';
      for (const f of ['sale_rate', 'purchase_rate', 'stock_qty', 'min_stock']) {
        if (b?.[f] !== undefined && b[f] !== null && b[f] !== '' && !nn(b[f])) return `${f} must be a non-negative number`;
      }
      if (!partial && (b?.sale_rate === undefined || b?.sale_rate === null || !nn(b.sale_rate))) return 'valid sale_rate is required';
      if (b?.expiry_date && !/^\d{4}-\d{2}(-\d{2})?$/.test(String(b.expiry_date))) return 'expiry_date must be YYYY-MM or YYYY-MM-DD';
      return null;
    };
    const dupCheck = async (b, excludeId) => {
      const all = await db.products.toArray();
      return all.some((p) => String(p.id) !== String(excludeId || '') && p.is_active !== false && (
        (b?.sku && p.sku && String(p.sku).toLowerCase() === String(b.sku).toLowerCase()) ||
        (b?.barcode && p.barcode && String(p.barcode) === String(b.barcode))
      ));
    };
    if (m === 'POST') {
      const bad = prodBad(body, false);
      if (bad) { const e = new Error(bad); e.status = 400; throw e; }
      if (await dupCheck(body, null)) { const e = new Error('SKU or barcode already exists'); e.status = 400; throw e; }
      const stockNum = Number(body?.stock_qty) || 0;
      const ws = body?.warehouse_stocks || { wh_shop: stockNum, wh_godown: 0, wh_van: 0 };
      const newProd = {
        ...body,
        name: String(body.name).trim(),
        sale_rate: Number(body.sale_rate) || 0,
        purchase_rate: Number(body.purchase_rate) || 0,
        min_stock: Number(body.min_stock) || 0,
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
      const cur = await db.products.get(id);
      if (!cur) { const e = new Error('Product not found'); e.status = 404; throw e; }
      const bad = prodBad(body, true);
      if (bad) { const e = new Error(bad); e.status = 400; throw e; }
      if (await dupCheck(body, id)) { const e = new Error('SKU or barcode already exists'); e.status = 400; throw e; }
      const before = cur;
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
      return await db.products.get(id);
    }
    if (m === 'DELETE') {
      const id = cleanPath.replace('/api/products/', '');
      const cur = await db.products.get(id);
      if (!cur) { const e = new Error('Product not found'); e.status = 404; throw e; }
      await db.products.update(id, { is_active: false });
      scheduleCloudSync();
      return { ok: true, id };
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
      if (!body?.name || !String(body.name).trim()) { const e = new Error('Category name is required'); e.status = 400; throw e; }
      const cat = { id: body?.id || `cat_${Date.now()}`, sort_order: 99, icon: '📦', pack: 'all', ...body, name: String(body.name).trim() };
      await db.categories.put(cat);
      scheduleCloudSync();
      return cat;
    }
    if (m === 'PUT') {
      const rawKey = cleanPath.replace('/api/categories/', '');
      const existing = await resolveCatKey(rawKey);
      if (!existing) { const e = new Error('Category not found'); e.status = 404; throw e; }
      if (body?.name !== undefined && !String(body.name).trim()) { const e = new Error('Category name cannot be empty'); e.status = 400; throw e; }
      if (body?.name && body.name !== existing.name) {
        const dup = await db.categories.get(String(body.name).trim());
        if (dup) { const e = new Error('Category already exists'); e.status = 400; throw e; }
      }
      const nextCat = { ...existing, ...(body || {}) };
      if (body?.name && body.name !== existing.name) {
        await db.categories.delete(existing.name);
        const prods = (await db.products.toArray()).filter((x) => x.category === existing.name);
        for (const p of prods) await db.products.update(p.id, { category: nextCat.name });
      }
      if (nextCat.name) await db.categories.put(nextCat);
      scheduleCloudSync();
      return nextCat;
    }
    if (m === 'DELETE') {
      const rawKey = cleanPath.replace('/api/categories/', '');
      const existing = await resolveCatKey(rawKey);
      if (!existing) { const e = new Error('Category not found'); e.status = 404; throw e; }
      const prods = (await db.products.toArray()).filter((x) => x.category === existing.name);
      for (const p of prods) await db.products.update(p.id, { category: 'Uncategorized' });
      if (prods.length) {
        const unc = await db.categories.get('Uncategorized');
        if (!unc) await db.categories.put({ id: 'cat_uncategorized', name: 'Uncategorized', icon: '📦', pack: 'all', sort_order: 999 });
      }
      await db.categories.delete(existing.name);
      scheduleCloudSync();
      return { ok: true, message: 'Category deleted', products_moved: prods.length };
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
      const amt = round2(body?.amount);
      if (!(amt > 0)) {
        const err = new Error('amount must be > 0');
        err.status = 400;
        throw err;
      }
      // Balance moves by exactly the payment: overpayment becomes a
      // customer advance (negative balance), never a silent clamp at
      // 0 that would leave the ledger credit disagreeing with it.
      const nextBal = round2((Number(cust.balance ?? cust.current_balance ?? 0)) - amt);
      const method = ['cash', 'card', 'transfer'].includes(String(body?.method || '').toLowerCase())
        ? String(body.method).toLowerCase()
        : 'cash';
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
        method,
        ...(body?.proof_url ? { proof_url: body.proof_url, proof_type: body.proof_type || 'other' } : {}),
        created_at: new Date().toISOString(),
      });
      scheduleCloudSync();
      // WhatsApp payment_received auto-send — only when the owner
      // turned the per-event toggle ON (default OFF). Best-effort:
      // the payment result above is already saved either way.
      try {
        const waCfg = (await metaGet('alerts_config', { provider: 'log' })) || {};
        if (waCfg.wa_payment_received_auto) {
          const waPhone = normalizePhonePk(cust.phone);
          const remaining = Math.max(0, nextBal);
          const waMessage = `Assalam-o-Alaikum ${cust.name || ''}, aapki Rs ${amt.toLocaleString('en-PK')} ki payment mil gayi hai. Aapka baqi balance ab Rs ${remaining.toLocaleString('en-PK')} hai. Shukriya.`;
          const resolved = resolveWaTemplateFromCfg(waCfg, 'payment_received');
          const params = resolved.multiParams
            ? buildWaParamsFor('payment_received', {
              name: cust.name || '',
              amount: amt,
              shop: (() => { try { return localStorage.getItem('shopigo_store_name') || ''; } catch { return ''; } })(),
              balance: remaining,
            })
            : undefined;
          const provider = waCfg.provider || 'log';
          let result = { ok: true, templateName: resolved.name || null };
          if (!waPhone) {
            result = { ok: false, error: 'no/invalid recipient phone', templateName: resolved.name || null };
          } else if (provider === 'whatsapp-cloud') {
            if (!waCfg.wa_phone_number_id) result = { ok: false, error: 'Missing alerts.wa_phone_number_id', templateName: resolved.name || null };
            else if (!waCfg.wa_access_token) result = { ok: false, error: 'Missing alerts.wa_access_token', templateName: resolved.name || null };
            else {
              try {
                const res = await fetch(`https://graph.facebook.com/v21.0/${waCfg.wa_phone_number_id}/messages`, {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${waCfg.wa_access_token}`, 'Content-Type': 'application/json' },
                  body: JSON.stringify(buildWaPayload(waPhone, waMessage, { ...waCfg, wa_template_name: resolved.name, params })),
                });
                let payload = null;
                try { payload = await res.json(); } catch { /* non-JSON error body */ }
                result = res.ok
                  ? { ok: true, templateName: resolved.name || null }
                  : { ok: false, error: `WhatsApp API error: ${waErrorDetail(payload, res.status)}`, templateName: resolved.name || null };
              } catch (err) {
                result = { ok: false, error: `network: ${err?.message || err}`, templateName: resolved.name || null };
              }
            }
          }
          const existing = (await metaGet('alerts_log', [])) || [];
          const entry = normalizeAlertLogRow({
            id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            created_at: new Date().toISOString(),
            channel: 'whatsapp',
            to_phone: waPhone || String(cust.phone || ''),
            template_key: 'payment_received',
            body: waMessage,
            status: result.ok ? 'sent' : 'failed',
            attempts: 1,
            error: result.ok ? null : result.error,
            provider,
            wa_template_name: result.templateName || null,
            wa_params: params ? JSON.stringify(params) : null,
            sent_at: result.ok ? new Date().toISOString() : null,
          });
          await metaSet('alerts_log', [entry, ...existing].slice(0, 300));
        }
      } catch { /* alert must never break the payment flow */ }
      return { ok: true, balance: nextBal, advance: nextBal < 0 ? round2(-nextBal) : 0 };
    }

    if (cleanPath.endsWith('/write-off') && m === 'POST') {
      const id = cleanPath.replace('/api/customers/', '').replace('/write-off', '');
      const cust = await db.customers.get(id);
      if (!cust) {
        const err = new Error('Customer not found');
        err.status = 404;
        throw err;
      }
      const amt = round2(body?.amount);
      const bal = round2(cust.balance ?? cust.current_balance ?? 0);
      if (!(amt > 0)) {
        const err = new Error('amount must be > 0');
        err.status = 400;
        throw err;
      }
      // A write-off forgives debt; it can never exceed what is owed.
      if (bal <= 0 || amt > bal) {
        const err = new Error(bal <= 0
          ? 'Nothing to write off: this customer has no outstanding balance'
          : `Write-off Rs ${amt} exceeds the outstanding balance Rs ${bal}`);
        err.status = 400;
        throw err;
      }
      const nextBal = round2(bal - amt);
      await db.customers.update(id, { balance: nextBal, current_balance: nextBal });
      await db.customer_ledger.put({
        id: `cl_${Date.now()}`,
        customer_id: id,
        date: todayKey(),
        ref: 'WRITE-OFF',
        description: body?.note ? `Write-off: ${body.note}` : 'Write-off',
        debit: 0,
        credit: amt,
        note: body?.note ? `Write-off: ${body.note}` : 'Write-off',
        method: 'writeoff',
        created_at: new Date().toISOString(),
      });
      scheduleCloudSync();
      return { ok: true, balance: nextBal };
    }

    if (cleanPath.includes('/ledger/') && cleanPath.endsWith('/proof') && m === 'POST') {
      const parts = cleanPath.replace('/api/customers/', '').split('/');
      const entryId = parts[2];
      const entry = await db.customer_ledger.get(entryId);
      if (!entry || String(entry.customer_id) !== String(parts[0])) {
        const err = new Error('Ledger entry not found');
        err.status = 404;
        throw err;
      }
      await db.customer_ledger.update(entryId, { proof_url: body?.proof_url, proof_type: body?.proof_type || 'other' });
      scheduleCloudSync();
      return { ok: true, entry_id: entryId, proof_url: body?.proof_url, proof_type: body?.proof_type || 'other' };
    }

    if (cleanPath.startsWith('/api/customers/') && m === 'GET') {
      const id = cleanPath.replace('/api/customers/', '');
      const cust = await db.customers.get(id);
      const rawLedger = await db.customer_ledger.where('customer_id').equals(id).toArray();
      // Running balance reconciled against the stored balance (seeded /
      // opening khata may have no ledger rows): the gap is an explicit
      // opening entry so the ledger ends exactly at the balance.
      const sorted = [...rawLedger].sort((a, b) => new Date(a.created_at || a.date) - new Date(b.created_at || b.date));
      const ledgerNet = round2(sorted.reduce((s, r) => s + (Number(r.debit) || 0) - (Number(r.credit) || 0), 0));
      const opening = round2((Number(cust?.balance ?? cust?.current_balance ?? 0)) - ledgerNet);
      let running = opening;
      const ledger = sorted.map((r) => {
        running = round2(running + (Number(r.debit) || 0) - (Number(r.credit) || 0));
        return { ...r, running_balance: running };
      });
      if (opening !== 0) {
        ledger.unshift({
          id: null, customer_id: id, date: localDateKey(cust?.created_at) || todayKey(),
          ref: 'OPENING', debit: opening > 0 ? opening : 0, credit: opening < 0 ? -opening : 0,
          note: 'Opening balance', description: 'Opening balance', running_balance: opening, opening: true,
        });
      }
      const aging = computeCustomerAging(rawLedger, cust?.balance ?? 0, cust?.created_at || null);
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
        aging: computeCustomerAging(byCust.get(c.id) || [], c.balance ?? c.current_balance ?? 0, c.created_at || null),
      }));
    }

    if (cleanPath === '/api/customers' && m === 'POST') {
      if (body?.credit_limit !== undefined && !(Number(body.credit_limit) >= 0)) {
        const err = new Error('credit_limit must be a number >= 0');
        err.status = 400;
        throw err;
      }
      const newCust = {
        balance: 0,
        current_balance: 0,
        credit_limit: 0,
        loyalty_points: 0,
        price_tier: 'retail',
        ...body,
        credit_limit: round2(body?.credit_limit ?? 0),
        id: body?.id || `cust_${Date.now()}`,
        created_at: body?.created_at || new Date().toISOString(),
      };
      await db.customers.put(newCust);
      scheduleCloudSync();
      return newCust;
    }

    if (m === 'PUT') {
      const id = cleanPath.replace('/api/customers/', '');
      if (body?.credit_limit !== undefined && !(Number(body.credit_limit) >= 0)) {
        const err = new Error('credit_limit must be a number >= 0');
        err.status = 400;
        throw err;
      }
      const patch = { ...(body || {}) };
      if (patch.credit_limit !== undefined) patch.credit_limit = round2(patch.credit_limit);
      await db.customers.update(id, patch);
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
      const amt = round2(body?.amount);
      if (!(amt > 0)) {
        const err = new Error('amount must be > 0');
        err.status = 400;
        throw err;
      }
      // Balance moves by exactly the payment: overpaying a supplier
      // leaves an advance with them (negative balance), never a clamp.
      const nextBal = round2(Number(sup.balance ?? sup.payable ?? 0) - amt);
      const mode = ['cash', 'bank', 'transfer'].includes(body?.payment_mode) ? body.payment_mode : 'cash';
      await db.suppliers.update(id, { balance: nextBal, payable: nextBal });
      await db.supplier_payments.put({
        id: `sp_${Date.now()}`,
        supplier_id: id,
        amount: amt,
        date: todayKey(),
        payment_mode: mode,
        note: body?.note || '',
        created_at: new Date().toISOString(),
      });
      scheduleCloudSync();
      return { ok: true, balance: nextBal, advance: nextBal < 0 ? round2(-nextBal) : 0 };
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
      if (!po) {
        const err = new Error('Purchase order not found');
        err.status = 404;
        throw err;
      }
      if (po.status === 'received') {
        const err = new Error('Purchase order is already fully received');
        err.status = 400;
        throw err;
      }
      const recvItems = body?.items || [];
      if (!recvItems.length) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }
      // Aggregate rows per product BEFORE the over-receive guard so
      // split-batch rows cannot slip past it one by one; items not on
      // the PO are rejected instead of adding free stock.
      const poByProduct = new Map((po.items || []).map((it) => [String(it.product_id), it]));
      const totals = new Map();
      for (const r of recvItems) {
        const qty = Number(r.qty);
        if (!r.product_id || !(qty > 0)) {
          const err = new Error('Each item needs product_id and qty > 0');
          err.status = 400;
          throw err;
        }
        if (!poByProduct.has(String(r.product_id))) {
          const err = new Error(`Product #${r.product_id} is not on this purchase order`);
          err.status = 400;
          throw err;
        }
        totals.set(String(r.product_id), (totals.get(String(r.product_id)) || 0) + qty);
      }
      for (const [pid, qty] of totals) {
        const it = poByProduct.get(pid);
        if (Number(it.received_qty || 0) + qty > Number(it.qty || 0)) {
          const err = new Error(`Cannot receive ${qty} of product #${pid}: ordered ${it.qty}, already received ${it.received_qty || 0}`);
          err.status = 400;
          throw err;
        }
      }

      let totalRecvValue = 0;
      const updatedItems = (po.items || []).map((it) => {
        const addQty = totals.get(String(it.product_id)) || 0;
        if (!addQty) return it;
        totalRecvValue = round2(totalRecvValue + round2(addQty * Number(it.rate || 0)));
        const firstRow = recvItems.find((r) => String(r.product_id) === String(it.product_id));
        return {
          ...it,
          received_qty: Number(it.received_qty || 0) + addQty,
          batch_no: firstRow?.batch_no || it.batch_no || '',
          expiry_date: firstRow?.expiry_date || it.expiry_date || '',
        };
      });

      for (const [pid, addQty] of totals) {
        const it = poByProduct.get(pid);
        const prod = await db.products.get(it.product_id);
        if (!prod) continue;
        const row = recvItems.find((r) => String(r.product_id) === pid);
        const mult = Math.max(1, Number(row?.unit_multiplier ?? it.unit_multiplier) || 1);
        const unitsToAdd = addQty * mult;
        const lineValue = round2(addQty * Number(it.rate || 0));
        const oldStock = Number(prod.stock_qty || 0);
        const oldCost = Number(prod.purchase_rate || 0);
        // Weighted-average cost: stock and cost move together so COGS
        // and stock value price the new units at what they cost.
        const newCost = oldStock > 0
          ? round2((oldStock * oldCost + lineValue) / (oldStock + unitsToAdd))
          : round2(lineValue / unitsToAdd);
        const ws = { wh_shop: oldStock, wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
        ws.wh_godown = Number(ws.wh_godown || 0) + unitsToAdd;
        const patch = {
          stock_qty: oldStock + unitsToAdd,
          purchase_rate: newCost,
          warehouse_stocks: ws,
        };
        if (row?.batch_no) patch.batch_no = row.batch_no;
        if (row?.expiry_date) patch.expiry_date = row.expiry_date;
        // Batch ledger: every receive row with batch/expiry accumulates
        // its own batch (split-batch receives keep separate FEFO lots).
        let batchCarrier = prod;
        for (const r of recvItems.filter((x) => String(x.product_id) === pid)) {
          if (r.batch_no || r.expiry_date) {
            const rowUnits = Number(r.qty) * Math.max(1, Number(r.unit_multiplier ?? it.unit_multiplier) || 1);
            batchCarrier = { ...batchCarrier, batches: addBatch(batchCarrier, { batch_no: r.batch_no, expiry_date: r.expiry_date, qty: rowUnits }) };
          }
        }
        if (batchCarrier !== prod) patch.batches = batchCarrier.batches;
        await db.products.update(prod.id, patch);
      }

      const allReceived = updatedItems.length > 0 && updatedItems.every((it) => Number(it.received_qty || 0) >= Number(it.qty || 0));
      const anyReceived = updatedItems.some((it) => Number(it.received_qty || 0) > 0);
      const newStatus = allReceived ? 'received' : anyReceived ? 'partial' : po.status;
      await db.purchase_orders.update(id, { items: updatedItems, status: newStatus });

      if (po.supplier_id && totalRecvValue > 0) {
        const sup = await db.suppliers.get(po.supplier_id);
        if (sup) {
          const nextBal = round2(Number(sup.balance ?? sup.payable ?? 0) + totalRecvValue);
          await db.suppliers.update(sup.id, { balance: nextBal, payable: nextBal, last_purchase_at: new Date().toISOString() });
        }
      }
      scheduleCloudSync();
      const updatedPo = await db.purchase_orders.get(id);
      return { po: updatedPo, items: updatedPo?.items || [], status: newStatus, received_value: totalRecvValue };
    }

    if (cleanPath.endsWith('/return') && m === 'POST') {
      const id = cleanPath.replace('/api/purchase-orders/', '').replace('/return', '');
      const po = await db.purchase_orders.get(id);
      if (!po) {
        const err = new Error('Purchase order not found');
        err.status = 404;
        throw err;
      }
      if (po.status !== 'partial' && po.status !== 'received') {
        const err = new Error('Only a partially or fully received purchase order can be returned');
        err.status = 400;
        throw err;
      }
      const retItems = body?.items || [];
      if (!retItems.length) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }
      const poByProduct = new Map((po.items || []).map((it) => [String(it.product_id), it]));
      const totals = new Map();
      for (const r of retItems) {
        const qty = Number(r.qty);
        if (!r.product_id || !(qty > 0)) {
          const err = new Error('Each item needs product_id and qty > 0');
          err.status = 400;
          throw err;
        }
        if (!poByProduct.has(String(r.product_id))) {
          const err = new Error(`Product #${r.product_id} is not on this purchase order`);
          err.status = 400;
          throw err;
        }
        totals.set(String(r.product_id), (totals.get(String(r.product_id)) || 0) + qty);
      }
      for (const [pid, qty] of totals) {
        const it = poByProduct.get(pid);
        if (qty > Number(it.received_qty || 0)) {
          const err = new Error(`Cannot return ${qty} of product #${pid}: only ${it.received_qty || 0} received`);
          err.status = 400;
          throw err;
        }
        const prod = await db.products.get(it.product_id);
        const mult = Math.max(1, Number(it.unit_multiplier) || 1);
        if (prod && qty * mult > Number(prod.stock_qty || 0)) {
          const err = new Error(`Cannot return ${qty} of product #${pid}: only ${prod.stock_qty || 0} in stock (the rest is already sold)`);
          err.status = 400;
          throw err;
        }
      }

      let returnedValue = 0;
      const updatedItems = (po.items || []).map((it) => {
        const qty = totals.get(String(it.product_id)) || 0;
        if (!qty) return it;
        returnedValue = round2(returnedValue + round2(qty * Number(it.rate || 0)));
        return { ...it, received_qty: Number(it.received_qty || 0) - qty };
      });

      for (const [pid, qty] of totals) {
        const it = poByProduct.get(pid);
        const prod = await db.products.get(it.product_id);
        if (!prod) continue;
        const mult = Math.max(1, Number(it.unit_multiplier) || 1);
        const units = qty * mult;
        const lineValue = round2(qty * Number(it.rate || 0));
        const oldStock = Number(prod.stock_qty || 0);
        const oldCost = Number(prod.purchase_rate || 0);
        const left = oldStock - units;
        const newCost = left > 0 ? round2(Math.max(0, (oldStock * oldCost - lineValue) / left)) : oldCost;
        const ws = { wh_shop: oldStock, wh_godown: 0, wh_van: 0, ...(prod.warehouse_stocks || {}) };
        ws.wh_godown = Math.max(0, Number(ws.wh_godown || 0) - units);
        await db.products.update(prod.id, {
          stock_qty: Math.max(0, oldStock - units),
          purchase_rate: newCost,
          warehouse_stocks: ws,
        });
      }

      const allReceived = updatedItems.length > 0 && updatedItems.every((it) => Number(it.received_qty || 0) >= Number(it.qty || 0));
      const anyReceived = updatedItems.some((it) => Number(it.received_qty || 0) > 0);
      const newStatus = allReceived ? 'received' : anyReceived ? 'partial' : 'sent';
      const returns = [...(po.returns || []), {
        id: `rtn_${Date.now()}`,
        return_no: `RTN-${todayKey().replace(/-/g, '')}-${String((po.returns || []).length + 1).padStart(4, '0')}`,
        items: [...totals].map(([pid, qty]) => ({ product_id: poByProduct.get(pid).product_id, qty })),
        returned_value: returnedValue,
        created_at: new Date().toISOString(),
      }];
      await db.purchase_orders.update(id, { items: updatedItems, status: newStatus, returns });

      if (po.supplier_id && returnedValue > 0) {
        const sup = await db.suppliers.get(po.supplier_id);
        if (sup) {
          const nextBal = round2(Number(sup.balance ?? sup.payable ?? 0) - returnedValue);
          await db.suppliers.update(sup.id, { balance: nextBal, payable: nextBal });
        }
      }
      scheduleCloudSync();
      const updatedPo = await db.purchase_orders.get(id);
      return { po: updatedPo, items: updatedPo?.items || [], status: newStatus, returned_value: returnedValue };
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
      const po = await db.purchase_orders.get(id);
      // Deleting a received PO would orphan its stock and payable.
      const receivedTotal = (po?.items || []).reduce((s, it) => s + Number(it.received_qty || 0), 0);
      if (po && ((po.status !== 'draft' && po.status !== 'sent') || receivedTotal > 0)) {
        const err = new Error('Only an unreceived draft/sent purchase order can be deleted — return received goods instead');
        err.status = 400;
        throw err;
      }
      await db.purchase_orders.delete(id);
      scheduleCloudSync();
      return { ok: true };
    }
    if (cleanPath.startsWith('/api/purchase-orders/') && m === 'PUT') {
      const id = cleanPath.replace('/api/purchase-orders/', '');
      const po = await db.purchase_orders.get(id);
      if (!po) {
        const err = new Error('Purchase order not found');
        err.status = 404;
        throw err;
      }
      // Manual status moves are draft<->sent only; partial/received are
      // derived from received quantities by GRN receive / return.
      if (body?.status !== undefined) {
        const from = po.status || 'draft';
        const to = body.status;
        const allowed = from === to || (from === 'draft' && to === 'sent') || (from === 'sent' && to === 'draft');
        if (!allowed) {
          const err = new Error(`Cannot move a ${from} purchase order to ${to} manually — partial/received are set by receiving or returning goods`);
          err.status = 400;
          throw err;
        }
      }
      const { items: _items, subtotal: _subtotal, total: _total, ...patch } = body || {};
      await db.purchase_orders.update(id, patch);
      scheduleCloudSync();
      return await db.purchase_orders.get(id);
    }
    if (cleanPath === '/api/purchase-orders' && m === 'POST') {
      const sup = body?.supplier_id ? await db.suppliers.get(body.supplier_id) : null;
      if (!body?.supplier_id || !sup) {
        const err = new Error('Supplier not found or inactive');
        err.status = 400;
        throw err;
      }
      if (!Array.isArray(body?.items) || body.items.length === 0) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }
      const seenProducts = new Set();
      for (const it of body.items) {
        if (!it.product_id || !(Number(it.qty) > 0) || !(Number(it.rate) >= 0)) {
          const err = new Error('Each item needs product_id, qty > 0 and rate >= 0');
          err.status = 400;
          throw err;
        }
        if (seenProducts.has(String(it.product_id))) {
          const err = new Error(`Duplicate line for product #${it.product_id} — combine the quantities into one line`);
          err.status = 400;
          throw err;
        }
        seenProducts.add(String(it.product_id));
      }
      const items = await Promise.all(
        (body?.items || []).map(async (it) => {
          const prod = await db.products.get(it.product_id);
          return {
            product_id: it.product_id,
            product_name: prod?.name || it.name || 'Item',
            qty: Number(it.qty) || 0,
            ordered_qty: Number(it.qty) || 0,
            received_qty: 0,
            rate: round2(it.rate),
          };
        })
      );
      const total = round2(items.reduce((s, x) => s + round2(x.qty * x.rate), 0));
      const po = {
        id: `po_${Date.now()}`,
        po_no: `PO-${todayKey().replace(/-/g, '')}-${String(Math.floor(Math.random() * 900 + 100))}`,
        supplier_id: body?.supplier_id,
        supplier_name: sup?.name || 'Supplier',
        expected_date: body?.expected_date || todayKey(),
        // partial/received are earned by receiving, never declared.
        status: body?.status === 'sent' ? 'sent' : 'draft',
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
      const amt = round2(body?.amount);
      if (!(amt > 0)) {
        const err = new Error('amount must be > 0');
        err.status = 400;
        throw err;
      }
      if (body?.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) {
        const err = new Error('date must be YYYY-MM-DD');
        err.status = 400;
        throw err;
      }
      const allExps = await db.expenses.toArray();
      const dateTag = (body?.date || todayKey()).replace(/-/g, '');
      const seq = String(allExps.length + 1).padStart(3, '0');
      const exp = {
        id: `exp_${Date.now()}`,
        voucher_no: `VCH-${dateTag}-${seq}`,
        title: body?.note || body?.title || body?.category || 'Expense',
        category: body?.category || 'Other',
        amount: amt,
        payment_mode: ['cash', 'bank', 'transfer'].includes(body?.payment_mode) ? body.payment_mode : 'cash',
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
    // total is the Rs sum (backend parity) — it previously returned
    // the row COUNT, which the Expenses screen showed as rupees.
    return { data: list, rows: list, total: round2(list.reduce((s, e) => s + (Number(e.amount) || 0), 0)) };
  }

  // 14. Day Close / Z-Report
  if (cleanPath === '/api/day-close') {
    const date = params.get('date') || todayKey();
    // Expected drawer cash (backend parity):
    //   + cash tendered on sales (cash legs only)
    //   + khata cash receipts + chakki peesai cash charges
    //   − cash expenses − cash supplier payments − cash refunds
    // All day matching uses the LOCAL business date key, never the UTC
    // slice of the ISO stamp (00:00–05:00 PKT sales belong to today).
    const computeBreakdown = async () => {
      const sales = (await db.sales_cache.toArray()).filter(
        (s) => !s.voided && localDateKey(s.created_at) === date
      );
      const cashLegOf = (s) => {
        if (Array.isArray(s.split) && s.split.length) {
          return s.split
            .filter((r) => String(r.method || '').toLowerCase() === 'cash')
            .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
        }
        const pm = String(s.payment_method || 'cash').toLowerCase();
        if (pm === 'cash' || pm === 'split') return Number(s.paid_amount ?? s.total ?? 0) || 0;
        return 0;
      };
      const cashSales = round2(sales.reduce((sum, s) => sum + cashLegOf(s), 0));
      const totalSales = round2(sales.reduce(
        (sum, s) => sum + Math.max(0, Number(s.total || 0) - Number(s.returned_total || 0)), 0
      ));

      const ledger = await db.customer_ledger.toArray().catch(() => []);
      const khataCash = round2(ledger
        .filter((r) => {
          if (!(Number(r.credit) > 0)) return false;
          if (localDateKey(r.date || r.created_at) !== date) return false;
          const method = String(r.method || 'cash').toLowerCase();
          if (method !== 'cash') return false;
          const note = String(r.note || r.description || '');
          if (note.startsWith('POS Payment') || note.startsWith('Write-off') || note.startsWith('Sale voided')) return false;
          if (String(r.ref || '').startsWith('VOID-')) return false;
          return true;
        })
        .reduce((sum, r) => sum + (Number(r.credit) || 0), 0));

      const runs = await db.chakki_runs.toArray().catch(() => []);
      const peesaiCash = round2(runs
        .filter((r) => r.type === 'peesai'
          && localDateKey(r.created_at) === date
          && String(r.payment_type || 'Cash') === 'Cash')
        .reduce((sum, r) => sum + (Number(r.total_charges ?? r.amount_paid ?? r.charges) || 0), 0));

      const exps = (await db.expenses.toArray()).filter(
        (e) => localDateKey(e.date || e.created_at) === date
      );
      const cashExpenses = round2(exps
        .filter((e) => String(e.payment_mode || 'cash').toLowerCase() === 'cash')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0));

      const supPays = await db.supplier_payments.toArray().catch(() => []);
      const supplierCashPayments = round2(supPays
        .filter((p) => localDateKey(p.date || p.created_at) === date
          && String(p.payment_mode || 'cash').toLowerCase() === 'cash')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0));

      const dayReturns = (await db.sales_returns.toArray().catch(() => [])).filter(
        (r) => localDateKey(r.created_at) === date
      );
      // Only the cash portion of a refund leaves the drawer; the khata
      // portion settles customer due and never touches counted cash.
      const cashRefunds = round2(dayReturns
        .reduce((sum, r) => sum + Number(r.cash_part ?? ((r.refund_method || 'cash') === 'cash' ? r.refund_total : 0) ?? 0), 0));

      const expected = round2(cashSales + khataCash + peesaiCash - cashExpenses - supplierCashPayments - cashRefunds);
      return {
        total_sales: totalSales,
        cash_sales: cashSales,
        khata_cash: khataCash,
        peesai_cash: peesaiCash,
        cash_expenses: cashExpenses,
        expenses_total: cashExpenses,
        supplier_cash_payments: supplierCashPayments,
        cash_refunds: cashRefunds,
        expected_cash: expected,
        orders_count: sales.length,
      };
    };

    if (m === 'GET') {
      const existing = await db.day_closes.get(date);
      if (existing) return { ...existing, closed: true };
      // Preview (backend parity): the screen shows the same expected
      // cash the close will record, instead of recomputing its own.
      return { date, ...(await computeBreakdown()), closed: false };
    }
    if (m === 'POST') {
      const existing = await db.day_closes.get(date);
      if (existing) {
        const err = new Error('Day already closed');
        err.status = 400;
        throw err;
      }
      const breakdown = await computeBreakdown();
      const counted = round2(body?.counted_cash);
      if (!(counted >= 0)) {
        const err = new Error('counted_cash must be >= 0');
        err.status = 400;
        throw err;
      }
      const zrep = {
        date,
        ...breakdown,
        counted_cash: counted,
        difference: round2(counted - breakdown.expected_cash),
        closed: true,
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
        enabled: isLoyaltyEnabledSetting(settings.loyalty_enabled),
        rate: Number(settings.loyalty_rate || 100) || 100,
        point_value: pv,
        min_redeem: Number(settings.loyalty_min_redeem || 0) || 0,
        expiry_days: Number(settings.loyalty_expiry_days || 0) || 0,
      },
    };
  }
  if (/^\/api\/loyalty\/[^/]+\/adjust$/.test(cleanPath) && m === 'POST') {
    const cid = cleanPath.split('/')[3];
    // Programme OFF freezes point mutations (backend parity).
    const adjSettings = await getSettingsMap();
    if (!isLoyaltyEnabledSetting(adjSettings.loyalty_enabled)) {
      const err = new Error('Loyalty programme is off — enable it in Settings to adjust points');
      err.status = 400;
      throw err;
    }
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
        enabled: isLoyaltyEnabledSetting(settings.loyalty_enabled),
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
      const cashLegOf = (s) => {
        if (Array.isArray(s.split) && s.split.length) {
          return s.split
            .filter((r) => String(r.method || '').toLowerCase() === 'cash')
            .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
        }
        const pm = String(s.payment_method || 'cash').toLowerCase();
        if (pm === 'cash' || pm === 'split') return Number(s.paid_amount ?? s.total ?? 0) || 0;
        return 0;
      };
      for (const s of validSales) {
        const d = localDateKey(s.created_at);
        const cur = byDay.get(d) || { date: d, revenue: 0, cash_sales: 0, peesai_income: 0, orders: 0 };
        const tot = Math.max(0, Number(s.net_total ?? s.total ?? 0) - Number(s.returned_total || 0));
        cur.revenue += tot;
        cur.cash_sales += Math.max(0, cashLegOf(s) - Number(s.returned_cash_total ?? 0));
        cur.orders += 1;
        byDay.set(d, cur);
      }
      // Chakki peesai service income (Cash + Khata) per day, backend parity.
      const runs = await db.chakki_runs.toArray().catch(() => []);
      for (const r of runs) {
        if (r.type !== 'peesai') continue;
        if (!['Cash', 'Khata'].includes(String(r.payment_type || 'Cash'))) continue;
        const d = localDateKey(r.created_at);
        if (d < from || d > to) continue;
        const cur = byDay.get(d) || { date: d, revenue: 0, cash_sales: 0, peesai_income: 0, orders: 0 };
        cur.peesai_income = round2(cur.peesai_income + (Number(r.total_charges ?? r.amount_paid ?? r.charges) || 0));
        byDay.set(d, cur);
      }
      return Array.from(byDay.values())
        .map((d) => ({ ...d, revenue: round2(d.revenue), cash_sales: round2(d.cash_sales) }))
        .sort((a, b) => a.date.localeCompare(b.date));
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
      // Backend parity: product revenue is the line total net of its
      // LINE discount (sale_items.total) — order-level discount/promo/
      // tax are not allocated per product in either mode.
      const byProd = new Map();
      for (const s of validSales) {
        for (const it of s.items || []) {
          if (!inReportPack(it.product_id)) continue;
          const qty = Number(it.qty || 0);
          const netQty = Math.max(0, qty - Number(it.returned_qty || 0));
          if (netQty <= 0 || qty <= 0) continue;
          const name = it.product_name || it.name || 'Item';
          const cur = byProd.get(name) || { product: name, qty: 0, base_qty: 0, revenue: 0 };
          const lineNet = Math.max(0, qty * Number(it.rate || 0) - Number(it.line_discount || 0));
          cur.qty += netQty;
          cur.base_qty += netQty * Number(it.unit_multiplier || 1);
          cur.revenue = round2(cur.revenue + round2(lineNet * (netQty / qty)));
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
          name: p.name,
          stock_qty: Number(p.stock_qty || 0),
          min_stock: Number(p.min_stock || 0),
          purchase_rate: Number(p.purchase_rate || 0),
          sale_rate: Number(p.sale_rate || 0),
          // Stock value at weighted-average cost (backend parity).
          stock_value: round2(Number(p.stock_qty || 0) * Number(p.purchase_rate || 0)),
          low_stock: Number(p.stock_qty || 0) < Number(p.min_stock || 0) ? 1 : 0,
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
    // Khata cash received today (later ledger payments, cash method).
    // Mirrors the backend day-close filter: POS-checkout credit rows
    // already count via the sale's cash leg, write-offs and void
    // reversals put no cash in the drawer. Legacy rows without a
    // method count as cash.
    const khataCashToday = Math.round((ledgerRows || [])
      .filter((e) => {
        if (localDateKey(e.date || e.created_at) !== today) return false;
        if (!(Number(e.credit) > 0)) return false;
        if (String(e.method || 'cash').toLowerCase() !== 'cash') return false;
        const note = String(e.note || '');
        if (note.startsWith('POS Payment') || note.startsWith('Write-off') || note.startsWith('Sale voided')) return false;
        if (String(e.ref || '').startsWith('VOID-')) return false;
        return true;
      })
      .reduce((sum, e) => sum + Number(e.credit || 0), 0) * 100) / 100;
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
      // Drawer cash = net cash sales + khata cash received today
      // (paymentSplit stays the sales tender mix for the chart).
      cashInHand: Math.round((cashTotal + khataCashToday) * 100) / 100,
      khataCashToday,
      bankInHand: Math.round(cardTotal * 100) / 100,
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
    const baggedKgFromRuns = baggingRuns.reduce((s, r) => s + Number(r.flour_consumed_kg ?? (Number(r.bag_count ?? r.bags_produced ?? 0) * Number(r.bag_size_kg || 20))), 0);
    const baggedKg = (bags20 * 20) + (bags10 * 10);
    // Real ledger only — no invented baselines. Loose flour/chokar are
    // tracked on their products (CHK-FLOUR / CHK-CHOKAR) by the POST
    // handlers below; legacy runs without those products fall back to
    // run-derived totals starting from zero.
    const flourProd = products.find((p) => p.sku === 'CHK-FLOUR');
    const chokarProd = products.find((p) => p.sku === 'CHK-CHOKAR');
    const looseFlourKg = flourProd
      ? Math.max(0, Number(flourProd.stock_qty || 0))
      : Math.max(0, milledFlour - baggedKgFromRuns);
    const chokarTotal = chokarProd
      ? Math.max(0, Number(chokarProd.stock_qty || 0))
      : millingRuns.reduce((s, r) => s + Number(r.chokar_output_kg ?? r.chokar_kg ?? 0), 0);
    const totalLossKg = extraLossKg;
    const totalMilledWheatKg = extraMilledWheat;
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
    const fail = (msg) => { const e = new Error(msg); e.status = 400; throw e; };
    const prods0 = await db.products.toArray();
    const findSku = (sku) => prods0.find((p) => p.sku === sku);
    const ensureKgProduct = async (sku, name, category, purchase, sale) => {
      let p = findSku(sku);
      if (!p) {
        p = { id: `prd_${sku.toLowerCase()}`, sku, name, category, unit: 'kg', purchase_rate: purchase, sale_rate: sale, stock_qty: 0, pack: 'chakki', is_active: true };
        await db.products.put(p);
        prods0.push(p);
      }
      return p;
    };
    const entry = { id: `chk_${Date.now()}`, type: opType, ...(body || {}), created_at: new Date().toISOString() };
    if (opType === 'milling') {
      const input = Number(body?.wheat_input_kg);
      const flour = Number(body?.flour_output_kg);
      const chokar = Number(body?.chokar_output_kg ?? 0);
      if (!Number.isFinite(input) || !Number.isFinite(flour) || !Number.isFinite(chokar) || input <= 0 || flour <= 0 || chokar < 0) fail('Valid wheat input and flour output quantities are required');
      if (flour + chokar > input) fail('Flour + chokar output cannot exceed wheat input (mass balance)');
      const wheat = findSku('CHK-001');
      const wheatKgAvail = Number(wheat?.stock_qty || 0) * 50;
      if (wheatKgAvail < input) fail('Insufficient raw wheat stock for this milling run');
      const flourProd = await ensureKgProduct('CHK-FLOUR', 'Loose Flour (کھلا آٹا)', 'Flour', 95, 120);
      const chokarProd = await ensureKgProduct('CHK-CHOKAR', 'Chokar (چوکر)', 'Byproduct', 40, 50);
      if (wheat) await db.products.update(wheat.id, { stock_qty: Math.round((Number(wheat.stock_qty || 0) - input / 50) * 100) / 100 });
      await db.products.update(flourProd.id, { stock_qty: Math.round((Number(flourProd.stock_qty || 0) + flour) * 100) / 100 });
      if (chokar > 0) await db.products.update(chokarProd.id, { stock_qty: Math.round((Number(chokarProd.stock_qty || 0) + chokar) * 100) / 100 });
      entry.loss_kg = Math.max(0, input - flour - chokar);
      entry.recovery_pct = Math.round(((flour + chokar) / input) * 10000) / 100;
    } else if (opType === 'peesai') {
      const wheatKg = Number(body?.wheat_received_kg ?? body?.wheat_kg ?? body?.wheat_weight_kg);
      const rate = Number(body?.peesai_rate_per_kg ?? body?.rate ?? 0);
      if (!Number.isFinite(wheatKg) || wheatKg <= 0) fail('Valid wheat received quantity is required');
      const payType = body?.payment_type || 'Cash';
      if (!['Cash', 'Wheat_Katai'].includes(payType)) fail("payment_type must be 'Cash' or 'Wheat_Katai'");
      let katai = 0;
      if (payType === 'Wheat_Katai') {
        katai = body?.wheat_katai_kg === undefined || body?.wheat_katai_kg === null || body?.wheat_katai_kg === '' ? wheatKg * 0.05 : Number(body.wheat_katai_kg);
        if (!Number.isFinite(katai) || katai < 0 || katai > wheatKg) fail('wheat_katai_kg cannot exceed wheat received');
      }
      entry.wheat_received_kg = wheatKg;
      entry.wheat_katai_kg = katai;
      entry.flour_delivered_kg = Math.max(0, wheatKg - katai);
      entry.total_charges = Math.round(wheatKg * (Number.isFinite(rate) ? rate : 0) * 100) / 100;
      entry.charges = entry.total_charges;
      entry.amount_paid = payType === 'Cash' ? entry.total_charges : 0;
      if (katai > 0) {
        const wheat = findSku('CHK-001');
        if (wheat) await db.products.update(wheat.id, { stock_qty: Math.round((Number(wheat.stock_qty || 0) + katai / 50) * 100) / 100 });
      }
    } else if (opType === 'bagging') {
      const sz = Number(body?.bag_size_kg || 20);
      const count = Number(body?.bag_count ?? body?.bags_produced);
      if (!Number.isFinite(sz) || sz <= 0 || !Number.isInteger(count) || count <= 0) fail('Valid bag size and whole bags produced count are required');
      const flourProd = await ensureKgProduct('CHK-FLOUR', 'Loose Flour (کھلا آٹا)', 'Flour', 95, 120);
      const needed = sz * count;
      if (Number(flourProd.stock_qty || 0) < needed) fail('Insufficient loose flour stock for this bagging run');
      const sku = sz === 10 ? 'CHK-003' : 'CHK-002';
      const targetBag = findSku(sku) || await ensureKgProduct(sku, `Atta Bag (${sz} kg)`, 'Flour Bags', sz * 95, sz * 115);
      await db.products.update(flourProd.id, { stock_qty: Math.round((Number(flourProd.stock_qty || 0) - needed) * 100) / 100 });
      const eqUnits = sku === 'CHK-002' && sz !== 20 ? (count * sz) / 20 : count;
      await db.products.update(targetBag.id, { stock_qty: Math.round((Number(targetBag.stock_qty || 0) + eqUnits) * 100) / 100 });
      entry.flour_consumed_kg = needed;
      entry.bags_produced = count;
    }
    await db.chakki_runs.put(entry);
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
      // Server-style recompute (parity with backend): units from
      // cartons*pack_size+pieces (or explicit total_units/qty), line =
      // units*unit_tp*(1-discount%), totals capped, never client-trusted.
      const normItems = items.map((it) => {
        const packSize = Math.max(1, Number(it.pack_size) || 1);
        const cartons = Math.max(0, Number(it.qty_cartons) || 0);
        const pieces = Math.max(0, Number(it.qty_pieces) || 0);
        const units = it.total_units !== undefined && it.total_units !== null
          ? Math.max(0, Number(it.total_units) || 0)
          : (cartons * packSize + pieces) || Math.max(0, Number(it.qty) || 0);
        const unitTp = Math.max(0, Number(it.unit_tp ?? it.rate ?? 0) || 0);
        const discPct = Math.min(100, Math.max(0, Number(it.discount_percent) || 0));
        const line_total = Math.round(units * unitTp * (1 - discPct / 100) * 100) / 100;
        return { ...it, pack_size: packSize, qty_cartons: cartons, qty_pieces: pieces, total_units: units, unit_tp: unitTp, discount_percent: discPct, scheme_free_units: Math.max(0, Number(it.scheme_free_units) || 0), line_total };
      });
      const subtotal = Math.round(normItems.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
      const discount = Math.min(subtotal, Math.max(0, Number(body?.discount) || 0));
      const schemeDiscount = Math.min(subtotal - discount, Math.max(0, Number(body?.scheme_discount) || 0));
      const tax = Math.max(0, Number(body?.tax) || 0);
      const total = Math.round(Math.max(0, subtotal - discount - schemeDiscount + tax) * 100) / 100;
      const ord = {
        id: `ord_${Date.now()}`,
        order_no: `ORD-${Date.now().toString().slice(-4)}`,
        status: 'booked',
        customer_name: cust?.name || body?.customer_name || 'Shop',
        shop_name: cust?.shop_name || cust?.name || body?.shop_name || 'Shop',
        route_area: body?.route_area || cust?.route_area || 'Main City Route',
        created_at: new Date().toISOString(),
        ...(body || {}),
        items: normItems,
        subtotal,
        discount,
        scheme_discount: schemeDiscount,
        tax,
        total,
      };
      await db.distribution_orders.put(ord);
      scheduleCloudSync();
      return ord;
    }
    if (cleanPath.endsWith('/status') && m === 'PUT') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/status', '');
      const ord = await db.distribution_orders.get(id);
      if (!ord) { const e = new Error('Order not found'); e.status = 404; throw e; }
      const next = body?.status || 'packed';
      if (next === 'delivered') { const e = new Error('Use the deliver endpoint to mark an order delivered (stock + khata settlement)'); e.status = 400; throw e; }
      const transitions = { booked: ['approved', 'packed', 'cancelled'], approved: ['packed', 'cancelled'], packed: ['dispatched', 'cancelled'], dispatched: [], delivered: [], cancelled: [], visit_recorded: [] };
      if (ord.status !== next && !(transitions[ord.status] || []).includes(next)) {
        const e = new Error(`Cannot move order from '${ord.status}' to '${next}'`); e.status = 409; throw e;
      }
      await db.distribution_orders.update(id, { status: next });
      scheduleCloudSync();
      return await db.distribution_orders.get(id);
    }
    if (cleanPath.endsWith('/dispatch') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/dispatch', '');
      const ord = await db.distribution_orders.get(id);
      if (!ord) { const e = new Error('Order not found'); e.status = 404; throw e; }
      if (!['booked', 'approved', 'packed'].includes(ord.status)) {
        const e = new Error(`Order in status '${ord.status}' cannot be dispatched`); e.status = 409; throw e;
      }
      await db.distribution_orders.update(id, { status: 'dispatched', dispatch_info: body || {}, dispatched_at: new Date().toISOString() });
      scheduleCloudSync();
      return await db.distribution_orders.get(id);
    }
    if (cleanPath.endsWith('/deliver') && m === 'POST') {
      const id = cleanPath.replace('/api/distribution/orders/', '').replace('/deliver', '');
      const ord = await db.distribution_orders.get(id);
      if (!ord) { const e = new Error('Order not found'); e.status = 404; throw e; }
      if (ord.status === 'delivered') { const e = new Error('Order is already marked delivered'); e.status = 400; throw e; }
      if (!['booked', 'approved', 'packed', 'dispatched'].includes(ord.status)) {
        const e = new Error(`Order in status '${ord.status}' cannot be delivered`); e.status = 409; throw e;
      }
      const total = calcDistOrderTotal(ord);
      const paidRaw = body?.paid_amount !== undefined ? body.paid_amount : body?.cash_collected;
      if (paidRaw !== undefined && (!Number.isFinite(Number(paidRaw)) || Number(paidRaw) < 0)) {
        const e = new Error('paid_amount must be a non-negative number'); e.status = 400; throw e;
      }
      const paid = paidRaw !== undefined ? Number(paidRaw) || 0 : total;
      // Stock availability + deduction (paid + scheme free units)
      const items = Array.isArray(ord.items) ? ord.items : [];
      for (const it of items) {
        if (!it.product_id) continue;
        const need = (Number(it.total_units ?? it.qty) || 0) + (Number(it.scheme_free_units) || 0);
        const prod = await db.products.get(it.product_id);
        if (prod && Number(prod.stock_qty || 0) < need) {
          const e = new Error(`Insufficient stock for ${prod.name}: need ${need}, have ${Number(prod.stock_qty || 0)}`); e.status = 400; throw e;
        }
      }
      for (const it of items) {
        if (!it.product_id) continue;
        const need = (Number(it.total_units ?? it.qty) || 0) + (Number(it.scheme_free_units) || 0);
        const prod = await db.products.get(it.product_id);
        if (prod && need > 0) await db.products.update(prod.id, { stock_qty: Math.round((Number(prod.stock_qty || 0) - need) * 100) / 100 });
      }
      await db.distribution_orders.update(id, { status: 'delivered', delivered_at: new Date().toISOString(), paid_amount: paid, total });
      if (ord.customer_id) {
        const cust = await db.customers.get(ord.customer_id);
        if (cust) {
          const remaining = Math.round((total - paid) * 100) / 100;
          const nextBal = Math.round((Number(cust.balance || 0) + remaining) * 100) / 100;
          await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal });
          await db.customer_ledger.put({
            id: `cl_${Date.now()}`,
            customer_id: cust.id,
            date: todayKey(),
            ref: ord.order_no,
            description: `Van Delivery (${ord.order_no})`,
            debit: total,
            credit: paid,
            created_at: new Date().toISOString(),
          });
        }
      }
      if (body?.trip_id) {
        const trip = await db.distribution_trips.get(body.trip_id);
        if (trip) {
          await db.distribution_trips.update(trip.id, {
            delivered_orders: Number(trip.delivered_orders || 0) + 1,
            total_cash_collected: Math.round((Number(trip.total_cash_collected || 0) + paid) * 100) / 100,
          });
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
      // Idempotent submit: a retried return with the same return_uuid
      // returns the original credit note instead of refunding twice.
      const returnUuid = body?.return_uuid ? String(body.return_uuid) : '';
      if (returnUuid) {
        const dup = (await db.sales_returns.toArray()).find((r) => r.return_uuid === returnUuid);
        if (dup) return { ...dup, duplicate: true };
      }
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
      // A cash refund after today's close would break the counted drawer.
      if (await db.day_closes.get(todayKey()).catch(() => null)) {
        const err = new Error('Day already closed — returns can be processed tomorrow');
        err.status = 400;
        throw err;
      }
      const reqItems = Array.isArray(body?.items) ? body.items : [];
      const priorReturns = (await db.sales_returns.toArray()).filter((r) => String(r.sale_id) === String(sale.id));
      const priorKhataPart = round2(priorReturns.reduce((s, r) => s + Number(r.khata_part || 0), 0));
      const priorRefunded = round2(priorReturns.reduce((s, r) => s + Number(r.refund_total || 0), 0));
      // Refund = NET paid value of the returned units (line discount,
      // bill discount, promo, loyalty and tax reverse proportionally);
      // cash refunds settle outstanding khata before cash is handed back.
      const calc = computeRefund({
        sale,
        requests: reqItems,
        priorKhataPart,
        hasCustomer: !!sale.customer_id,
        refundMethod: body?.refund_method === 'khata_credit' ? 'khata_credit' : 'cash',
      });
      if (!calc.lines.length || calc.refundTotal <= 0) {
        const err = new Error('Enter at least one valid return quantity');
        err.status = 400;
        throw err;
      }
      const refundTotal = calc.refundTotal;
      const validLines = calc.lines;
      // Folio (table/room) sales were never paid or khata-debited: the
      // refund reduces the folio/table bill, moving neither cash nor
      // khata.
      let folioPart = 0;
      if (['table', 'room'].includes(String(sale.payment_method || '').toLowerCase())) {
        folioPart = refundTotal;
        calc.khataPart = 0;
        calc.cashPart = 0;
        calc.effectiveMethod = 'folio';
      }

      const updatedSaleItems = (sale.items || []).map((orig, idx) => {
        const line = validLines.find((l) => l.index === idx);
        if (!line) return orig;
        return { ...orig, returned_qty: Number(orig.returned_qty || 0) + line.qty };
      });

      const dayTag = todayKey().replace(/-/g, '').slice(2);
      const todayReturns = (await db.sales_returns.toArray()).filter((r) => String(r.return_no || '').startsWith(`RTN-${dayTag}-`));
      const maxSeq = todayReturns.reduce((mx, r) => Math.max(mx, parseInt(String(r.return_no).slice(11), 10) || 0), 0);
      const returnNo = `RTN-${dayTag}-${String(maxSeq + 1).padStart(4, '0')}`;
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

      const refundMethod = calc.effectiveMethod;
      let loyaltyDeducted = 0;
      let loyaltyRestored = 0;
      if (sale.customer_id) {
        const cust = await db.customers.get(sale.customer_id);
        if (cust) {
          const settings = await getSettingsMap();
          const loyaltyRate = Number(settings.loyalty_rate || 100) || 100;
          const adj = loyaltyReturnAdjustment({
            total: Number(sale.total) || 0,
            refundTotal,
            cumRefundBefore: priorRefunded,
            accruedPoints: Number(sale.loyalty_points_earned) > 0
              ? Math.floor(Number(sale.loyalty_points_earned))
              : Math.floor((Number(sale.total) || 0) / loyaltyRate),
            redeemedPoints: Math.max(0, Number(sale.loyalty_points_redeemed) || 0),
          });
          loyaltyDeducted = adj.deduct;
          loyaltyRestored = adj.restore;
          const patch = {};
          if (calc.khataPart > 0) {
            // Balance may go negative = advance credit the shop owes.
            const nextBal = round2(Number(cust.balance || 0) - calc.khataPart);
            patch.balance = nextBal;
            patch.current_balance = nextBal;
          }
          if (loyaltyDeducted > 0 || loyaltyRestored > 0) {
            patch.loyalty_points = Math.max(0, Number(cust.loyalty_points || 0) - loyaltyDeducted) + loyaltyRestored;
          }
          if (Object.keys(patch).length) await db.customers.update(cust.id, patch);
          if (loyaltyDeducted > 0 || loyaltyRestored > 0) {
            await db.loyalty_transactions.put({
              id: `lt_${Date.now()}_adj`, customer_id: cust.id, type: 'adjust',
              points: loyaltyRestored - loyaltyDeducted,
              balance_after: patch.loyalty_points ?? Math.max(0, Number(cust.loyalty_points || 0)),
              sale_id: sale.id, invoice_no: sale.invoice_no, note: 'Return adjustment',
              created_at: new Date().toISOString(),
            });
          }
          if (calc.khataPart > 0) {
            await db.customer_ledger.put({
              id: `cl_${Date.now()}`,
              customer_id: cust.id,
              date: todayKey(),
              ref: returnNo,
              description: `Sales Return (${sale.invoice_no})`,
              debit: 0,
              credit: calc.khataPart,
              method: 'khata_credit',
              note: body?.reason || '',
              created_at: new Date().toISOString(),
            });
          }
        }
      }

      await db.sales_cache.update(sale.id, {
        items: updatedSaleItems,
        return_status: calc.allReturned ? 'returned' : 'partial_return',
        returned_total: round2(Number(sale.returned_total || 0) + refundTotal),
        returned_cash_total: round2(Number(sale.returned_cash_total || 0) + calc.cashPart),
        returned_khata_total: round2(Number(sale.returned_khata_total || 0) + calc.khataPart),
      });

      const returnDoc = {
        id: `rtn_${Date.now()}`,
        return_no: returnNo,
        return_uuid: returnUuid || undefined,
        sale_id: sale.id,
        invoice_no: sale.invoice_no,
        customer_id: sale.customer_id || null,
        customer_name: sale.customer_name || 'Walk-in',
        items: validLines.map(({ index, ...rest }) => rest),
        refund_total: refundTotal,
        khata_part: calc.khataPart,
        cash_part: calc.cashPart,
        folio_part: folioPart,
        loyalty_deducted: loyaltyDeducted,
        loyalty_restored: loyaltyRestored,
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
      // A sale with returns is corrected through returns, not voiding:
      // voiding would restore already-returned stock a second time and
      // reverse khata amounts the returns already settled.
      if (Number(sale.returned_total || 0) > 0) {
        const err = new Error('This sale has returns and can no longer be voided. Process a return for the remaining items instead.');
        err.status = 400;
        throw err;
      }
      // A closed day is final: voids after close would retroactively
      // change the counted cash (mirrors the backend guard).
      const closes = await db.day_closes.toArray().catch(() => []);
      const lastClose = closes.map((c) => String(c.date || '')).sort().pop() || '';
      const saleDate = localDateKey(sale.created_at);
      if (lastClose && saleDate && saleDate <= lastClose) {
        const err = new Error('Day is already closed — this sale can no longer be voided. Use a reversal entry instead.');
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
      // Reverse ONLY the unpaid Khata portion (due_amount). The balance
      // is NOT clamped at 0: if the customer already paid the due,
      // voiding leaves an advance credit the shop owes them. Folio
      // (table/room) sales never debited khata, so nothing reverses.
      const creditToReverse = ['table', 'room'].includes(String(sale.payment_method || '').toLowerCase())
        ? 0
        : Math.max(0, Number(sale.due_amount ?? 0) || 0);
      if (sale.customer_id) {
        const cust = await db.customers.get(sale.customer_id);
        if (cust) {
          const settings = await getSettingsMap();
          const loyaltyRate = Number(settings.loyalty_rate || 100) || 100;
          const accrued = Number(sale.loyalty_points_earned) > 0
            ? Math.floor(Number(sale.loyalty_points_earned))
            : Math.floor((Number(sale.total) || 0) / loyaltyRate);
          const redeemed = Math.max(0, Number(sale.loyalty_points_redeemed) || 0);
          const nextBal = round2(Number(cust.balance || 0) - creditToReverse);
          const nextPts = Math.max(0, Number(cust.loyalty_points || 0) - accrued) + redeemed;
          await db.customers.update(cust.id, {
            balance: nextBal,
            current_balance: nextBal,
            loyalty_points: nextPts,
          });
          if (accrued > 0 || redeemed > 0) {
            await db.loyalty_transactions.put({
              id: `lt_${Date.now()}_void`, customer_id: cust.id, type: 'adjust',
              points: redeemed - accrued, balance_after: nextPts,
              sale_id: sale.id, invoice_no: sale.invoice_no, note: 'Sale void reversal',
              created_at: new Date().toISOString(),
            });
          }
          if (creditToReverse > 0) {
            await db.customer_ledger.put({
              id: `cl_${Date.now()}`,
              customer_id: cust.id,
              date: todayKey(),
              ref: `VOID-${sale.invoice_no}`,
              description: 'Sale voided',
              note: 'Sale voided',
              method: 'void',
              debit: 0,
              credit: creditToReverse,
              created_at: new Date().toISOString(),
            });
          }
        }
      }
      scheduleCloudSync();
      return { ok: true, id };
    }

    if (m === 'POST') {
      const settings = await getSettingsMap();
      // Duplicate submit protection: the same client_uuid (or explicit
      // id) returns the original sale instead of double-selling.
      const clientUuid = body?.client_uuid ? String(body.client_uuid) : '';
      if (clientUuid) {
        const dup = (await db.sales_cache.toArray()).find((s) => s.client_uuid === clientUuid);
        if (dup) return { ...dup, duplicate: true };
      }
      if (body?.id) {
        const dup = await db.sales_cache.get(body.id).catch(() => null);
        if (dup) return { ...dup, duplicate: true };
      }
      // Day-close guard (mirrors the backend): no new sales once today
      // is closed.
      if (await db.day_closes.get(todayKey()).catch(() => null)) {
        const err = new Error('Day already closed');
        err.status = 400;
        throw err;
      }

      // Totals are RECOMPUTED from the items (never trusted from the
      // body): line discounts apply, the bill discount is capped at
      // subtotal-line-discounts, promo/loyalty are capped at what
      // remains, and every amount is rounded to paisa — exactly like
      // the backend saleService.
      const rawItems = Array.isArray(body?.items) ? body.items : [];
      if (!rawItems.length) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }
      for (const it of rawItems) {
        const q = Number(it?.qty);
        const r = Number(it?.rate);
        if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(r) || r < 0) {
          const err = new Error('Each item needs qty > 0 and rate >= 0');
          err.status = 400;
          throw err;
        }
        if (!(it?.product_id || it?.id)) {
          const err = new Error('Each item needs a product_id');
          err.status = 400;
          throw err;
        }
      }
      // Loyalty redemption: whole points, value from settings, capped
      // by the customer's balance and the remaining bill base.
      let loyaltyPointsRedeemed = Math.max(0, Math.floor(Number(body?.loyalty_points_redeemed) || 0));
      let loyaltyDiscount = 0;
      let redeemCustomer = null;
      if (loyaltyPointsRedeemed > 0 && body?.customer_id && isLoyaltyEnabledSetting(settings.loyalty_enabled)) {
        redeemCustomer = await db.customers.get(body.customer_id).catch(() => null);
        if (redeemCustomer) {
          const pointValue = Number(settings.loyalty_point_value || 1) || 1;
          const stage = computeSaleTotals(rawItems, { discount: body?.discount, promoDiscount: body?.promo_discount, tax: body?.tax });
          const maxAllowed = Math.max(0, stage.afterLine - stage.discount - stage.promoDiscount);
          const minRedeem = Math.max(0, Math.floor(Number(settings.loyalty_min_redeem || 0)) || 0);
          const clamped = loyaltyRedeem(loyaltyPointsRedeemed, redeemCustomer.loyalty_points, pointValue, maxAllowed, minRedeem);
          loyaltyPointsRedeemed = clamped.points;
          loyaltyDiscount = clamped.discount;
        } else {
          loyaltyPointsRedeemed = 0;
        }
      } else {
        loyaltyPointsRedeemed = 0;
      }
      const totals = computeSaleTotals(rawItems, {
        discount: body?.discount,
        promoDiscount: body?.promo_discount,
        loyaltyDiscount,
        tax: body?.tax,
      });
      const { subtotal, total } = totals;

      // Stock feasibility for plain products (aggregate base units);
      // variant stock handling stays with the variant-stock owner.
      const warehouseId = body?.warehouse_id || 'wh_shop';
      const demand = new Map();
      for (const item of rawItems) {
        if (item.variant_id) continue;
        const pid = item.product_id || item.id;
        const mult = Math.max(1, Number(item.unit_multiplier) || 1);
        demand.set(pid, (demand.get(pid) || 0) + Number(item.qty) * mult);
      }
      for (const [pid, need] of demand) {
        const p = await db.products.get(pid).catch(() => null);
        if (p && need > Number(p.stock_qty || 0)) {
          const err = new Error(`Insufficient stock for "${p.name || pid}": requested ${need}, available ${Number(p.stock_qty || 0)}`);
          err.status = 400;
          throw err;
        }
      }

      // Payment math mirrors the backend: split rows must sum to the
      // total, credit/khata is fully due, any due requires a customer,
      // and paid can never exceed the total.
      const payment = computePayments({
        total,
        paymentMethod: body?.payment_method || 'cash',
        tendered: body?.tendered !== undefined && body?.tendered !== null ? Number(body.tendered) : null,
        paidAmountInput: body?.paid_amount !== undefined && body?.paid_amount !== null ? Number(body.paid_amount) : null,
        split: body?.split,
        hasCustomer: !!body?.customer_id,
      });
      const paidAmt = payment.paidAmount;
      const dueAmt = payment.dueAmount;

      // Credit-limit block (settings.block_over_credit), backend
      // parity: a due that would push the customer past their limit
      // is refused before anything is written. An advance (negative
      // balance) counts in the customer's favour.
      if (body?.customer_id && dueAmt > 0 && String(settings.block_over_credit || '0') === '1') {
        const cust = redeemCustomer || (await db.customers.get(body.customer_id).catch(() => null));
        if (cust) {
          const limit = Number(cust.credit_limit) || 0;
          const bal = Number(cust.balance ?? cust.current_balance ?? 0) || 0;
          if (bal + dueAmt > limit) {
            const err = new Error(`Credit limit exceeded for "${cust.name}" (Credit limit: ${limit}, Current Due: ${bal}, New Due: ${dueAmt})`);
            err.status = 400;
            throw err;
          }
        }
      }
      const tenderedAmt = body?.tendered !== undefined && body?.tendered !== null ? round2(Math.max(0, Number(body.tendered) || 0)) : paidAmt;
      // Change is cash handed back — only a cash overpay produces it.
      const changeAmt = payment.method === 'cash' ? round2(Math.max(0, tenderedAmt - total)) : 0;

      const localTag = todayKey().replace(/-/g, '');
      const existingToday = (await db.sales_cache.toArray().catch(() => []))
        .filter((x) => String(x.invoice_no || '').startsWith(`INV-${localTag}-`));
      const maxSeq = existingToday.reduce((mx, x) => Math.max(mx, parseInt(String(x.invoice_no).slice(13), 10) || 0), 0);
      const invNo = body?.invoice_no || `INV-${localTag}-${String(maxSeq + 1).padStart(4, '0')}`;
      const fbrEnabled = settings.fbr_enabled === '1' || settings.fbr_enabled === 'true' || Boolean(settings.fbr_pos_id);

      const sale = {
        ...body,
        id: body?.id || `sl_${Date.now()}`,
        client_uuid: clientUuid || undefined,
        invoice_no: invNo,
        items: await Promise.all(rawItems.map(async (it, idx) => {
          const p = it.product_id ? await db.products.get(it.product_id) : null;
          const line = totals.lines[idx];
          return {
            ...it,
            qty: line.qty,
            rate: line.rate,
            line_discount: line.line_discount,
            total: line.net,
            cost_rate: Number(it.cost_rate ?? p?.purchase_rate ?? 0),
          };
        })),
        subtotal,
        line_discount_total: totals.lineDiscountTotal,
        discount: totals.discount,
        promo_discount: totals.promoDiscount,
        loyalty_discount: totals.loyaltyDiscount,
        loyalty_points_redeemed: loyaltyPointsRedeemed,
        tax: totals.tax,
        total,
        payment_method: payment.method,
        payments: payment.payments,
        tendered: tenderedAmt,
        change: changeAmt,
        paid_amount: paidAmt,
        due_amount: dueAmt,
        returned_total: 0,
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
          // Serial / IMEI registry: mark this line's unit sold. This
          // MUST stay inside the per-item loop — `item`/`pid` are
          // loop-scoped; referencing them after the loop throws
          // "item is not defined" AFTER the sale + stock deduction
          // already persisted, so POS reported failure on a recorded
          // sale (retest defect, INV-20261220-0001..0003).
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
        const cust = redeemCustomer || (await db.customers.get(body.customer_id));
        if (cust) {
          // Loyalty ledger (advanced) over the sweep's recomputed totals:
          // loyaltyPointsRedeemed was clamped pre-persist (balance, bill,
          // enabled, min-redeem); write earn+redeem rows with running
          // balance and stamp the sale, mirroring the backend.
          const loyaltyEnabled = isLoyaltyEnabledSetting(settings.loyalty_enabled);
          let bal = Math.max(0, Math.floor(Number(cust.loyalty_points || 0)));
          let earnedPts = 0;
          if (loyaltyEnabled) {
            if (loyaltyPointsRedeemed > 0) {
              bal = Math.max(0, bal - loyaltyPointsRedeemed);
              await db.loyalty_transactions.put({
                id: `lt_${Date.now()}_r`, customer_id: cust.id, type: 'redeem', points: -loyaltyPointsRedeemed,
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
            await db.sales_cache.update(sale.id, { loyalty_points_earned: earnedPts, loyalty_points_redeemed: loyaltyPointsRedeemed });
            sale.loyalty_points_earned = earnedPts;
          }
          // Table/room charges are folio receivables: loyalty applies
          // but khata is not debited (the folio settles later).
          const folioReceivable = payment.method === 'table' || payment.method === 'room';
          const nextBal = folioReceivable ? Number(cust.balance || 0) : round2(Number(cust.balance || 0) + dueAmt);
          await db.customers.update(cust.id, { balance: nextBal, current_balance: nextBal, loyalty_points: bal });

          if (dueAmt > 0 && !folioReceivable) {
            await db.customer_ledger.put({
              id: `cl_${Date.now()}`,
              customer_id: cust.id,
              date: todayKey(),
              ref: invNo,
              description: `POS Sale (${payment.method})`,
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
  // Mirrors the backend contract (routes/alerts.js): log rows carry
  // to_phone/body/attempts/error/provider and /test returns
  // {id,to,channel,provider,status,error,messageId}. With provider
  // whatsapp-cloud the fallback really calls the Meta Graph API from the
  // browser (template message when wa_template_name is configured, so it
  // delivers outside the 24h window) — never a fake 'sent'.
  const appendAlertLog = async (entry) => {
    const existing = (await metaGet('alerts_log', [])) || [];
    const next = [normalizeAlertLogRow({ id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, created_at: new Date().toISOString(), ...entry }), ...existing].slice(0, 300);
    await metaSet('alerts_log', next);
    return next[0];
  };

  const waShopName = () => {
    try { return localStorage.getItem('shopigo_store_name') || ''; } catch { return ''; }
  };

  // waOpts: {templateName, params} for per-event template sends;
  // omitted -> legacy single-template behavior from cfg.
  const sendWaViaMeta = async (cfg, to, message, waOpts = {}) => {
    const phone = normalizePhonePk(to);
    if (!phone) return { ok: false, error: `Invalid recipient phone: ${to || '(empty)'}` };
    if (!cfg.wa_phone_number_id) return { ok: false, error: 'Missing alerts.wa_phone_number_id' };
    if (!cfg.wa_access_token) return { ok: false, error: 'Missing alerts.wa_access_token' };
    const templateName = waOpts.templateName !== undefined ? waOpts.templateName : cfg.wa_template_name;
    let res;
    try {
      res = await fetch(`https://graph.facebook.com/v21.0/${cfg.wa_phone_number_id}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.wa_access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(buildWaPayload(phone, message, { ...cfg, wa_template_name: templateName, params: waOpts.params })),
      });
    } catch (err) {
      return { ok: false, error: `network: ${err?.message || err}`, templateName: templateName || null };
    }
    let payload = null;
    try { payload = await res.json(); } catch { /* non-JSON error body */ }
    if (!res.ok) return { ok: false, error: `WhatsApp API error: ${waErrorDetail(payload, res.status)}`, templateName: templateName || null };
    return { ok: true, messageId: payload?.messages?.[0]?.id || null, templateName: templateName || null };
  };

  if (cleanPath === '/api/alerts/config') {
    if (m === 'PUT' || m === 'POST') {
      const prev = (await metaGet('alerts_config', { provider: 'log', enabled: {} })) || {};
      const next = { ...prev, ...(body || {}) };
      // Empty/missing token keeps the stored one (backend parity).
      if (!body?.wa_access_token) next.wa_access_token = prev.wa_access_token || '';
      await metaSet('alerts_config', next);
      const { wa_access_token: _t, ...pub } = next;
      return { ...pub, wa_access_token_set: !!next.wa_access_token, wa_template_lang: next.wa_template_lang || 'en_US' };
    }
    const cfg = (await metaGet('alerts_config', { provider: 'log', enabled: {} })) || {};
    const { wa_access_token: _t, ...pub } = cfg;
    // Per-event pack defaults sit UNDER the stored values: a stored ''
    // (explicitly blanked) wins and falls back to wa_template_name.
    return {
      provider: 'log', enabled: {}, wa_template_name: '',
      wa_tpl_udhar_reminder: 'udhar_reminder',
      wa_tpl_payment_received: 'payment_received',
      wa_tpl_sale_receipt: 'sale_receipt',
      wa_payment_received_auto: false,
      ...pub,
      wa_access_token_set: !!cfg.wa_access_token, wa_template_lang: cfg.wa_template_lang || 'en_US',
    };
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
    let list = ((await metaGet('alerts_log', [])) || []).map(normalizeAlertLogRow);
    if (statusFilter) list = list.filter((x) => x.status === statusFilter);
    return { rows: list.slice(offset, offset + limit), total: list.length };
  }

  if (cleanPath.startsWith('/api/alerts/retry/') && m === 'POST') {
    const id = cleanPath.replace('/api/alerts/retry/', '');
    const list = ((await metaGet('alerts_log', [])) || []).map(normalizeAlertLogRow);
    const row = list.find((x) => String(x.id) === String(id));
    if (!row || row.status !== 'failed') {
      const err = new Error('failed message not found');
      err.status = 404;
      throw err;
    }
    const cfg = (await metaGet('alerts_config', { provider: 'log' })) || {};
    const provider = cfg.provider || 'log';
    let result = { ok: true };
    if (provider === 'whatsapp-cloud' && row.channel === 'whatsapp') {
      // Resend with the template + params recorded on the row when
      // present, so a retry sends exactly what the first attempt did.
      let params;
      if (row.wa_params) {
        try { const p = JSON.parse(row.wa_params); if (Array.isArray(p)) params = p; } catch { /* legacy payload */ }
      }
      result = await sendWaViaMeta(cfg, row.to_phone, row.body, {
        templateName: row.wa_template_name !== null && row.wa_template_name !== undefined ? row.wa_template_name : undefined,
        params,
      });
    }
    const next = list.map((x) => (String(x.id) === String(id)
      ? { ...x, status: result.ok ? 'sent' : 'failed', attempts: (x.attempts || 0) + 1, error: result.ok ? null : result.error, provider, wa_template_name: x.wa_template_name || result.templateName || null, sent_at: result.ok ? new Date().toISOString() : x.sent_at }
      : x));
    await metaSet('alerts_log', next);
    return { ok: true };
  }

  if (cleanPath === '/api/alerts/test' && m === 'POST') {
    const cfg = (await metaGet('alerts_config', { provider: 'log' })) || {};
    const provider = cfg.provider || 'log';
    const channel = body?.channel === 'sms' ? 'sms' : 'whatsapp';
    const phone = normalizePhonePk(body?.to);
    const message = body?.message || 'Shopigo test alert — agar yeh message mila hai to alerts kaam kar rahe hain.';
    let result;
    if (!phone) {
      result = { ok: false, error: 'valid `to` phone number is required (03XXXXXXXXX)' };
    } else if (provider === 'whatsapp-cloud') {
      result = channel === 'whatsapp'
        ? await sendWaViaMeta(cfg, phone, message)
        : { ok: false, error: `provider whatsapp-cloud cannot send channel '${channel}'` };
    } else if (provider === 'sms-webhook') {
      result = { ok: false, error: 'SMS webhook test is not available in offline mode' };
    } else {
      result = { ok: true }; // log provider: recorded only, by design
    }
    const row = await appendAlertLog({
      channel,
      to_phone: phone || String(body?.to || ''),
      template_key: 'test',
      body: message,
      status: result.ok ? 'sent' : 'failed',
      attempts: 1,
      error: result.ok ? null : result.error,
      provider,
      wa_template_name: result.templateName || null,
      sent_at: result.ok ? new Date().toISOString() : null,
    });
    return buildTestResult({
      id: row.id, to: row.to_phone, channel, provider,
      ok: result.ok, error: result.error, messageId: result.messageId,
      waTemplateName: result.templateName || null,
    });
  }

  if (cleanPath === '/api/alerts/udhar-reminder' && m === 'POST') {
    const ids = body?.customer_ids || [];
    const cfg = (await metaGet('alerts_config', { provider: 'log' })) || {};
    const provider = cfg.provider || 'log';
    const allCusts = await db.customers.toArray();
    const skipped = [];
    let queued = 0;
    for (const id of ids) {
      const c = allCusts.find((x) => String(x.id) === String(id));
      const phone = c ? normalizePhonePk(c.phone) : null;
      if (!c || !phone) {
        skipped.push({ id, name: c?.name, reason: !c ? 'not found' : 'no/invalid recipient phone' });
        continue;
      }
      const message = `Assalam-o-Alaikum ${c.name}! Aap ka udhar balance Rs ${Number(c.balance ?? 0).toLocaleString('en-PK')} hai. Barah-e-karam jald ada farmaein. Shukriya!`;
      // Per-event template (pack: udhar_reminder) with ordered params;
      // due date = earliest open credit-sale due date, else today.
      let dueDate = todayKey();
      try {
        const sales = await db.sales_cache.toArray();
        const dues = sales
          .filter((s) => String(s.customer_id ?? '') === String(id) && Number(s.due_amount || 0) > 0 && s.due_date)
          .map((s) => String(s.due_date).slice(0, 10))
          .sort();
        if (dues.length) dueDate = dues[0];
      } catch { /* due date stays today */ }
      const resolved = resolveWaTemplateFromCfg(cfg, 'udhar_reminder');
      const params = resolved.multiParams
        ? buildWaParamsFor('udhar_reminder', { name: c.name, shop: waShopName(), amount: Number(c.balance ?? 0), due_date: dueDate })
        : undefined;
      const result = provider === 'whatsapp-cloud'
        ? await sendWaViaMeta(cfg, phone, message, { templateName: resolved.name, params })
        : { ok: true, templateName: resolved.name || null };
      await appendAlertLog({
        channel: 'whatsapp',
        to_phone: phone,
        template_key: 'udhar_reminder',
        body: message,
        status: result.ok ? 'sent' : 'failed',
        attempts: 1,
        error: result.ok ? null : result.error,
        provider,
        wa_template_name: result.templateName || null,
        wa_params: params ? JSON.stringify(params) : null,
        sent_at: result.ok ? new Date().toISOString() : null,
      });
      if (result.ok) queued += 1;
      else skipped.push({ id, name: c.name, reason: result.error });
    }
    return { ok: true, queued, skipped };
  }

  if (cleanPath === '/api/alerts/receipt-share' && m === 'POST') {
    const cfg = (await metaGet('alerts_config', { provider: 'log' })) || {};
    const provider = cfg.provider || 'log';
    const phone = normalizePhonePk(body?.to);
    const message = body?.message || `Digital receipt shared for invoice ${body?.invoice_no || body?.sale_id || ''}`;
    // Per-event template (pack: sale_receipt). Invoice/total/name come
    // from the request when POS sends them, else the cached sale.
    let sale = null;
    try {
      const sales = await db.sales_cache.toArray();
      sale = sales.find((s) => String(s.id) === String(body?.sale_id) || String(s.sale_id ?? '') === String(body?.sale_id)) || null;
    } catch { /* params fall back to request fields */ }
    const resolved = resolveWaTemplateFromCfg(cfg, 'receipt_share');
    const params = resolved.multiParams
      ? buildWaParamsFor('receipt_share', {
        name: body?.customer_name || sale?.customer_name || '',
        shop: waShopName(),
        invoice: body?.invoice_no || sale?.invoice_no || '',
        amount: body?.total ?? sale?.total ?? 0,
      })
      : undefined;
    const result = !phone
      ? { ok: false, error: 'customer has no usable phone — pass `to` explicitly' }
      : provider === 'whatsapp-cloud'
        ? await sendWaViaMeta(cfg, phone, message, { templateName: resolved.name, params })
        : { ok: true, templateName: resolved.name || null };
    const row = await appendAlertLog({
      channel: 'whatsapp',
      to_phone: phone || String(body?.to || ''),
      template_key: 'receipt_share',
      body: message,
      status: result.ok ? 'sent' : 'failed',
      attempts: 1,
      error: result.ok ? null : result.error,
      provider,
      wa_template_name: result.templateName || null,
      wa_params: params ? JSON.stringify(params) : null,
      sent_at: result.ok ? new Date().toISOString() : null,
    });
    if (!result.ok) {
      const err = new Error(result.error);
      err.status = 400;
      throw err;
    }
    return { ok: true, id: row.id, to: row.to_phone };
  }

  // 22B. Database Backup Export & Restore
  // Mirrors the backend contract: credential hashes never leave in an
  // export, users are never restored (live credentials are preserved),
  // secret settings are dropped, and settings travel as rows so a
  // fallback backup restores on the backend and vice versa.
  if (cleanPath === '/api/backup/export') {
    const tables = {};
    for (const key of SYNC_TABLE_KEYS) {
      if (!db[key]) continue;
      if (key === 'settings') {
        const srows = await db.settings.toArray();
        tables.settings = srows.map((r) => ({
          key: r.key,
          value: isSecretFallbackSettingKey(r.key) ? '' : r.value,
        }));
      } else if (key === 'users') {
        tables.users = (await db.users.toArray()).map((u) => {
          const { pin, pin_hash, password, password_hash, password_salt, ...rest } = u;
          return rest;
        });
      } else {
        tables[key] = await db[key].toArray();
      }
    }
    return { ok: true, app: 'shopigo', exported_at: new Date().toISOString(), tenant_id: getShopigoTenantDomain(), tables };
  }

  if (cleanPath === '/api/backup/restore' && m === 'POST') {
    const rawTables = body?.tables;
    if (!rawTables || typeof rawTables !== 'object' || Array.isArray(rawTables)) {
      const err = new Error('Invalid backup file: tables object missing');
      err.status = 400;
      throw err;
    }
    const dryRun = Boolean(body?.dry_run);
    const tables = { ...rawTables };
    if (tables.settings && typeof tables.settings === 'object' && !Array.isArray(tables.settings)) {
      tables.settings = Object.entries(tables.settings).map(([key, value]) => ({ key, value }));
    }
    let restored_rows = 0;
    const report = {};
    for (const [key, val] of Object.entries(tables)) {
      if (!db[key]) continue;
      if (key === 'users') {
        // Credentials are preserved: restoring users would wipe PINs
        // and passwords (exports carry none).
        report.users = { inserted: 0, failed: 0, skipped: 'users are not restored' };
        continue;
      }
      if (!Array.isArray(val)) {
        report[key] = { inserted: 0, failed: 0, skipped: 'not an array' };
        continue;
      }
      let rows = val.filter((r) => r && typeof r === 'object');
      if (key === 'settings') {
        rows = rows.filter((r) => !isSecretFallbackSettingKey(r.key));
      }
      if (!dryRun) {
        if (key === 'settings') {
          // Replace non-secret settings; live secrets survive.
          const live = await db.settings.toArray();
          const keep = live.filter((r) => isSecretFallbackSettingKey(r.key) && r.value);
          await db.settings.clear();
          if (keep.length) await db.settings.bulkPut(keep);
          if (rows.length) await db.settings.bulkPut(rows);
        } else {
          await db[key].clear();
          if (rows.length) await db[key].bulkPut(rows);
        }
      }
      report[key] = { inserted: rows.length, failed: val.length - rows.length };
      restored_rows += rows.length;
    }
    if (!dryRun) scheduleCloudSync();
    return dryRun
      ? { ok: true, dry_run: true, would_restore_rows: restored_rows, tables: report }
      : { ok: true, restored_rows, tables: report };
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

  // 22C. Staff (employees/attendance/payroll) + Appointments — SaaS parity
  if (cleanPath === '/api/employees' || cleanPath.startsWith('/api/employees/')) {
    const empId = cleanPath.replace('/api/employees/', '');
    if (cleanPath === '/api/employees' && m === 'GET') {
      const rows = (await db.employees.toArray()).filter((e) => e.is_active !== false);
      return rows.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }
    if (cleanPath === '/api/employees' && m === 'POST') {
      if (!body?.name || !String(body.name).trim()) { const e = new Error('name is required'); e.status = 400; throw e; }
      const emp = {
        id: `emp_${Date.now()}`,
        name: String(body.name).trim(),
        role: body.role || null,
        branch: body.branch || null,
        phone: body.phone || null,
        salary: Math.max(0, Number(body.salary) || 0),
        employee_code: body.employee_code || null,
        blood_group: body.blood_group || null,
        emergency_contact: body.emergency_contact || null,
        photo_url: body.photo_url || null,
        assigned_route: body.assigned_route || null,
        commission_rate: Math.max(0, Number(body.commission_rate) || 0),
        monthly_target: Math.max(0, Number(body.monthly_target) || 0),
        vehicle_type: body.vehicle_type || null,
        vehicle_no: body.vehicle_no || null,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      await db.employees.put(emp);
      scheduleCloudSync();
      return emp;
    }
    if (m === 'PUT') {
      const cur = await db.employees.get(empId);
      if (!cur) { const e = new Error('Employee not found'); e.status = 404; throw e; }
      const patch = { ...cur };
      for (const f of ['name', 'role', 'branch', 'phone', 'employee_code', 'blood_group', 'emergency_contact', 'photo_url', 'assigned_route', 'vehicle_type', 'vehicle_no']) {
        if (body?.[f] !== undefined) patch[f] = body[f] || null;
      }
      for (const f of ['salary', 'commission_rate', 'monthly_target']) {
        if (body?.[f] !== undefined) patch[f] = Math.max(0, Number(body[f]) || 0);
      }
      if (body?.is_active !== undefined) patch.is_active = !!body.is_active;
      await db.employees.put(patch);
      scheduleCloudSync();
      return patch;
    }
    if (m === 'DELETE') {
      const cur = await db.employees.get(empId);
      if (!cur) { const e = new Error('Employee not found'); e.status = 404; throw e; }
      await db.employees.update(empId, { is_active: false });
      scheduleCloudSync();
      return { ok: true, id: empId };
    }
    const one = await db.employees.get(empId);
    if (!one) { const e = new Error('Employee not found'); e.status = 404; throw e; }
    return one;
  }
  if (cleanPath === '/api/attendance') {
    const ATT_STATUSES = ['present', 'absent', 'late', 'half_day', 'leave'];
    if (m === 'GET') {
      const date = params.get('date') || todayKey();
      const [emps, rows] = await Promise.all([db.employees.toArray(), db.attendance.where('date').equals(date).toArray()]);
      const byEmp = new Map(rows.map((r) => [String(r.employee_id), r.status]));
      return {
        date,
        records: emps.filter((e) => e.is_active !== false).map((e) => ({ id: e.id, name: e.name, role: e.role, branch: e.branch, status: byEmp.get(String(e.id)) || null })),
      };
    }
    if (m === 'POST') {
      const date = body?.date;
      const records = Array.isArray(body?.records) ? body.records : [];
      if (!date || !records.length) { const e = new Error('date and records are required'); e.status = 400; throw e; }
      for (const rec of records) {
        const emp = await db.employees.get(rec.employee_id);
        if (!emp || emp.is_active === false) { const e = new Error(`Employee #${rec.employee_id} not found or inactive`); e.status = 400; throw e; }
        if (rec.status && !ATT_STATUSES.includes(rec.status)) { const e = new Error(`status must be one of: ${ATT_STATUSES.join(', ')}`); e.status = 400; throw e; }
      }
      for (const rec of records) {
        await db.attendance.put({ id: `att_${rec.employee_id}_${date}`, employee_id: rec.employee_id, date, status: rec.status || 'present' });
      }
      scheduleCloudSync();
      return { ok: true, date, count: records.length };
    }
  }
  if (cleanPath === '/api/payroll' || cleanPath.startsWith('/api/payroll/')) {
    const monthOf = () => todayKey().slice(0, 7);
    const commissionFor = async (empId, month) => {
      const appts = await db.appointments.toArray();
      const sum = appts
        .filter((a) => String(a.staff_id) === String(empId) && String(a.date || '').startsWith(month) && ['done', 'completed'].includes(a.status))
        .reduce((s, a) => s + (Number(a.price) || 0) * (Number(a.commission_pct) || 0) / 100, 0);
      return Math.round(sum * 100) / 100;
    };
    if (cleanPath === '/api/payroll' && m === 'GET') {
      const month = params.get('month') || monthOf();
      const [rows, emps] = await Promise.all([db.payroll.where('month').equals(month).toArray(), db.employees.toArray()]);
      const byId = new Map(emps.map((e) => [String(e.id), e]));
      return { month, records: rows.map((r) => ({ ...r, employee_name: byId.get(String(r.employee_id))?.name || '', role: byId.get(String(r.employee_id))?.role || null })) };
    }
    if (cleanPath === '/api/payroll' && m === 'POST') {
      const month = body?.month || monthOf();
      if (!/^\d{4}-\d{2}$/.test(month)) { const e = new Error('month must be YYYY-MM'); e.status = 400; throw e; }
      const [emps, existing, attRows] = await Promise.all([
        db.employees.toArray(),
        db.payroll.where('month').equals(month).toArray(),
        db.attendance.toArray(),
      ]);
      const have = new Set(existing.map((r) => String(r.employee_id)));
      const [yy, mm] = month.split('-').map(Number);
      const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      let created = 0;
      for (const emp of emps.filter((e) => e.is_active !== false)) {
        if (have.has(String(emp.id))) continue;
        const basic = Math.max(0, Number(emp.salary) || 0);
        let absentDays = 0;
        for (const r of attRows.filter((a) => String(a.employee_id) === String(emp.id) && String(a.date).startsWith(month))) {
          if (r.status === 'absent') absentDays += 1;
          if (r.status === 'half_day') absentDays += 0.5;
        }
        const deductions = Math.min(basic, Math.round((basic / dim) * absentDays * 100) / 100);
        const commission = await commissionFor(emp.id, month);
        const net = Math.max(0, Math.round((basic - deductions + commission) * 100) / 100);
        await db.payroll.put({ id: `pay_${emp.id}_${month}`, employee_id: emp.id, month, basic, deductions, commission, net, paid: false, created_at: new Date().toISOString() });
        created++;
      }
      scheduleCloudSync();
      return { ok: true, month, created };
    }
    if (m === 'PUT') {
      const pid = cleanPath.replace('/api/payroll/', '');
      const row = await db.payroll.get(pid);
      if (!row) { const e = new Error('Payroll record not found'); e.status = 404; throw e; }
      if (body?.deductions !== undefined && (!Number.isFinite(Number(body.deductions)) || Number(body.deductions) < 0)) {
        const e = new Error('deductions must be a non-negative number'); e.status = 400; throw e;
      }
      const basic = Number(row.basic) || 0;
      const deductions = Math.min(basic, body?.deductions === undefined ? Number(row.deductions) || 0 : Number(body.deductions) || 0);
      const commission = await commissionFor(row.employee_id, row.month);
      const net = Math.max(0, Math.round((basic - deductions + commission) * 100) / 100);
      const paid = body?.paid === undefined ? !!row.paid : !!body.paid;
      await db.payroll.update(pid, { deductions, commission, net, paid });
      if (paid && !row.paid && net > 0) {
        const emp = await db.employees.get(row.employee_id);
        await db.expenses.put({
          id: `exp_sal_${pid}`,
          date: todayKey(),
          category: 'Salary',
          amount: net,
          note: `Salary ${row.month}`,
          voucher_no: `SAL-${row.month}-${row.employee_id}`,
          payment_mode: 'cash',
          paid_to: emp?.name || 'Staff',
          created_at: new Date().toISOString(),
        });
      }
      scheduleCloudSync();
      return { ok: true, id: pid, deductions, commission, net, paid: paid ? 1 : 0 };
    }
  }
  if (cleanPath === '/api/appointments' || cleanPath.startsWith('/api/appointments/')) {
    const APPT_STATUSES = ['booked', 'confirmed', 'done', 'completed', 'cancelled', 'no_show'];
    const shape = (a) => ({
      ...a,
      service_name: a.service,
      employee_id: a.staff_id,
      customer_phone: a.phone,
      price: Number(a.price) || 0,
      duration_min: Number(a.duration_min) || 30,
      commission_pct: Number(a.commission_pct) || 0,
      commission_amount: Math.round((Number(a.price) || 0) * (Number(a.commission_pct) || 0)) / 100,
      walkin: !!a.walkin,
    });
    const toMin = (t) => { const mm = String(t || '').match(/^(\d{2}):(\d{2})/); return mm ? Number(mm[1]) * 60 + Number(mm[2]) : null; };
    const conflict = async (staffId, date, time, dur, excludeId) => {
      if (!staffId || !date || !time) return false;
      const s = toMin(time); if (s === null) return false;
      const e = s + (Number(dur) || 30);
      const rows = await db.appointments.where('date').equals(date).toArray();
      return rows.some((r) => {
        if (String(r.staff_id) !== String(staffId)) return false;
        if (excludeId && String(r.id) === String(excludeId)) return false;
        if (['cancelled', 'no_show'].includes(r.status)) return false;
        const rs = toMin(r.time); if (rs === null) return false;
        return s < rs + (Number(r.duration_min) || 30) && rs < e;
      });
    };
    const moneyOk = (b) => {
      const price = b?.price === undefined ? 0 : Number(b.price);
      const dur = b?.duration_min === undefined ? 30 : Number(b.duration_min);
      const pct = b?.commission_pct === undefined ? 0 : Number(b.commission_pct);
      if (!Number.isFinite(price) || price < 0) return 'price must be a non-negative number';
      if (!Number.isFinite(dur) || dur <= 0 || dur > 1440) return 'duration_min must be 1-1440';
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return 'commission_pct must be 0-100';
      return null;
    };
    if (cleanPath === '/api/appointments' && m === 'GET') {
      const date = params.get('date') || todayKey();
      const [rows, emps] = await Promise.all([db.appointments.where('date').equals(date).toArray(), db.employees.toArray()]);
      const byId = new Map(emps.map((e) => [String(e.id), e.name]));
      const data = rows
        .sort((a, b2) => String(a.time || '').localeCompare(String(b2.time || '')))
        .map((r) => ({ ...shape(r), staff_name: byId.get(String(r.staff_id)) || null }));
      return { date, data };
    }
    if (cleanPath === '/api/appointments' && m === 'POST') {
      const date = body?.date;
      if (!date) { const e = new Error('date is required'); e.status = 400; throw e; }
      if (!body?.customer_name || !String(body.customer_name).trim()) { const e = new Error('customer_name is required'); e.status = 400; throw e; }
      const bad = moneyOk(body);
      if (bad) { const e = new Error(bad); e.status = 400; throw e; }
      const staffId = body.staff_id ?? body.employee_id ?? null;
      if (staffId) {
        const emp = await db.employees.get(staffId);
        if (!emp) { const e = new Error('Staff member not found'); e.status = 400; throw e; }
        if (await conflict(staffId, date, body.time, body.duration_min)) {
          const e = new Error('Staff member already has an appointment at this time'); e.status = 409; throw e;
        }
      }
      const appt = {
        id: `appt_${Date.now()}`,
        date,
        time: body.time || null,
        service: body.service ?? body.service_name ?? null,
        staff_id: staffId,
        customer_name: String(body.customer_name).trim(),
        phone: body.phone ?? body.customer_phone ?? null,
        status: 'booked',
        price: Number(body.price) || 0,
        duration_min: Number(body.duration_min) || 30,
        commission_pct: Number(body.commission_pct) || 0,
        walkin: !!body.walkin,
        created_at: new Date().toISOString(),
      };
      await db.appointments.put(appt);
      scheduleCloudSync();
      return { id: appt.id, appointment: shape(appt) };
    }
    if (m === 'PUT') {
      const aid = cleanPath.replace('/api/appointments/', '');
      const cur = await db.appointments.get(aid);
      if (!cur) { const e = new Error('Appointment not found'); e.status = 404; throw e; }
      if (body?.status && !APPT_STATUSES.includes(body.status)) { const e = new Error(`status must be one of: ${APPT_STATUSES.join(', ')}`); e.status = 400; throw e; }
      const bad = moneyOk(body || {});
      if ((body?.price !== undefined || body?.duration_min !== undefined || body?.commission_pct !== undefined) && bad) { const e = new Error(bad); e.status = 400; throw e; }
      const next = { ...cur };
      if (body?.date !== undefined) next.date = body.date;
      if (body?.time !== undefined) next.time = body.time;
      const svc = body?.service !== undefined ? body.service : body?.service_name;
      if (svc !== undefined) next.service = svc;
      const sid = body?.staff_id !== undefined ? body.staff_id : body?.employee_id;
      if (sid !== undefined) next.staff_id = sid || null;
      if (body?.customer_name !== undefined) next.customer_name = body.customer_name;
      const ph = body?.phone !== undefined ? body.phone : body?.customer_phone;
      if (ph !== undefined) next.phone = ph;
      if (body?.price !== undefined) next.price = Number(body.price) || 0;
      if (body?.duration_min !== undefined) next.duration_min = Number(body.duration_min) || 30;
      if (body?.commission_pct !== undefined) next.commission_pct = Number(body.commission_pct) || 0;
      if (body?.status !== undefined) {
        next.status = body.status;
        if (['done', 'completed'].includes(body.status)) next.completed_at = new Date().toISOString();
      }
      if (!['cancelled', 'no_show'].includes(next.status) && await conflict(next.staff_id, next.date, next.time, next.duration_min, aid)) {
        const e = new Error('Staff member already has an appointment at this time'); e.status = 409; throw e;
      }
      await db.appointments.put(next);
      scheduleCloudSync();
      return { ok: true, appointment: shape(next) };
    }
  }

  // 22D. Role Permissions Matrix & Factory Reset
  if (cleanPath === '/api/roles/permissions') {
    // Defaults mirror backend DEFAULT_PERMISSIONS exactly (manager gets
    // settings too; cashier/order_booker/distributor start with none) —
    // the two modes must not grant different powers.
    const defaultMatrix = {
      manager: { discount: true, void: true, refund: true, reports: true, settings: true },
      cashier: { discount: false, void: false, refund: false, reports: false, settings: false },
      order_booker: { discount: false, void: false, refund: false, reports: false, settings: false },
      distributor: { discount: false, void: false, refund: false, reports: false, settings: false },
    };
    if (m === 'PUT' && body?.matrix) {
      const KNOWN = ['discount', 'void', 'refund', 'reports', 'settings', 'write-off'];
      const clean = {};
      for (const [role, perms] of Object.entries(body.matrix)) {
        if (!Object.prototype.hasOwnProperty.call(defaultMatrix, role) && role !== 'admin') {
          const err = new Error(`Invalid permissions matrix: unknown role: ${role}`);
          err.status = 400;
          throw err;
        }
        const list = Array.isArray(perms)
          ? perms
          : perms && typeof perms === 'object'
            ? Object.keys(perms).filter((k) => !!perms[k])
            : null;
        if (!list) {
          const err = new Error(`Invalid permissions matrix: permissions for role ${role} must be an array or object`);
          err.status = 400;
          throw err;
        }
        for (const p of list) {
          if (!KNOWN.includes(String(p))) {
            const err = new Error(`Invalid permissions matrix: unknown permission: ${p}`);
            err.status = 400;
            throw err;
          }
        }
        clean[role] = Object.fromEntries(KNOWN.map((k) => [k, list.map(String).includes(k)]));
      }
      await db.settings.put({ key: 'roles_permissions_matrix', value: JSON.stringify(clean) });
      scheduleCloudSync();
      return { ok: true, matrix: clean };
    }
    const savedRow = await db.settings.get('roles_permissions_matrix');
    let parsed = defaultMatrix;
    if (savedRow?.value) {
      try { parsed = { ...defaultMatrix, ...JSON.parse(savedRow.value) }; } catch {}
    }
    return { roles: Object.keys(parsed), matrix: parsed };
  }

  if (cleanPath === '/api/factory-reset' && m === 'POST') {
    for (const k of ['products', 'categories', 'customers', 'customer_ledger', 'suppliers', 'supplier_payments', 'purchase_orders', 'expenses', 'day_closes', 'distribution_orders', 'distribution_trips', 'sales_cache', 'sales_returns', 'chakki_runs', 'imei_serials', 'employees', 'attendance', 'payroll', 'appointments']) {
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
    const [prods, cats, custs, sales, promos] = await Promise.all([
      db.products.toArray(),
      db.categories.toArray(),
      db.customers.toArray(),
      db.sales_cache.toArray(),
      db.promo_codes ? db.promo_codes.toArray().catch(() => []) : Promise.resolve([]),
    ]);
    // Real snapshots only: an empty shop pulls empty (demo data loads
    // only via the explicit demo action, never through sync).
    return {
      products: prods.filter((p) => p.is_active !== false),
      categories: cats,
      customers: custs.filter((c) => c.is_active !== false),
      promo_codes: promos,
      settings: await getSettingsMap(),
      sales,
      deleted: {
        products: prods.filter((p) => p.is_active === false).map((p) => p.id),
        customers: custs.filter((c) => c.is_active === false).map((c) => c.id),
      },
      server_time: new Date().toISOString(),
    };
  }

  if (cleanPath === '/api/sync/push') {
    const pushedSales = Array.isArray(body?.sales) ? body.sales : [];
    if (pushedSales.length > 100) {
      const err = new Error('Too many sales (max 100 per push)');
      err.status = 400;
      throw err;
    }
    // client_uuid is the idempotency key, exactly like the backend:
    // a retried push returns the stored sale with duplicate:true.
    const results = [];
    for (const s of pushedSales) {
      const clientUuid = s?.client_uuid != null ? String(s.client_uuid).trim() : '';
      if (!clientUuid) {
        results.push({ client_uuid: null, error: 'client_uuid is required', status: 400 });
        continue;
      }
      const existing = await db.sales_cache.get(clientUuid).catch(() => null);
      if (existing) {
        results.push({
          client_uuid: clientUuid,
          sale_id: existing.id,
          invoice_no: existing.invoice_no || null,
          total: existing.total,
          duplicate: true,
        });
        continue;
      }
      const id = s.id || clientUuid;
      await db.sales_cache.put({ ...s, id });
      results.push({
        client_uuid: clientUuid,
        sale_id: id,
        invoice_no: s.invoice_no || null,
        total: s.total,
        duplicate: false,
      });
    }
    await pushSnapshotToCloud();
    return { results };
  }

  return { ok: true };
}
