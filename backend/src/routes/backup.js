// Backup: JSON dump of tenant-scoped tables for the caller's tenant
// (admin only), plus a hardened restore.
//
// Security contract:
//  - Export NEVER contains credentials: users/employees are exported
//    without password_hash/pin_hash, settings secrets are dropped.
//  - Restore only touches an allowlist of tenant tables with an allowlist
//    of columns (intersected with the live schema). Platform tables
//    (platform_users, subscriptions, plans, tenants, licenses...) can
//    never be written through restore.
//  - Restore preserves relations: rows keep their original ids when free;
//    on id collision the row is remapped and every known FK column is
//    rewritten through the old->new map. Sequences are reset afterwards.
//  - users are NOT restored (existing credentials are preserved; sale
//    cashier references remap by username when possible, else NULL).
//  - settings restore writes non-secret keys only.
//  - {dry_run: true} validates and reports counts without writing.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { redactSettingsRows, isSecretSettingKey } from '../secrets.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// Tenant-scoped tables included in backups (parent-first order for restore).
export const TENANT_TABLES = [
  'branches', 'categories', 'products', 'product_variants', 'product_variant_matrix',
  'product_batches', 'promo_codes',
  'customers', 'customer_ledger',
  'suppliers', 'supplier_payments',
  'purchase_orders', 'purchase_order_items', 'grn', 'grn_items',
  'sales', 'sale_items', 'sale_payments',
  'employees', 'attendance', 'payroll', 'expenses',
  'tables_r', 'kot_orders', 'rooms', 'room_folios', 'room_folio_charges',
  'appointments', 'day_closes', 'audit_log',
  'distribution_orders', 'distribution_order_items', 'distribution_van_trips',
  'blocks', 'classrooms', 'subjects', 'class_subjects', 'students',
  'student_attendance', 'student_diary_notes', 'exam_terms', 'exam_marks',
  'fee_challans', 'hifz_progress', 'timetable_periods', 'transport_routes',
  'hostel_rooms', 'hostel_boarders', 'syllabus_bundles', 'syllabus_bundle_items',
  'chakki_peesai_orders', 'chakki_milling_runs', 'chakki_bagging_runs',
  'message_templates', 'notifications', 'voucher_sequences',
  'settings',
];

// Tables exported for reference but never written by restore.
const EXPORT_ONLY_TABLES = ['users', 'employees'];

// Columns stripped on export (credentials never leave the server).
const REDACTED_COLUMNS = {
  users: ['password_hash', 'pin_hash'],
  employees: ['pin_hash'],
};

// Known FK columns: table.column -> parent table. Used to rewrite ids when
// a restored row had to be remapped. cashier_id/by_user point at users
// (not restored) and remap by username instead.
const FK_MAP = {
  product_variants: { product_id: 'products' },
  product_variant_matrix: { product_id: 'products', variant_id: 'product_variants' },
  product_batches: { product_id: 'products' },
  customer_ledger: { customer_id: 'customers' },
  supplier_payments: { supplier_id: 'suppliers' },
  purchase_order_items: { purchase_order_id: 'purchase_orders', product_id: 'products' },
  grn: { purchase_order_id: 'purchase_orders', supplier_id: 'suppliers' },
  grn_items: { grn_id: 'grn', product_id: 'products' },
  sales: { customer_id: 'customers', table_id: 'tables_r', room_id: 'rooms', branch_id: 'branches', promo_code_id: 'promo_codes' },
  sale_items: { sale_id: 'sales', product_id: 'products', variant_id: 'product_variants' },
  sale_payments: { sale_id: 'sales' },
  attendance: { employee_id: 'employees' },
  payroll: { employee_id: 'employees' },
  kot_orders: { table_id: 'tables_r' },
  room_folios: { room_id: 'rooms' },
  room_folio_charges: { folio_id: 'room_folios' },
  appointments: { staff_id: 'employees' },
  distribution_order_items: { order_id: 'distribution_orders', product_id: 'products' },
  class_subjects: { classroom_id: 'classrooms', subject_id: 'subjects' },
  students: { classroom_id: 'classrooms' },
  student_attendance: { student_id: 'students' },
  student_diary_notes: { student_id: 'students' },
  exam_marks: { student_id: 'students', subject_id: 'subjects', exam_term_id: 'exam_terms' },
  fee_challans: { student_id: 'students' },
  hifz_progress: { student_id: 'students' },
  hostel_boarders: { student_id: 'students', room_id: 'hostel_rooms' },
  syllabus_bundle_items: { bundle_id: 'syllabus_bundles', subject_id: 'subjects' },
  timetable_periods: { classroom_id: 'classrooms', subject_id: 'subjects' },
};

