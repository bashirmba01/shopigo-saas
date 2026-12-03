// migrate:sqlite — one-shot importer for the OLD better-sqlite3 database.
//
// Reads backend/data/shopigo.db (the pre-SaaS single-tenant database) and
// imports every business table into the "Demo Tenant", setting tenant_id on
// each row. Existing Demo Tenant business rows are REPLACED (deleted first)
// so primary keys can be preserved and foreign keys stay intact.
//
// Usage:  npm run migrate:sqlite
//
// Requires better-sqlite3, which is NOT a runtime dependency anymore:
//   npm install --no-save better-sqlite3
// Run the import once, verify the data, then DELETE backend/data/shopigo.db
// so nobody mistakes it for the live database (PostgreSQL is live now).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, getClient, initSchema } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SQLITE_PATH = path.join(__dirname, '..', 'data', 'shopigo.db');

// Tables in dependency order (parents first). Delete order is the reverse.
const TABLES = [
  'settings', 'users', 'products', 'product_variants', 'product_batches',
  'suppliers', 'supplier_payments', 'purchase_orders', 'purchase_order_items',
  'grn', 'grn_items', 'customers', 'customer_ledger', 'sales', 'sale_items',
  'employees', 'attendance', 'payroll', 'expenses', 'tables_r', 'kot_orders',
  'rooms', 'room_folios', 'room_folio_charges', 'appointments', 'audit_log',
  'day_closes',
];

// Columns that were INTEGER 0/1 flags in SQLite and are BOOLEAN in Postgres.
const BOOLEAN_COLS = {
  users: ['is_active'],
  products: ['is_active'],
  suppliers: ['is_active'],
  customers: ['is_active'],
  employees: ['is_active'],
  sales: ['voided'],
  payroll: ['paid'],
};

async function main() {
  if (!fs.existsSync(SQLITE_PATH)) {
    console.error(`No SQLite database found at ${SQLITE_PATH} — nothing to migrate.`);
    process.exit(1);
  }

  let Database;
  try {
    ({ default: Database } = await import('better-sqlite3'));
  } catch {
    console.error('');
    console.error('better-sqlite3 is not installed. It is only needed for this one-shot migration:');
    console.error('  npm install --no-save better-sqlite3');
    console.error('then run: npm run migrate:sqlite');
    process.exit(1);
  }

  await initSchema();

  const tr = await query("SELECT id FROM tenants WHERE business_name = 'Demo Tenant'");
  if (!tr.rows[0]) {
    console.error('Demo Tenant not found — run `npm run seed` first, then migrate.');
    process.exit(1);
  }
  const tenantId = tr.rows[0].id;

  const lite = new Database(SQLITE_PATH, { readonly: true });

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // 1) Wipe existing Demo Tenant business rows (reverse dependency order).
    for (const t of [...TABLES].reverse()) {
      await client.query(`DELETE FROM "${t}" WHERE tenant_id = $1`, [tenantId]);
    }
    console.log(`Cleared existing Demo Tenant rows from ${TABLES.length} tables.`);

    // 2) Import each table, preserving ids.
    let total = 0;
    for (const t of TABLES) {
      const exists = lite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(t);
      if (!exists) {
        console.log(`  (skip) sqlite table "${t}" not present`);
        continue;
      }
      const cols = lite.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
      const rows = lite.prepare(`SELECT * FROM "${t}"`).all();
      const boolCols = new Set(BOOLEAN_COLS[t] || []);

      for (const row of rows) {
        const insertCols = ['tenant_id'];
        const values = [tenantId];
        for (const c of cols) {
          let v = row[c];
          if (boolCols.has(c)) v = v ? true : false;
          insertCols.push(`"${c}"`);
          values.push(v === undefined ? null : v);
        }
        const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
        if (t === 'settings') {
          // settings PK is (tenant_id, key): merge instead of blind insert.
          const keyIdx = insertCols.indexOf('"key"');
          const valIdx = insertCols.indexOf('"value"');
          await client.query(
            `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $${keyIdx + 1}, $${valIdx + 1})
             ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
            [tenantId, values[keyIdx], values[valIdx]]
          );
        } else {
          await client.query(`INSERT INTO "${t}" (${insertCols.join(', ')}) VALUES (${placeholders})`, values);
        }
      }
      total += rows.length;
      console.log(`  imported ${rows.length} rows -> ${t}`);
    }

    // 3) Advance SERIAL sequences past the imported ids.
    for (const t of TABLES) {
      if (t === 'settings') continue;
      await client.query(
        `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM "${t}"), 1))`,
        [t]
      );
    }

    await client.query('COMMIT');
    console.log(`\nMigration complete: ${total} rows imported into Demo Tenant (id ${tenantId}).`);
    console.log('Verify the data in the app, then DELETE backend/data/shopigo.db to avoid confusion.');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
    lite.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration failed:', err && err.message ? err.message : err);
    process.exit(1);
  });
