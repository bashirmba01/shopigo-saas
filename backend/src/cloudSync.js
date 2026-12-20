// Installer -> cloud sync engine.
//
// Keeps an installer box (local PostgreSQL) and the tenant's cloud data
// set (shopigo_sync_store via /api/shopigo/sync*) converged so the PC
// installer, the mobile link and the web SaaS all show ONE data set.
//
// Model: the cloud store holds whole-table JSON snapshots (the SaaS web
// app pushes its full Dexie tables). This engine therefore syncs in
// cycles of pull -> 3-way merge -> push:
//
//  - Base state: cloud_sync_state keeps, per row, the hash + full sync
//    row as of the last successful sync. Comparing local vs base vs
//    cloud tells us who changed what — including deletions (a row in
//    base but absent from cloud was deleted remotely; absent locally
//    was deleted here). Deletions only apply when the surviving side is
//    unchanged since base, so a delete never eats a concurrent edit.
//  - Conflicts (both sides changed): last-write-wins by updated_at,
//    with money-safe exceptions — sales merge via mergeSaleRows (void
//    is terminal, returned_total never decreases, payments union), and
//    product stock merges by delta so concurrent sales on both sides
//    both deduct.
//  - Push sends the merged tables (plus SaaS-only tables carried
//    through untouched from the pull, so installer pushes can never
//    wipe distribution/chakki data it does not model).
//  - Local operations never block on the cloud: cycles run in the
//    background, failures keep base state intact and retry with
//    backoff. The dirty set is derived by hashing (no write-path
//    hooks), so pending changes survive restarts by construction.
//
// Remote sales are applied with stock effects (decrement products /
// variants / FEFO batches, tolerant of divergence: stock may go
// negative rather than losing a sale the cloud already recorded).
// Khata and loyalty effects arrive as their own synced tables
// (customer_ledger, loyalty_transactions); customer balances are
// recomputed from the ledger after ledger applies so the two never
// drift apart.
import crypto from 'node:crypto';
import { query as defaultQuery, getClient } from './db.js';
import {
  SYNC_TABLE_SPECS, SPEC_BY_SYNC_KEY, SAAS_ONLY_SYNC_KEYS,
  toSyncRow, fromSyncRow, childFromSync, mergePassthrough, mergeSaleRows,
  mergeStockQty, rowHash, tsOf, num, round2, isSyncableSettingKey, childKey,
} from './cloudSyncMapping.js';

export const DEFAULT_CLOUD_BASE = 'https://api.mbasofthub.com';

const SYNCED_TABLES = SYNC_TABLE_SPECS.map((s) => s.table);
const CHILD_TABLES = [...new Set(SYNC_TABLE_SPECS.flatMap((s) => Object.values(s.children || {}).map((c) => c.table)))];