// Delete children before parents.
export const DELETE_ORDER = [
  'sale_payments', 'sale_items', 'sales', 'customer_ledger', 'customers',
  'grn_items', 'grn', 'purchase_order_items', 'purchase_orders',
  'supplier_payments', 'suppliers', 'product_batches', 'product_variant_matrix',
  'product_variants', 'products', 'categories', 'promo_codes',
  'attendance', 'payroll', 'expenses', 'kot_orders', 'room_folio_charges',
  'room_folios', 'rooms', 'tables_r', 'appointments',
  'distribution_order_items', 'distribution_orders', 'distribution_van_trips',
  'exam_marks', 'fee_challans', 'hifz_progress', 'student_attendance',
  'student_diary_notes', 'hostel_boarders', 'students', 'class_subjects',
  'timetable_periods', 'syllabus_bundle_items', 'syllabus_bundles',
  'exam_terms', 'subjects', 'classrooms', 'hostel_rooms', 'transport_routes',
  'chakki_bagging_runs', 'chakki_milling_runs', 'chakki_peesai_orders',
  'blocks', 'message_templates', 'notifications', 'voucher_sequences',
  'audit_log', 'day_closes', 'branches',
];

async function tableColumns(client, table) {
  const r = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [table]
  );
  return new Set(r.rows.map((x) => x.column_name));
}

// Id-map keys are string-normalized: a backup whose ids round-tripped
// through JSON as strings must still match numeric FK values.
export function idKey(v) {
  return v === null || v === undefined ? null : String(v);
}

// Normalize a backup `tables` object for restore: settings may arrive
// as backend rows ([{key, value}]) or as the offline fallback's object
// map ({key: value}); both become rows. Returns a shallow copy.
export function normalizeRestoreTables(tables) {
  const out = { ...(tables || {}) };
  const s = out.settings;
  if (s && typeof s === 'object' && !Array.isArray(s)) {
    out.settings = Object.entries(s).map(([key, value]) => ({
      key,
      value: value === null || value === undefined ? '' : String(value),
    }));
  }
  return out;
}

// Per-table row counts + sales total, for roundtrip verification
// (restore must reproduce the source counts/amounts).
export function summarizeBackup(tables) {
  const counts = {};
  let salesTotal = 0;
  for (const [t, rows] of Object.entries(tables || {})) {
    if (!Array.isArray(rows)) continue;
    counts[t] = rows.length;
    if (t === 'sales') {
      for (const r of rows) salesTotal += Number(r?.total) || 0;
    }
  }
  return { counts, sales_total: Math.round(salesTotal * 100) / 100 };
}

router.get('/export', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  // Only tables that exist on this schema are exported. A missing table
  // is OMITTED (restore then leaves it untouched); exporting it as []
  // would make restore delete live data. A real query failure on an
  // existing table fails the export loudly instead of faking emptiness.
  const existing = new Set(
    (
      await query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
      )
    ).rows.map((r) => r.table_name)
  );
  const dump = {};
  for (const t of [...TENANT_TABLES, 'users']) {
    if (!existing.has(t)) continue;
    const r = await query(`SELECT * FROM "${t}" WHERE tenant_id = $1`, [tid]);
    let rows = r.rows;
    const strip = REDACTED_COLUMNS[t] || [];
    if (strip.length) {
      rows = rows.map((row) => {
        const copy = { ...row };
        for (const c of strip) delete copy[c];
        return copy;
      });
    }
    if (t === 'settings') rows = redactSettingsRows(rows);
    dump[t] = rows;
  }
  res.json({ exported_at: nowIso(), tenant_id: tid, tables: dump, summary: summarizeBackup(dump) });
});

