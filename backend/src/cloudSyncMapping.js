// Cloud-sync data-model mapping (installer backend <-> SaaS sync rows).
//
// The SaaS web app syncs whole Dexie tables to the cloud store
// (shopigo_sync_store) as JSON rows keyed by a string `id`
// (frontend/src/offline/cloudFallback.js SYNC_TABLE_KEYS). The installer
// backend stores the same business data in normalized PostgreSQL tables
// with SERIAL integer ids. This module is the translation layer that lets
// both sides read each other's data as ONE data set:
//
//  - Every synced backend row carries a stable string `sync_id`; the sync
//    row's `id` is that sync_id. Rows born on the SaaS side keep their
//    Dexie string id as the backend sync_id.
//  - Foreign keys are translated int <-> sync_id through id maps.
//  - Normalized children (product_variants, sale_items, sale_payments,
//    purchase_order_items, distribution_order_items) are embedded as
//    arrays in the sync row, matching the Dexie shapes.
//  - Fields the backend does not model (e.g. products.warehouse_stocks,
//    sale item cost_rate) ride along via passthrough: the engine merges
//    mapped fields over the last-synced sync row, so unknown fields are
//    preserved, never dropped. Dexie stores whole objects, so extra
//    backend fields in a sync row are equally harmless on the web side.
//
// Pure functions only — the engine (cloudSync.js) owns all I/O.