// ---------------------------------------------------------------- schema
export async function initCloudSyncSchema(q = defaultQuery) {
  await q(`
    CREATE TABLE IF NOT EXISTS cloud_sync_state (
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      table_key TEXT NOT NULL,
      sync_id TEXT NOT NULL,
      row_hash TEXT NOT NULL,
      sync_row JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, table_key, sync_id)
    )`);
  // SaaS-compatible credential hashes (SHA-256 formats from
  // frontend/src/utils/userPin.js) so PINs/passwords set on either
  // surface verify on both. bcrypt columns remain the local primary.
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash_v2 TEXT');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash_v2 TEXT');
  await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_salt_v2 TEXT');
  await q(`
    CREATE OR REPLACE FUNCTION cloud_sync_touch() RETURNS trigger AS $$
    BEGIN
      IF TG_OP = 'INSERT' THEN
        IF NEW.sync_id IS NULL THEN
          NEW.sync_id := 'inst_' || gen_random_uuid()::text;
        END IF;
        IF NEW.updated_at IS NULL THEN NEW.updated_at := now(); END IF;
        RETURN NEW;
      END IF;
      -- The sync engine applies remote rows inside a transaction that
      -- sets app.sync_apply=1 and writes updated_at itself (the remote
      -- clock); the trigger must not overwrite it or every applied row
      -- would look locally-edited forever.
      IF coalesce(current_setting('app.sync_apply', true), '') <> '1' THEN
        NEW.updated_at := now();
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`);
  for (const table of [...SYNCED_TABLES, ...CHILD_TABLES]) {
    await q(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS sync_id TEXT`);
    await q(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ`);
    await q(`UPDATE ${table} SET sync_id = 'inst_' || gen_random_uuid()::text WHERE sync_id IS NULL`);
    await q(`UPDATE ${table} SET updated_at = COALESCE(created_at, now()) WHERE updated_at IS NULL`).catch(async () => {
      await q(`UPDATE ${table} SET updated_at = now() WHERE updated_at IS NULL`);
    });
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS uq_${table}_tenant_sync ON ${table}(tenant_id, sync_id) WHERE sync_id IS NOT NULL`);
    await q(`DROP TRIGGER IF EXISTS trg_${table}_cloud_sync ON ${table}`);
    await q(`CREATE TRIGGER trg_${table}_cloud_sync BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION cloud_sync_touch()`);
  }
  // Identity tables: sync_id mirrors the natural key.
  await q(`UPDATE categories SET sync_id = name WHERE sync_id IS NULL OR sync_id LIKE 'inst_%'`);
  await q(`UPDATE day_closes SET sync_id = date WHERE sync_id IS NULL OR sync_id LIKE 'inst_%'`);
}

// ---------------------------------------------------------------- config
const CONFIG_KEYS = {
  enabled: 'cloud_sync_enabled',
  domain: 'cloud_sync_domain',
  licenseKey: 'cloud_sync_license_key',
  base: 'cloud_sync_base',
  lastSyncAt: 'cloud_sync_last_at',
  lastError: 'cloud_sync_last_error',
  lastSummary: 'cloud_sync_last_summary',
};

export async function getCloudSyncConfig(q, tenantId) {
  const r = await q('SELECT key, value FROM settings WHERE tenant_id = $1 AND key LIKE $2', [tenantId, 'cloud_sync_%']);
  const m = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  return {
    enabled: m[CONFIG_KEYS.enabled] === 'true',
    domain: (m[CONFIG_KEYS.domain] || '').trim().toLowerCase(),
    licenseKey: m[CONFIG_KEYS.licenseKey] || '',
    base: (m[CONFIG_KEYS.base] || DEFAULT_CLOUD_BASE).replace(/\/+$/, ''),
    lastSyncAt: m[CONFIG_KEYS.lastSyncAt] || null,
    lastError: m[CONFIG_KEYS.lastError] || null,
    lastSummary: m[CONFIG_KEYS.lastSummary] ? safeJson(m[CONFIG_KEYS.lastSummary]) : null,
  };
}

async function setSetting(q, tenantId, key, value) {
  await q(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [tenantId, key, value === null || value === undefined ? null : String(value)]
  );
}

export async function saveCloudSyncConfig(q, tenantId, patch, fetchImpl = fetch) {
  const cur = await getCloudSyncConfig(q, tenantId);
  const next = { ...cur, ...patch };
  if (patch.licenseKey === undefined) next.licenseKey = cur.licenseKey;
  if (next.enabled) {
    if (!next.domain) throw httpError(400, 'Cloud tenant domain is required to enable sync');
    if (!next.licenseKey) throw httpError(400, 'Cloud license key is required to enable sync');
    // Verify credentials before enabling: a bad license must never
    // flip the switch and then fail silently in the background.
    const auth = await fetchTenantToken(next, fetchImpl);
    if (!auth.ok) throw httpError(400, `Cloud sign-in failed: ${auth.error}`);
  }
  await setSetting(q, tenantId, CONFIG_KEYS.enabled, next.enabled ? 'true' : 'false');
  await setSetting(q, tenantId, CONFIG_KEYS.domain, next.domain || '');
  if (patch.licenseKey !== undefined && patch.licenseKey !== '') {
    await setSetting(q, tenantId, CONFIG_KEYS.licenseKey, patch.licenseKey);
  }
  if (patch.base !== undefined) await setSetting(q, tenantId, CONFIG_KEYS.base, next.base);
  return getCloudSyncConfig(q, tenantId);
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return null; }
}

// ---------------------------------------------------------------- auth
async function fetchTenantToken(cfg, fetchImpl) {
  try {
    const res = await fetchImpl(`${cfg.base}/api/saas/tenant-token/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.licenseKey}` },
      body: JSON.stringify({ domain: cfg.domain }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.tenantToken) return { ok: true, token: data.tenantToken };
    return { ok: false, status: res.status, error: data?.error || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err.message || 'network error' };
  }
}

// ---------------------------------------------------------------- engine
export class CloudSyncEngine {
  constructor({ query = defaultQuery, getClientFn = getClient, fetchImpl = fetch, log = console } = {}) {
    this.q = query;
    this.getClient = getClientFn;
    this.fetch = fetchImpl;
    this.log = log;
    this.tokens = new Map(); // tenantId -> { token, at }
    this.running = new Set();
    this.timer = null;
    this.failStreak = new Map();
  }

  async tokenFor(tenantId, cfg, force = false) {
    const cached = this.tokens.get(tenantId);
    if (!force && cached && Date.now() - cached.at < 12 * 60 * 60 * 1000) return cached.token;
    const auth = await fetchTenantToken(cfg, this.fetch);
    if (!auth.ok) throw httpError(auth.status || 502, `Cloud sign-in failed: ${auth.error}`);
    this.tokens.set(tenantId, { token: auth.token, at: Date.now() });
    return auth.token;
  }

  async cloudFetch(tenantId, cfg, path, opts = {}) {
    let token = await this.tokenFor(tenantId, cfg);
    const attempt = (tok) => this.fetch(`${cfg.base}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'x-tenant-domain': cfg.domain, ...(opts.headers || {}) },
    });
    let res = await attempt(token);
    if (res.status === 401) {
      token = await this.tokenFor(tenantId, cfg, true);
      res = await attempt(token);
    }
    return res;
  }

  // Load every synced backend table for the tenant as sync rows.
  async loadLocal(tenantId) {
    const raw = {};
    for (const spec of SYNC_TABLE_SPECS) {
      const r = await this.q(`SELECT * FROM ${spec.table} WHERE tenant_id = $1`, [tenantId]);
      raw[spec.table] = r.rows;
      for (const cspec of Object.values(spec.children || {})) {
        if (!raw[cspec.table]) {
          const cr = await this.q(`SELECT * FROM ${cspec.table} WHERE tenant_id = $1`, [tenantId]);
          raw[cspec.table] = cr.rows;
        }
      }
    }
    // id maps int -> sync_id per table (children included for FK refs).
    const idMaps = {};
    for (const [table, rows] of Object.entries(raw)) {
      idMaps[table] = new Map(rows.map((r) => [Number(r.id), r.sync_id]));
    }
    const tables = {};
    for (const spec of SYNC_TABLE_SPECS) {
      const childrenByParent = {};
      for (const [key, cspec] of Object.entries(spec.children || {})) {
        childrenByParent[key] = groupBy(raw[cspec.table] || [], cspec.fk);
      }
      tables[spec.syncKey] = raw[spec.table].map((row) => {
        const kids = {};
        for (const key of Object.keys(spec.children || {})) {
          kids[key] = childrenByParent[key].get(Number(row.id)) || [];
        }
        return toSyncRow(spec, row, idMaps, kids);
      });
    }
    // Settings as a per-key pseudo-table for uniform merging.
    const sr = await this.q('SELECT key, value FROM settings WHERE tenant_id = $1', [tenantId]);
    tables.settings = {};
    for (const row of sr.rows) {
      if (isSyncableSettingKey(row.key)) tables.settings[row.key] = parseSettingValue(row.value);
    }
    return { tables, raw };
  }

  async loadState(tenantId) {
    const r = await this.q('SELECT table_key, sync_id, row_hash, sync_row FROM cloud_sync_state WHERE tenant_id = $1', [tenantId]);
    const state = {};
    for (const row of r.rows) {
      if (!state[row.table_key]) state[row.table_key] = new Map();
      state[row.table_key].set(row.sync_id, { hash: row.row_hash, row: row.sync_row });
    }
    return state;
  }

  async pullCloud(tenantId, cfg) {
    const res = await this.cloudFetch(tenantId, cfg, `/api/shopigo/sync?tenant_id=${encodeURIComponent(cfg.domain)}`);
    if (!res.ok) throw httpError(res.status, `Cloud pull failed (HTTP ${res.status})`);
    const data = await res.json();
    return data?.tables && typeof data.tables === 'object' ? data.tables : {};
  }

  // One full cycle for a tenant. Returns a summary; never throws for
  // cloud-side failures (records lastError instead).
  async runCycle(tenantId, { force = false } = {}) {
    if (this.running.has(tenantId)) return { skipped: 'already-running' };
    this.running.add(tenantId);
    try {
      const cfg = await getCloudSyncConfig(this.q, tenantId);
      if (!cfg.enabled && !force) return { skipped: 'disabled' };
      if (!cfg.domain || !cfg.licenseKey) return { skipped: 'not-configured' };
      const summary = { pulled: 0, pushed: 0, deleted: 0, conflicts: 0, tables: {} };
      const cloudTables = await this.pullCloud(tenantId, cfg);
      const state = await this.loadState(tenantId);
      let { tables: localTables } = await this.loadLocal(tenantId);

      // Adopt natural-key matches (first-sync bootstrap) before merging:
      // a cloud product whose barcode matches a local product IS that
      // product — re-key the local row instead of duplicating it.
      await this.adoptNaturalKeys(tenantId, cloudTables, localTables);
      ({ tables: localTables } = await this.loadLocal(tenantId));

      const mergedTables = {};
      const applyOps = []; // {spec, action, syncRow}
      for (const spec of SYNC_TABLE_SPECS) {
        const local = indexById(localTables[spec.syncKey] || []);
        const remote = indexById(asRowArray(cloudTables[spec.syncKey]));
        const base = state[spec.syncKey] || new Map();
        const merged = new Map();
        const ids = new Set([...local.keys(), ...remote.keys(), ...base.keys()]);
        for (const id of ids) {
          const l = local.get(id);
          const r = remote.get(id);
          const b = base.get(id);
          const baseRow = b?.row || null;
          // Passthrough-merged local view (unknown cloud fields survive).
          const lView = l ? mergePassthrough(spec, l, baseRow) : null;
          const lChanged = lView ? (!b || rowHash(lView) !== b.hash) : false;
          const rChanged = r ? (!b || rowHash(r) !== b.hash) : false;
          if (lView && r) {
            if (!lChanged && !rChanged) { merged.set(id, lView); continue; }
            if (!lChanged) { merged.set(id, r); applyOps.push({ spec, action: 'upsert', syncRow: r }); summary.pulled++; continue; }
            if (!rChanged) { merged.set(id, lView); continue; }
            // Both changed: conflict.
            summary.conflicts++;
            let win;
            if (spec.money) win = mergeSaleRows(lView, r, baseRow);
            else if (spec.stockField) {
              win = tsOf(r) > tsOf(lView) ? { ...r } : { ...lView };
              win.stock_qty = mergeStockQty(lView, r, baseRow);
              win.variants = mergeVariantStock(lView.variants, r.variants, baseRow?.variants, win === r ? r : lView);
            } else win = tsOf(r) > tsOf(lView) ? r : lView;
            if (spec.credentials) {
              // Never wipe a credential with null when the base never
              // had one on the winning side (pre-v2 local user vs a
              // SaaS-set PIN). A deliberate clear (base had it, winner
              // nulled it) is respected.
              const other = win === r ? lView : r;
              win = { ...win };
              for (const f of ['pin_hash', 'password_hash', 'password_salt']) {
                if (!win[f] && !baseRow?.[f] && other[f]) win[f] = other[f];
              }
              win.has_pin = Boolean(win.pin_hash);
            }
            merged.set(id, win);
            if (win === r || rowHash(win) !== rowHash(lView)) applyOps.push({ spec, action: 'upsert', syncRow: win });
          } else if (lView && !r) {
            if (b && !lChanged) {
              // Deleted remotely, untouched locally -> delete locally.
              applyOps.push({ spec, action: 'delete', syncRow: lView });
              summary.deleted++;
            } else {
              merged.set(id, lView); // new locally or locally edited: keep + push
            }
          } else if (!lView && r) {
            if (b && !rChanged) {
              // Deleted locally, untouched remotely -> stays deleted (push omits it).
              summary.deleted++;
            } else {
              merged.set(id, r);
              applyOps.push({ spec, action: 'upsert', syncRow: r });
              summary.pulled++;
            }
          }
          // (!l && !r && b): deleted on both sides — nothing to do.
        }
        mergedTables[spec.syncKey] = [...merged.values()];
        summary.tables[spec.syncKey] = mergedTables[spec.syncKey].length;
      }

      // Settings merge (per key; local dirty wins — a key whose local
      // value differs from base is a local edit not yet pushed).
      mergedTables.settings = mergeSettings(localTables.settings || {}, cloudTables.settings || {}, state.settings || new Map());
      const settingsApply = diffSettings(localTables.settings || {}, mergedTables.settings);

      // Apply remote changes locally (single transaction).
      if (applyOps.length || settingsApply.length) {
        await this.applyOps(tenantId, applyOps, settingsApply);
      }

      // Push merged snapshot. SaaS-only tables ride through untouched.
      const pushTables = { ...mergedTables };
      for (const key of SAAS_ONLY_SYNC_KEYS) {
        if (cloudTables[key] !== undefined) pushTables[key] = cloudTables[key];
      }
      // Any other cloud table keys we do not model: carry through too.
      for (const [k, v] of Object.entries(cloudTables)) {
        if (!(k in pushTables)) pushTables[k] = v;
      }
      const pushRes = await this.cloudFetch(tenantId, cfg, '/api/shopigo/sync-batch', {
        method: 'POST',
        body: JSON.stringify({
          tenant_id: cfg.domain,
          tables: pushTables,
          products: pushTables.products || [],
          sales: pushTables.sales_cache || [],
        }),
      });
      if (!pushRes.ok) throw httpError(pushRes.status, `Cloud push failed (HTTP ${pushRes.status})`);
      summary.pushed = Object.values(mergedTables).reduce((s, t) => s + (Array.isArray(t) ? t.length : Object.keys(t || {}).length), 0);

      // Persist new base state from what we pushed.
      await this.saveState(tenantId, mergedTables);
      await setSetting(this.q, tenantId, CONFIG_KEYS.lastSyncAt, new Date().toISOString());
      await setSetting(this.q, tenantId, CONFIG_KEYS.lastError, '');
      await setSetting(this.q, tenantId, CONFIG_KEYS.lastSummary, JSON.stringify(summary));
      this.failStreak.set(tenantId, 0);
      return { ok: true, summary };
    } catch (err) {
      const streak = (this.failStreak.get(tenantId) || 0) + 1;
      this.failStreak.set(tenantId, streak);
      await setSetting(this.q, tenantId, CONFIG_KEYS.lastError, String(err.message || err).slice(0, 500)).catch(() => {});
      this.log.error?.(`[cloud-sync] tenant ${tenantId} cycle failed:`, err.message);
      return { ok: false, error: err.message, streak };
    } finally {
      this.running.delete(tenantId);
    }
  }

  async saveState(tenantId, mergedTables) {
    const client = await this.getClient();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM cloud_sync_state WHERE tenant_id = $1', [tenantId]);
      for (const spec of SYNC_TABLE_SPECS) {
        for (const row of mergedTables[spec.syncKey] || []) {
          await client.query(
            'INSERT INTO cloud_sync_state (tenant_id, table_key, sync_id, row_hash, sync_row) VALUES ($1,$2,$3,$4,$5::jsonb)',
            [tenantId, spec.syncKey, String(row.id), rowHash(row), JSON.stringify(row)]
          );
        }
      }
      for (const [key, value] of Object.entries(mergedTables.settings || {})) {
        const row = { id: key, key, value };
        await client.query(
          'INSERT INTO cloud_sync_state (tenant_id, table_key, sync_id, row_hash, sync_row) VALUES ($1,$2,$3,$4,$5::jsonb)',
          [tenantId, 'settings', key, rowHash(row), JSON.stringify(row)]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async adoptNaturalKeys(tenantId, cloudTables, localTables) {
    for (const spec of SYNC_TABLE_SPECS) {
      if (!spec.adoptBy?.length) continue;
      const remote = asRowArray(cloudTables[spec.syncKey]);
      const local = localTables[spec.syncKey] || [];
      const localIds = new Set(local.map((r) => String(r.id)));
      for (const r of remote) {
        if (localIds.has(String(r.id))) continue;
        for (const field of spec.adoptBy) {
          const val = r[field];
          if (val === null || val === undefined || val === '') continue;
          const match = local.find((l) => String(l[field] ?? '') === String(val) && String(l.id) !== String(r.id));
          if (match) {
            await this.q(`UPDATE ${spec.table} SET sync_id = $1 WHERE tenant_id = $2 AND sync_id = $3`, [String(r.id), tenantId, String(match.id)]);
            break;
          }
        }
      }
    }
  }

  // Apply merged remote rows to the backend tables.
  async applyOps(tenantId, ops, settingsApply) {
    const client = await this.getClient();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL app.sync_apply = '1'`);
      // Resolve int ids for FK translation from current DB state.
      const revMaps = await this.buildRevMaps(client, tenantId);
      // Parents before children: order specs so FK targets exist first.
      const ordered = orderOps(ops);
      const ledgerCustomers = new Set();
      for (const op of ordered) {
        const { spec, action, syncRow } = op;
        if (action === 'delete') {
          await this.deleteRow(client, tenantId, spec, syncRow);
          continue;
        }
        if (spec.syncKey === 'sales_cache') {
          await this.applySale(client, tenantId, syncRow, revMaps);
        } else if (spec.syncKey === 'sales_returns') {
          await this.applyReturn(client, tenantId, syncRow, revMaps);
        } else {
          await this.upsertRow(client, tenantId, spec, syncRow, revMaps);
        }
        if (spec.syncKey === 'customer_ledger') {
          const cid = revMaps.customers?.get(String(syncRow.customer_id));
          if (cid) ledgerCustomers.add(cid);
        }
      }
      // Recompute khata balances from the ledger for touched customers
      // so balance can never drift from the synced ledger facts.
      for (const cid of ledgerCustomers) {
        await client.query(
          `UPDATE customers SET balance = COALESCE((SELECT SUM(debit - credit) FROM customer_ledger WHERE tenant_id = $1 AND customer_id = $2), 0)
           WHERE tenant_id = $1 AND id = $2`,
          [tenantId, cid]
        );
      }
      for (const { key, value } of settingsApply) {
        if (value === undefined) {
          await client.query('DELETE FROM settings WHERE tenant_id = $1 AND key = $2', [tenantId, key]);
        } else {
          await client.query(
            `INSERT INTO settings (tenant_id, key, value) VALUES ($1,$2,$3)
             ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
            [tenantId, key, typeof value === 'string' ? value : JSON.stringify(value)]
          );
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async buildRevMaps(client, tenantId) {
    const revMaps = {};
    const tables = [...SYNCED_TABLES, ...CHILD_TABLES];
    for (const table of tables) {
      const r = await client.query(`SELECT id, sync_id FROM ${table} WHERE tenant_id = $1 AND sync_id IS NOT NULL`, [tenantId]);
      revMaps[table] = new Map(r.rows.map((x) => [String(x.sync_id), Number(x.id)]));
    }
    return revMaps;
  }

  async upsertRow(client, tenantId, spec, srow, revMaps) {
    const cols = fromSyncRow(spec, srow, revMaps);
    const syncId = String(srow.id);
    const existingId = revMaps[spec.table]?.get(syncId);
    let rowId;
    if (existingId) {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(cols)) {
        vals.push(v);
        sets.push(`${k} = $${vals.length}`);
      }
      vals.push(srow.updated_at || new Date().toISOString());
      sets.push(`updated_at = $${vals.length}`);
      vals.push(tenantId, existingId);
      await client.query(`UPDATE ${spec.table} SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
      rowId = existingId;
    } else {
      const keys = Object.keys(cols);
      const vals = keys.map((k) => cols[k]);
      // users.password_hash is NOT NULL: pulled users start locked.
      if (spec.table === 'users' && !keys.includes('password_hash')) {
        keys.push('password_hash');
        vals.push('!locked-no-password');
      }
      keys.push('tenant_id', 'sync_id', 'updated_at');
      vals.push(tenantId, syncId, srow.updated_at || srow.created_at || new Date().toISOString());
      const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
      const r = await client.query(`INSERT INTO ${spec.table} (${keys.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
      rowId = Number(r.rows[0].id);
      revMaps[spec.table].set(syncId, rowId);
    }
    // Children: replace wholesale (parent row is the atomic unit).
    for (const [key, cspec] of Object.entries(spec.children || {})) {
      await client.query(`DELETE FROM ${cspec.table} WHERE tenant_id = $1 AND ${cspec.fk} = $2`, [tenantId, rowId]);
      for (const kid of srow[key] || []) {
        const kcols = childFromSync(cspec, kid, revMaps);
        const keys = Object.keys(kcols);
        const vals = keys.map((k) => kcols[k]);
        keys.push('tenant_id', cspec.fk, 'sync_id', 'updated_at');
        vals.push(tenantId, rowId, kid.id ? String(kid.id) : `inst_${crypto.randomUUID()}`, srow.updated_at || new Date().toISOString());
        const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
        const kr = await client.query(`INSERT INTO ${cspec.table} (${keys.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
        if (kid.id) revMaps[cspec.table].set(String(kid.id), Number(kr.rows[0].id));
      }
    }
    return rowId;
  }

  async deleteRow(client, tenantId, spec, srow) {
    const syncId = String(srow.id);
    if (spec.syncKey === 'products') {
      // Products soft-delete (sales history references them).
      await client.query('UPDATE products SET is_active = false WHERE tenant_id = $1 AND sync_id = $2', [tenantId, syncId]);
      return;
    }
    if (spec.syncKey === 'sales_cache') {
      // Sales are never hard-deleted by sync; a remote deletion means void.
      await client.query('UPDATE sales SET voided = true WHERE tenant_id = $1 AND sync_id = $2', [tenantId, syncId]);
      return;
    }
    await client.query(`DELETE FROM ${spec.table} WHERE tenant_id = $1 AND sync_id = $2`, [tenantId, syncId]);
  }

  // Apply a remote sale with stock effects. Existing sale: field merge
  // (money rules already applied to the sync row) + stock delta for
  // void/return transitions. New sale: insert + deduct stock.
  async applySale(client, tenantId, srow, revMaps) {
    const spec = SPEC_BY_SYNC_KEY.sales_cache;
    const syncId = String(srow.id);
    const existingId = revMaps.sales?.get(syncId);
    const cols = fromSyncRow(spec, srow, revMaps);
    // Ensure referenced products exist (placeholder for hard-deleted ones).
    for (const item of srow.items || []) {
      if (item.product_id && !revMaps.products?.has(String(item.product_id))) {
        const pr = await client.query(
          `INSERT INTO products (tenant_id, name, sale_rate, stock_qty, is_active, sync_id, updated_at)
           VALUES ($1,$2,$3,0,false,$4,$5) RETURNING id`,
          [tenantId, item.name || 'Unknown product (synced)', num(item.rate), String(item.product_id), srow.created_at || new Date().toISOString()]
        );
        revMaps.products.set(String(item.product_id), Number(pr.rows[0].id));
      }
    }
    const itemCols = (srow.items || []).map((i) => childFromSync(spec.children.items, i, revMaps));
    if (!existingId) {
      const keys = Object.keys(cols);
      const vals = keys.map((k) => cols[k]);
      keys.push('tenant_id', 'sync_id', 'client_uuid', 'updated_at');
      vals.push(tenantId, syncId, srow.client_uuid || syncId, srow.updated_at || srow.created_at || new Date().toISOString());
      let saleId;
      try {
        const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
        const r = await client.query(`INSERT INTO sales (${keys.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
        saleId = Number(r.rows[0].id);
      } catch (err) {
        if (err.code !== '23505') throw err;
        // Invoice number collision with a different local sale: keep
        // both sales, suffix the synced copy's number locally.
        const invIdx = keys.indexOf('invoice_no');
        vals[invIdx] = `${srow.invoice_no}~${syncId.slice(-6)}`;
        const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
        const r = await client.query(`INSERT INTO sales (${keys.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
        saleId = Number(r.rows[0].id);
      }
      revMaps.sales.set(syncId, saleId);
      await this.insertSaleChildren(client, tenantId, saleId, srow, itemCols, revMaps);
      if (!srow.voided) await this.adjustStock(client, tenantId, itemCols, -1);
      return saleId;
    }
    // Existing sale: detect void transition for stock restore.
    const cur = await client.query('SELECT voided FROM sales WHERE tenant_id = $1 AND id = $2', [tenantId, existingId]);
    const wasVoided = Boolean(cur.rows[0]?.voided);
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(cols)) {
      if (k === 'invoice_no') continue; // invoice numbers are immutable
      vals.push(v);
      sets.push(`${k} = $${vals.length}`);
    }
    vals.push(srow.updated_at || new Date().toISOString());
    sets.push(`updated_at = $${vals.length}`);
    vals.push(tenantId, existingId);
    await client.query(`UPDATE sales SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
    await this.insertSaleChildren(client, tenantId, existingId, srow, itemCols, revMaps, true);
    if (!wasVoided && srow.voided) await this.adjustStock(client, tenantId, itemCols, +1);
    return existingId;
  }

  async insertSaleChildren(client, tenantId, saleId, srow, itemCols, revMaps, replace = false) {
    if (replace) {
      await client.query('DELETE FROM sale_items WHERE tenant_id = $1 AND sale_id = $2', [tenantId, saleId]);
      await client.query('DELETE FROM sale_payments WHERE tenant_id = $1 AND sale_id = $2', [tenantId, saleId]);
    }
    const items = srow.items || [];
    for (let i = 0; i < items.length; i++) {
      const cols = itemCols[i];
      if (!cols.product_id) continue;
      const keys = Object.keys(cols);
      const vals = keys.map((k) => cols[k]);
      keys.push('tenant_id', 'sale_id', 'sync_id', 'updated_at');
      vals.push(tenantId, saleId, items[i].id ? String(items[i].id) : `inst_${crypto.randomUUID()}`, srow.updated_at || new Date().toISOString());
      const ph = keys.map((_, j) => `$${j + 1}`).join(', ');
      await client.query(`INSERT INTO sale_items (${keys.join(', ')}) VALUES (${ph})`, vals);
    }
    for (const p of srow.payments || []) {
      await client.query(
        `INSERT INTO sale_payments (tenant_id, sale_id, method, amount, created_at, sync_id, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [tenantId, saleId, p.method || 'cash', num(p.amount), p.created_at || srow.created_at || new Date().toISOString(),
          p.id ? String(p.id) : `inst_${crypto.randomUUID()}`, srow.updated_at || new Date().toISOString()]
      );
    }
  }

  // direction -1 deducts (sale), +1 restores (void/return). Tolerant:
  // stock may go negative rather than dropping a recorded sale.
  async adjustStock(client, tenantId, itemCols, direction) {
    for (const it of itemCols) {
      if (!it.product_id) continue;
      const units = round2(num(it.qty) * (num(it.unit_multiplier) || 1));
      if (!units) continue;
      const delta = direction * units;
      if (it.variant_id) {
        await client.query('UPDATE product_variants SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [delta, tenantId, it.variant_id]);
        await client.query(
          `UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE tenant_id = $1 AND product_id = $2), 0)
           WHERE tenant_id = $1 AND id = $2`,
          [tenantId, it.product_id]
        );
      } else {
        await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [delta, tenantId, it.product_id]);
        if (direction < 0) {
          // FEFO batch decrement, capped at available (best effort).
          let need = units;
          const br = await client.query(
            `SELECT id, qty FROM product_batches WHERE tenant_id = $1 AND product_id = $2 AND qty > 0
             ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC, id ASC FOR UPDATE`,
            [tenantId, it.product_id]
          );
          for (const b of br.rows) {
            if (need <= 0) break;
            const take = Math.min(need, num(b.qty));
            await client.query('UPDATE product_batches SET qty = qty - $1 WHERE tenant_id = $2 AND id = $3', [take, tenantId, b.id]);
            need -= take;
          }
        }
      }
    }
  }

  async applyReturn(client, tenantId, srow, revMaps) {
    const spec = SPEC_BY_SYNC_KEY.sales_returns;
    const syncId = String(srow.id);
    const existingId = revMaps.sales_returns?.get(syncId);
    const cols = fromSyncRow(spec, srow, revMaps);
    if (cols.items && typeof cols.items !== 'string') cols.items = JSON.stringify(cols.items);
    if (!existingId) {
      const keys = Object.keys(cols);
      const vals = keys.map((k) => cols[k]);
      keys.push('tenant_id', 'sync_id', 'updated_at');
      vals.push(tenantId, syncId, srow.updated_at || srow.created_at || new Date().toISOString());
      const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
      const r = await client.query(`INSERT INTO sales_returns (${keys.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
      revMaps.sales_returns.set(syncId, Number(r.rows[0].id));
      // Restore stock for good-condition returned items.
      const restoreItems = (Array.isArray(srow.items) ? srow.items : [])
        .filter((i) => String(i.condition || 'good').toLowerCase() !== 'damaged')
        .map((i) => ({
          product_id: i.product_id ? revMaps.products?.get(String(i.product_id)) : null,
          variant_id: i.variant_id ? revMaps.product_variants?.get(String(i.variant_id)) : null,
          qty: num(i.qty ?? i.return_qty ?? i.quantity),
          unit_multiplier: num(i.unit_multiplier) || 1,
        }))
        .filter((i) => i.product_id && i.qty > 0);
      await this.adjustStock(client, tenantId, restoreItems, +1);
    }
    // Keep the parent sale's returned totals in step (max wins).
    if (cols.sale_id) {
      await client.query(
        `UPDATE sales SET returned_total = GREATEST(returned_total, $1) WHERE tenant_id = $2 AND id = $3`,
        [num(srow.refund_total) + 0, tenantId, cols.sale_id]
      ).catch(() => {});
      const sum = await client.query(
        'SELECT COALESCE(SUM(refund_total),0) AS s FROM sales_returns WHERE tenant_id = $1 AND sale_id = $2',
        [tenantId, cols.sale_id]
      );
      await client.query('UPDATE sales SET returned_total = $1 WHERE tenant_id = $2 AND id = $3', [num(sum.rows[0].s), tenantId, cols.sale_id]);
    }
  }

  // -------------------------------------------------------------- status
  async status(tenantId) {
    const cfg = await getCloudSyncConfig(this.q, tenantId);
    let pending = 0;
    if (cfg.enabled) {
      try {
        const { tables } = await this.loadLocal(tenantId);
        const state = await this.loadState(tenantId);
        for (const spec of SYNC_TABLE_SPECS) {
          const base = state[spec.syncKey] || new Map();
          const localIds = new Set();
          for (const row of tables[spec.syncKey] || []) {
            localIds.add(String(row.id));
            const view = mergePassthrough(spec, row, base.get(String(row.id))?.row);
            if (!base.has(String(row.id)) || rowHash(view) !== base.get(String(row.id)).hash) pending++;
          }
          for (const id of base.keys()) if (!localIds.has(id)) pending++;
        }
      } catch { /* status must not fail on a half-migrated DB */ }
    }
    return {
      enabled: cfg.enabled,
      domain: cfg.domain,
      base: cfg.base,
      hasLicenseKey: Boolean(cfg.licenseKey),
      lastSyncAt: cfg.lastSyncAt,
      lastError: cfg.lastError,
      lastSummary: cfg.lastSummary,
      pendingChanges: pending,
      running: this.running.has(tenantId),
    };
  }

  // ----------------------------------------------------------- scheduler
  start(intervalMs = 3000) {
    if (this.timer) return;
    const tick = async () => {
      try {
        const r = await this.q(
          `SELECT tenant_id FROM settings WHERE key = $1 AND value = 'true'`,
          [CONFIG_KEYS.enabled]
        );
        for (const row of r.rows) {
          const streak = this.failStreak.get(row.tenant_id) || 0;
          // Backoff: after failures, wait streak*30s between attempts
          // (checked against lastError timestamp via lastSyncAt age is
          // overkill; simple: skip ticks proportional to streak).
          if (streak > 0 && Math.random() > 1 / Math.min(streak, 20)) continue;
          await this.runCycle(row.tenant_id);
        }
      } catch (err) {
        this.log.error?.('[cloud-sync] scheduler tick failed:', err.message);
      }
    };
    this.timer = setInterval(tick, intervalMs);
    this.timer.unref?.();
    // Boot catch-up: sync once shortly after start (pull on boot).
    setTimeout(() => { void tick(); }, 2000).unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

// ---------------------------------------------------------------- helpers
function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = Number(r[key]);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

function indexById(rows) {
  const m = new Map();
  for (const r of rows || []) {
    if (r && r.id !== undefined && r.id !== null) m.set(String(r.id), r);
  }
  return m;
}

function asRowArray(v) {
  return Array.isArray(v) ? v : [];
}

function parseSettingValue(v) {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try { return JSON.parse(t); } catch { return v; }
  }
  return v;
}

function mergeVariantStock(localVars, remoteVars, baseVars, winnerRow) {
  const winnerVars = winnerRow?.variants || [];
  const baseById = new Map((baseVars || []).map((v) => [String(v.id), v]));
  const localById = new Map((localVars || []).map((v) => [String(v.id), v]));
  const remoteById = new Map((remoteVars || []).map((v) => [String(v.id), v]));
  return winnerVars.map((v) => {
    const l = localById.get(String(v.id));
    const r = remoteById.get(String(v.id));
    const b = baseById.get(String(v.id));
    if (l && r && b) return { ...v, stock_qty: mergeStockQty(l, r, b) };
    return v;
  });
}

function mergeSettings(local, remote, base) {
  const out = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...base.keys()]);
  for (const key of keys) {
    if (!isSyncableSettingKey(key)) continue;
    const l = local[key];
    const r = remote[key];
    const b = base.get(key)?.row?.value;
    const lChanged = JSON.stringify(l) !== JSON.stringify(b);
    const rChanged = JSON.stringify(r) !== JSON.stringify(b);
    if (lChanged) { if (l !== undefined) out[key] = l; }
    else if (rChanged) { if (r !== undefined) out[key] = r; }
    else if (l !== undefined) out[key] = l;
    else if (r !== undefined) out[key] = r;
  }
  return out;
}

function diffSettings(local, merged) {
  const ops = [];
  const keys = new Set([...Object.keys(local), ...Object.keys(merged)]);
  for (const key of keys) {
    if (JSON.stringify(local[key]) !== JSON.stringify(merged[key])) {
      ops.push({ key, value: merged[key] });
    }
  }
  return ops;
}

// FK-safe apply order: parents (products/customers/suppliers/users/
// employees) before dependents; sales before returns/loyalty.
const APPLY_ORDER = [
  'categories', 'users', 'employees', 'products', 'customers', 'suppliers',
  'customer_ledger', 'supplier_payments', 'supplier_schedules',
  'purchase_orders', 'expenses', 'sales_cache', 'sales_returns',
  'loyalty_transactions', 'imei_serials', 'attendance', 'payroll',
  'appointments', 'shifts', 'price_history', 'day_closes', 'distribution_orders',
];
function orderOps(ops) {
  const rank = (k) => {
    const i = APPLY_ORDER.indexOf(k);
    return i === -1 ? 99 : i;
  };
  return [...ops].sort((a, b) => rank(a.spec.syncKey) - rank(b.spec.syncKey));
}

export const cloudSyncEngine = new CloudSyncEngine();