router.post('/restore', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const { tables: rawTables, dry_run: dryRun } = req.body || {};
  if (!rawTables || typeof rawTables !== 'object' || Array.isArray(rawTables)) {
    return res.status(400).json({ error: 'Invalid backup file: tables object missing' });
  }
  const tables = normalizeRestoreTables(rawTables);

  // Validate the table set up front: anything outside the allowlist is
  // rejected outright (platform tables included) instead of silently run,
  // and malformed table values fail loudly instead of being skipped.
  const allowed = new Set(TENANT_TABLES);
  const malformed = Object.keys(tables).filter((t) => !Array.isArray(tables[t]));
  if (malformed.length) {
    return res.status(400).json({
      error: `Invalid backup file: table(s) must be arrays: ${malformed.join(', ')}`,
    });
  }
  const requested = Object.keys(tables);
  const rejected = requested.filter((t) => !allowed.has(t) && t !== 'users');
  if (rejected.length) {
    return res.status(400).json({
      error: `Backup contains tables that cannot be restored: ${rejected.join(', ')}`,
    });
  }

  const client = await getClient();
  const idMaps = new Map(); // table -> Map(oldId -> newId)
  const report = {};
  let restoredCount = 0;

  try {
    await client.query('BEGIN');

    // Existing users (never restored) — used to remap cashier references.
    const usersByUsername = new Map();
    const usersByOldId = new Map();
    try {
      const ur = await client.query('SELECT id, username FROM users WHERE tenant_id = $1', [tid]);
      for (const u of ur.rows) usersByUsername.set(String(u.username).toLowerCase(), u.id);
      for (const u of Array.isArray(tables.users) ? tables.users : []) {
        const match = usersByUsername.get(String(u.username || '').toLowerCase());
        if (match && u.id != null) usersByOldId.set(idKey(u.id), match);
      }
    } catch { /* users table read is best-effort for remapping */ }

    if (!dryRun) {
      for (const t of DELETE_ORDER) {
        if (tables[t]) {
          try {
            await client.query(`DELETE FROM "${t}" WHERE tenant_id = $1`, [tid]);
          } catch { /* table may not exist on older schemas */ }
        }
      }
      // Employees are restored (export-only listing above is about
      // credentials; employee rows themselves restore without pin_hash).
      if (tables.employees) {
        try { await client.query('DELETE FROM "employees" WHERE tenant_id = $1', [tid]); } catch {}
      }
      // Settings restore replaces the non-secret key set (stale keys not
      // in the backup must not survive a restore), while live secret
      // values are preserved across the replace.
      if (tables.settings) {
        try {
          const live = await client.query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
          const secrets = live.rows.filter((r) => isSecretSettingKey(r.key) && r.value);
          await client.query('DELETE FROM settings WHERE tenant_id = $1', [tid]);
          for (const s of secrets) {
            await client.query(
              `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
               ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
              [tid, s.key, s.value]
            );
          }
        } catch { /* settings table may not exist on older schemas */ }
      }
    }

    const restoreOrder = [...TENANT_TABLES];
    // employees before attendance/payroll/appointments reference them
    restoreOrder.splice(restoreOrder.indexOf('employees'), 1);
    restoreOrder.splice(restoreOrder.indexOf('attendance'), 0, 'employees');

    for (const table of restoreOrder) {
      const rows = tables[table];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const cols = await tableColumns(client, table);
      if (!cols.size) { report[table] = { skipped: 'table not in schema' }; continue; }
      const idMap = new Map();
      idMaps.set(table, idMap);
      let inserted = 0;
      let failed = 0;

      for (const row of rows) {
        if (!row || typeof row !== 'object') { failed++; continue; }
        if (table === 'settings' && isSecretSettingKey(row.key)) continue; // keep live secrets
        const data = {};
        for (const [k, v] of Object.entries(row)) {
          if (!cols.has(k)) continue; // column allowlist from live schema
          if ((REDACTED_COLUMNS[table] || []).includes(k)) continue;
          data[k] = v;
        }
        if (cols.has('tenant_id')) data.tenant_id = tid;
        // Rewrite FK references through remap tables.
        const fks = FK_MAP[table] || {};
        for (const [col, parent] of Object.entries(fks)) {
          if (data[col] == null) continue;
          if (idMaps.has(parent)) {
            const mapped = idMaps.get(parent).get(idKey(data[col]));
            // Parent row not in backup / failed: null the FK rather than
            // pointing at a dead or foreign id.
            data[col] = mapped !== undefined ? mapped : null;
          } else if (!dryRun) {
            // Parent table not part of this restore: keep the reference
            // only if it exists inside THIS tenant.
            try {
              const chk = await client.query(
                `SELECT id FROM "${parent}" WHERE id = $1 AND tenant_id = $2`,
                [data[col], tid]
              );
              if (!chk.rows[0]) data[col] = null;
            } catch {
              data[col] = null;
            }
          }
        }
        if (table === 'sales' && data.cashier_id != null) {
          data.cashier_id = usersByOldId.get(idKey(data.cashier_id)) ?? null;
        }
        if (table === 'expenses' && data.by_user != null) {
          data.by_user = usersByOldId.get(idKey(data.by_user)) ?? null;
        }

        const oldId = row.id;
        const colNames = Object.keys(data);
        if (!colNames.length) { failed++; continue; }
        if (dryRun) {
          if (oldId != null) idMap.set(idKey(oldId), oldId);
          inserted++;
          continue;
        }
        const hasId = cols.has('id');
        const placeholders = colNames.map((_, i) => `$${i + 1}`).join(', ');
        const returning = hasId ? ' RETURNING id' : '';
        // settings is keyed by (tenant_id, key): upsert instead of insert.
        const conflict = table === 'settings'
          ? ' ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value'
          : '';
        const sql = `INSERT INTO "${table}" (${colNames.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})${conflict}${returning}`;
        try {
          await client.query('SAVEPOINT restore_row');
          const ins = await client.query(sql, colNames.map((c) => data[c]));
          await client.query('RELEASE SAVEPOINT restore_row');
          if (oldId != null && ins.rows[0]) idMap.set(idKey(oldId), ins.rows[0].id);
          inserted++;
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT restore_row');
          await client.query('RELEASE SAVEPOINT restore_row');
          // Id collision (another tenant owns this id): retry remapped.
          if (err && err.code === '23505' && oldId != null && data.id != null) {
            const retry = { ...data };
            delete retry.id;
            const rCols = Object.keys(retry);
            try {
              const ins = await client.query(
                `INSERT INTO "${table}" (${rCols.map((c) => `"${c}"`).join(', ')}) VALUES (${rCols.map((_, i) => `$${i + 1}`).join(', ')})${returning}`,
                rCols.map((c) => retry[c])
              );
              if (ins.rows[0]) idMap.set(idKey(oldId), ins.rows[0].id);
              inserted++;
              continue;
            } catch { /* fall through to failed */ }
          }
          failed++;
        }
      }
      report[table] = { inserted, failed };
      restoredCount += inserted;

      // Keep serial sequences ahead of restored ids (next value =
      // max+1; an empty table restarts at 1, not 2).
      if (!dryRun && cols.has('id')) {
        try {
          await client.query(
            `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM "${table}"), 0) + 1, false)`,
            [table]
          );
        } catch { /* non-serial id tables ignore */ }
      }
    }

    if (dryRun) {
      await client.query('ROLLBACK');
      return res.json({ ok: true, dry_run: true, would_restore_rows: restoredCount, tables: report, source: summarizeBackup(tables) });
    }
    await client.query('COMMIT');
    res.json({ ok: true, restored_rows: restoredCount, tables: report, source: summarizeBackup(tables) });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    res.status(500).json({ error: `Restore failed: ${err.message}` });
  } finally {
    client.release();
  }
});

export default router;