export const SYNC_TABLE_SPECS = [
  {
    syncKey: 'products',
    table: 'products',
    fields: [
      'name', 'name_ur', 'sku', 'barcode', 'category', 'unit', 'purchase_rate',
      'sale_rate', 'wholesale_rate', 'distributor_rate', 'wholesale_min_qty',
      'mrp', 'stock_qty', 'min_stock', 'is_active', 'tax_rate', 'image_url',
      'generic_name', 'batch_no', 'expiry_date', 'rack_location', 'pack',
      'attributes', 'track_serial', 'warranty_months', 'is_service', 'created_at',
    ],
    children: {
      variants: {
        table: 'product_variants',
        fk: 'product_id',
        fields: ['variant_name', 'price', 'wholesale_price', 'stock_qty', 'barcode'],
        // Dexie variant extras (size/color/sku) ride along via passthrough.
      },
    },
    adoptBy: ['barcode', 'sku'],
    stockField: 'stock_qty',
  },
  {
    syncKey: 'categories',
    table: 'categories',
    identity: 'name',
    fields: ['name', 'name_ur', 'icon', 'pack', 'sort_order', 'is_active', 'created_at'],
  },
  {
    syncKey: 'customers',
    table: 'customers',
    fields: ['name', 'phone', 'address', 'credit_limit', 'balance', 'loyalty_points', 'price_tier', 'is_active', 'created_at'],
    adoptBy: ['phone'],
  },
  {
    syncKey: 'customer_ledger',
    table: 'customer_ledger',
    fields: ['date', 'ref', 'debit', 'credit', 'note', 'method', 'proof_url', 'proof_type', 'created_at'],
    fks: { customer_id: 'customers' },
  },
  {
    syncKey: 'suppliers',
    table: 'suppliers',
    fields: ['name', 'phone', 'address', 'balance', 'is_active', 'created_at'],
    adoptBy: ['phone'],
  },
  {
    syncKey: 'supplier_payments',
    table: 'supplier_payments',
    fields: ['amount', 'date', 'note', 'created_at'],
    fks: { supplier_id: 'suppliers' },
  },
  {
    syncKey: 'supplier_schedules',
    table: 'supplier_schedules',
    fields: ['due_date', 'amount', 'note', 'status', 'paid_at', 'created_at'],
    fks: { supplier_id: 'suppliers', supplier_payment_id: 'supplier_payments', created_by: 'users' },
  },
  {
    syncKey: 'purchase_orders',
    table: 'purchase_orders',
    fields: ['po_no', 'status', 'expected_date', 'subtotal', 'created_at'],
    fks: { supplier_id: 'suppliers', created_by: 'users' },
    children: {
      items: {
        table: 'purchase_order_items',
        fk: 'po_id',
        fields: ['qty', 'rate', 'received_qty', 'total'],
        fks: { product_id: 'products' },
      },
    },
  },
  {
    syncKey: 'expenses',
    table: 'expenses',
    fields: ['date', 'category', 'amount', 'note', 'created_at'],
    fks: { by_user: 'users' },
  },
  {
    syncKey: 'sales_cache',
    table: 'sales',
    fields: [
      'invoice_no', 'customer_name', 'subtotal', 'discount', 'tax', 'total',
      'payment_method', 'tendered', 'change', 'paid_amount', 'due_amount',
      'due_date', 'loyalty_discount', 'loyalty_points_redeemed',
      'loyalty_points_earned', 'returned_total', 'return_status', 'voided',
      'created_at',
    ],
    fks: { customer_id: 'customers', cashier_id: 'users' },
    children: {
      items: {
        table: 'sale_items',
        fk: 'sale_id',
        fields: ['qty', 'rate', 'total', 'unit_multiplier', 'serial_no', 'returned_qty'],
        fks: { product_id: 'products', variant_id: 'product_variants' },
      },
      payments: {
        table: 'sale_payments',
        fk: 'sale_id',
        fields: ['method', 'amount', 'created_at'],
      },
    },
    money: true,
  },
  {
    syncKey: 'sales_returns',
    table: 'sales_returns',
    fields: [
      'return_no', 'invoice_no', 'customer_name', 'items', 'refund_total',
      'khata_part', 'cash_part', 'loyalty_deducted', 'loyalty_restored',
      'refund_method', 'reason', 'created_at',
    ],
    fks: { sale_id: 'sales', customer_id: 'customers' },
  },
  {
    syncKey: 'users',
    table: 'users',
    // Credentials never cross in backend form: bcrypt hashes stay local.
    // The SaaS-compatible SHA-256 hashes live in *_v2 columns and are the
    // only credential material that syncs (as pin_hash / password_hash /
    // password_salt, the Dexie field names).
    fields: ['username', 'role', 'phone', 'assigned_route', 'vehicle_no', 'vehicle_type', 'is_active', 'created_at'],
    adoptBy: ['username'],
    credentials: true,
  },
  {
    syncKey: 'employees',
    table: 'employees',
    fields: ['name', 'role', 'branch', 'phone', 'salary', 'is_active', 'created_at'],
  },
  {
    syncKey: 'attendance',
    table: 'attendance',
    fields: ['date', 'status'],
    fks: { employee_id: 'employees' },
  },
  {
    syncKey: 'payroll',
    table: 'payroll',
    fields: ['month', 'basic', 'deductions', 'net', 'paid', 'created_at'],
    fks: { employee_id: 'employees' },
  },
  {
    syncKey: 'appointments',
    table: 'appointments',
    fields: ['date', 'time', 'service', 'customer_name', 'phone', 'status', 'price', 'duration_min', 'commission_pct', 'walkin', 'completed_at', 'created_at'],
    fks: { staff_id: 'employees' },
  },
  {
    syncKey: 'loyalty_transactions',
    table: 'loyalty_transactions',
    fields: ['type', 'points', 'balance_after', 'invoice_no', 'note', 'expires_at', 'created_at'],
    fks: { customer_id: 'customers', sale_id: 'sales', created_by: 'users' },
  },
  {
    syncKey: 'shifts',
    table: 'shifts',
    fields: ['counter_name', 'cashier_name', 'started_at', 'ended_at', 'opening_cash', 'closing_cash', 'expected_cash', 'difference', 'sales_count', 'total_sales', 'cash_sales', 'handover_to', 'note', 'status', 'created_at'],
    fks: { cashier_id: 'users' },
  },
  {
    syncKey: 'price_history',
    table: 'price_history',
    fields: ['field', 'old_value', 'new_value', 'changed_by_name', 'created_at'],
    fks: { product_id: 'products', changed_by: 'users' },
  },
  {
    syncKey: 'imei_serials',
    table: 'imei_serials',
    fields: ['serial_no', 'status', 'warranty_months', 'warehouse_id', 'invoice_no', 'customer_name', 'sold_at', 'created_at'],
    fks: { product_id: 'products' },
    adoptBy: ['serial_no'],
  },
  {
    syncKey: 'day_closes',
    table: 'day_closes',
    identity: 'date',
    fields: ['date', 'expected_cash', 'counted_cash', 'difference', 'created_at'],
    fks: { closed_by: 'users' },
  },
  {
    syncKey: 'distribution_orders',
    table: 'distribution_orders',
    fields: ['order_no', 'booker_name', 'booker_phone', 'shop_name', 'shopkeeper_name', 'phone', 'address', 'route_area', 'company_brand', 'subtotal', 'discount', 'scheme_discount', 'tax', 'total', 'payment_type', 'credit_days', 'delivery_date', 'status', 'delivery_van', 'driver_name', 'driver_phone', 'challan_no', 'booking_notes', 'delivered_at', 'paid_amount', 'created_at'],
    fks: { booker_id: 'employees', customer_id: 'customers' },
    children: {
      items: {
        table: 'distribution_order_items',
        fk: 'order_id',
        fields: ['product_name', 'product_name_ur', 'company_brand', 'pack_type', 'pack_size', 'qty_cartons', 'qty_pieces', 'total_units', 'unit_tp', 'mrp', 'discount_percent', 'scheme_free_units', 'line_total', 'notes'],
        fks: { product_id: 'products' },
      },
    },
    // distribution_orders carries many pack-specific columns; unknown
    // columns are picked up dynamically by the engine's column probe so
    // this list only names the guaranteed core.
    dynamicFields: true,
  },
];

export const SPEC_BY_SYNC_KEY = Object.fromEntries(SYNC_TABLE_SPECS.map((s) => [s.syncKey, s]));
export const SPEC_BY_TABLE = Object.fromEntries(SYNC_TABLE_SPECS.map((s) => [s.table, s]));

// Tables the SaaS frontend syncs that have no installer-backend table.
// They stay SaaS-only (the installer neither stores nor pushes them, and
// pull ignores them) — documented limitation, not data loss: the cloud
// snapshot keeps them untouched because the engine merges its push over
// the last pulled cloud tables instead of replacing the whole payload.
export const SAAS_ONLY_SYNC_KEYS = [
  'distribution_bookers', 'distribution_routes', 'distribution_trips',
  'warehouses', 'stock_transfers', 'chakki_runs',
];

// Settings keys that must never sync (mirrors frontend SECRET_SETTING_RE
// plus the cloud-sync config itself).
export const SECRET_SETTING_RE = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|license_key|_pin$|pin_hash|credential)/i;
export function isSyncableSettingKey(key) {
  const k = String(key || '');
  if (!k) return false;
  if (k.startsWith('cloud_sync_') || k.startsWith('cloud_')) return false;
  return !SECRET_SETTING_RE.test(k);
}

export function toIso(v) {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) return v.toISOString();
  return v;
}

export function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

// Stable JSON (sorted keys) so row hashes are order-independent.
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

import crypto from 'node:crypto';
export function rowHash(syncRow) {
  return crypto.createHash('sha256').update(stableStringify(syncRow)).digest('hex');
}

export function tsOf(row) {
  const t = new Date(row?.updated_at || row?.created_at || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

// Backend row (+children rows) -> sync row. idMaps: { table: Map(intId -> syncId) }.
export function toSyncRow(spec, row, idMaps, children = {}) {
  const out = {};
  for (const f of spec.fields) {
    if (row[f] !== undefined) out[f] = toIso(row[f]);
  }
  for (const [col, refTable] of Object.entries(spec.fks || {})) {
    const v = row[col];
    out[col] = v === null || v === undefined ? null : (idMaps[refTable]?.get(Number(v)) ?? null);
  }
  if (spec.children) {
    for (const [key, cspec] of Object.entries(spec.children)) {
      const kids = children[key] || [];
      out[key] = kids.map((k) => childToSync(cspec, k, idMaps));
    }
  }
  if (spec.credentials) {
    out.pin_hash = row.pin_hash_v2 || null;
    out.password_hash = row.password_hash_v2 || null;
    out.password_salt = row.password_salt_v2 || null;
    out.has_pin = Boolean(row.pin_hash_v2 || row.pin_hash);
  }
  out.id = spec.identity ? String(row[spec.identity]) : row.sync_id;
  if (row.client_uuid) out.client_uuid = row.client_uuid;
  out.updated_at = toIso(row.updated_at || row.created_at) || null;
  if (!out.created_at && row.created_at) out.created_at = toIso(row.created_at);
  return out;
}

export function childToSync(cspec, row, idMaps) {
  const out = {};
  for (const f of cspec.fields) {
    if (row[f] !== undefined) out[f] = toIso(row[f]);
  }
  for (const [col, refTable] of Object.entries(cspec.fks || {})) {
    const v = row[col];
    out[col] = v === null || v === undefined ? null : (idMaps[refTable]?.get(Number(v)) ?? null);
  }
  if (row.sync_id) out.id = row.sync_id;
  return out;
}

// Sync row -> backend column values (without id/tenant_id/sync_id handling,
// which the engine owns). revMaps: { table: Map(syncId -> intId) }.
export function fromSyncRow(spec, srow, revMaps) {
  const cols = {};
  for (const f of spec.fields) {
    if (srow[f] !== undefined) cols[f] = srow[f];
  }
  for (const [col, refTable] of Object.entries(spec.fks || {})) {
    const v = srow[col];
    cols[col] = v === null || v === undefined ? null : (revMaps[refTable]?.get(String(v)) ?? null);
  }
  if (spec.credentials) {
    cols.pin_hash_v2 = srow.pin_hash || null;
    cols.password_hash_v2 = srow.password_hash || null;
    cols.password_salt_v2 = srow.password_salt || null;
  }
  return cols;
}

export function childFromSync(cspec, srow, revMaps) {
  const cols = {};
  for (const f of cspec.fields) {
    if (srow[f] !== undefined) cols[f] = srow[f];
  }
  for (const [col, refTable] of Object.entries(cspec.fks || {})) {
    const v = srow[col];
    cols[col] = v === null || v === undefined ? null : (revMaps[refTable]?.get(String(v)) ?? null);
  }
  return cols;
}

// Merge mapped fields over the last-synced sync row so fields this side
// does not model (passthrough) survive. Mapped fields always win; child
// arrays merge per-child by id (mapped child wins, passthrough fields on
// the child survive).
export function mergePassthrough(spec, mapped, base) {
  if (!base || typeof base !== 'object') return mapped;
  const out = { ...base, ...mapped };
  if (spec.children) {
    for (const key of Object.keys(spec.children)) {
      const baseKids = Array.isArray(base[key]) ? base[key] : [];
      const mappedKids = Array.isArray(mapped[key]) ? mapped[key] : [];
      const byKey = new Map(baseKids.map((k) => [childKey(k), k]));
      out[key] = mappedKids.map((k) => {
        const b = byKey.get(childKey(k));
        return b ? { ...b, ...k } : k;
      });
    }
  }
  return out;
}

export function childKey(k) {
  if (!k || typeof k !== 'object') return '';
  if (k.id) return `id:${k.id}`;
  return `p:${k.product_id || ''}|v:${k.variant_id || ''}|s:${k.serial_no || ''}|m:${k.method || ''}|a:${k.amount ?? ''}`;
}

// Money-safe sale merge. Inputs: local sync row, remote sync row, base
// (last synced) sync row. Returns the winning merged sync row.
// Rules (never resurrect money state):
//  - voided on either side -> voided (terminal).
//  - returned_total -> max of both; return_status from the max side.
//  - payments -> union (multiset by method|amount|created_at-day);
//    paid_amount recomputed from the union when it grows.
//  - everything else -> last-write-wins by updated_at.
export function mergeSaleRows(local, remote, base) {
  const winner = tsOf(remote) > tsOf(local) ? remote : local;
  const loser = winner === remote ? local : remote;
  const out = { ...loser, ...winner };
  out.voided = Boolean(local.voided || remote.voided);
  const lRet = num(local.returned_total);
  const rRet = num(remote.returned_total);
  out.returned_total = Math.max(lRet, rRet);
  out.return_status = rRet >= lRet ? (remote.return_status ?? out.return_status) : (local.return_status ?? out.return_status);
  // Items: take the winner's, but returned_qty per line is max-merged so
  // a return recorded on either side is never un-recorded.
  const loserItems = new Map((loser.items || []).map((i) => [childKey(i), i]));
  out.items = (winner.items || []).map((i) => {
    const li = loserItems.get(childKey(i));
    if (!li) return i;
    return { ...i, returned_qty: Math.max(num(i.returned_qty), num(li.returned_qty)) };
  });
  // Payments union.
  const payKey = (p) => `${p.method || ''}|${num(p.amount)}|${String(p.created_at || '').slice(0, 10)}|${p.id || ''}`;
  const seen = new Map();
  for (const p of [...(local.payments || []), ...(remote.payments || [])]) {
    const k = p.id ? `id:${p.id}` : payKey(p);
    if (!seen.has(k)) seen.set(k, p);
  }
  const union = [...seen.values()];
  const paidOf = (ps) => round2((ps || []).filter((p) => String(p.method || '').toLowerCase() !== 'credit').reduce((s, p) => s + num(p.amount), 0));
  const unionPaid = paidOf(union);
  const winnerPaid = paidOf(winner.payments);
  if (union.length && Math.abs(unionPaid - winnerPaid) > 0.001) {
    out.payments = union;
    out.paid_amount = unionPaid;
    out.due_amount = round2(Math.max(0, num(out.total) - unionPaid));
  }
  return out;
}

// Stock delta merge for products: when both sides changed stock since
// base, apply both deltas (local + remote - base) instead of letting
// last-write-wins resurrect sold stock.
export function mergeStockQty(local, remote, base) {
  const l = num(local?.stock_qty);
  const r = num(remote?.stock_qty);
  const b = num(base?.stock_qty);
  return round2(l + (r - b));
}
