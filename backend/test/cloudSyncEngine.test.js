// Engine integration tests: real temp PostgreSQL + in-process stub of
// the cloud sync API (tenant-token/refresh, GET sync, POST sync-batch).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PG_BIN = '/usr/lib/postgresql/16/bin';
const hasPg = fs.existsSync(path.join(PG_BIN, 'initdb'));
const PORT = 55439;
const DBURL = `postgres://postgres@127.0.0.1:${PORT}/shopigo_sync_test`;

let tmpDir;
let stub;
let stubState;
let engine;
let q;
let tenantId;
let productId;

function startStub() {
  stubState = { tables: {}, failAuth: false };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (stubState.failAuth) return json(503, { ok: false, error: 'offline' });
      const auth = String(req.headers.authorization || '');
      if (req.url.startsWith('/api/saas/tenant-token/refresh')) {
        if (stubState.failAuth || auth !== 'Bearer TEST-LICENSE') return json(401, { ok: false, error: 'bad license' });
        return json(200, { ok: true, tenantToken: 'stub-token' });
      }
      if (auth !== 'Bearer stub-token') return json(401, { ok: false, error: 'unauthorized' });
      if (req.method === 'GET' && req.url.startsWith('/api/shopigo/sync')) {
        return json(200, { ok: true, tables: stubState.tables, server_time: new Date().toISOString() });
      }
      if (req.method === 'POST' && req.url.startsWith('/api/shopigo/sync-batch')) {
        const parsed = JSON.parse(body || '{}');
        for (const [k, v] of Object.entries(parsed.tables || {})) stubState.tables[k] = v;
        return json(200, { ok: true });
      }
      return json(404, { ok: false });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

before(async () => {
  if (!hasPg) return;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shopigo-sync-pg-'));
  // initdb refuses to run as root: run the cluster as the postgres user.
  const asPg = (cmd) => (process.getuid && process.getuid() === 0 ? `runuser -u postgres -- ${cmd}` : cmd);
  if (process.getuid && process.getuid() === 0) execSync(`chown -R postgres:postgres ${tmpDir}`);
  execSync(asPg(`${PG_BIN}/initdb -D ${tmpDir}/data -U postgres --auth=trust`), { stdio: 'pipe' });
  execSync(asPg(`${PG_BIN}/pg_ctl -D ${tmpDir}/data -o "-p ${PORT} -k ${tmpDir}" -l ${tmpDir}/pg.log start`), { stdio: 'pipe' });
  execSync(`${PG_BIN}/createdb -h 127.0.0.1 -p ${PORT} -U postgres shopigo_sync_test`, { stdio: 'pipe' });
  process.env.DATABASE_URL = DBURL;
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-32ch';
  const db = await import('../src/db.js');
  await db.initSchema();
  const cs = await import('../src/cloudSync.js');
  await cs.initCloudSyncSchema();
  q = db.query;
  engine = new cs.CloudSyncEngine({ query: db.query, getClientFn: db.getClient, log: { error: () => {} } });
  stub = await startStub();
  const stubBase = `http://127.0.0.1:${stub.address().port}`;
  const t = await q(`INSERT INTO tenants (business_name, status) VALUES ('Sync Test Shop', 'active') RETURNING id`);
  tenantId = t.rows[0].id;
  await q(`INSERT INTO users (tenant_id, username, password_hash, role) VALUES ($1, 'admin', 'x', 'admin')`, [tenantId]);
  const p = await q(
    `INSERT INTO products (tenant_id, name, sku, barcode, category, sale_rate, purchase_rate, stock_qty)
     VALUES ($1, 'Daal Chana', 'DAL-1', '8901', 'Pulses', 290, 240, 100) RETURNING id`,
    [tenantId]
  );
  productId = p.rows[0].id;
  await cs.saveCloudSyncConfig(q, tenantId, {
    enabled: true,
    domain: 'sync-test.shopigo.mbasofthub.com',
    licenseKey: 'TEST-LICENSE',
    base: stubBase,
  });
});

after(async () => {
  if (!hasPg) return;
  stub?.close();
  if (process.getuid && process.getuid() === 0) {
    spawnSync('runuser', ['-u', 'postgres', '--', `${PG_BIN}/pg_ctl`, '-D', `${tmpDir}/data`, 'stop', '-m', 'immediate']);
  } else {
    spawnSync(`${PG_BIN}/pg_ctl`, ['-D', `${tmpDir}/data`, 'stop', '-m', 'immediate']);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('push: local product + sale reach the cloud store', { skip: !hasPg }, async () => {
  const { prepareSale, insertSaleTx, } = await import('../src/saleService.js');
  const { getClient } = await import('../src/db.js');
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const prep = await prepareSale(client, tenantId, {
      items: [{ product_id: productId, qty: 2, rate: 290 }],
      payment_method: 'cash',
      tendered: 600,
      cashier_id: 1,
    });
    await insertSaleTx(client, prep, {});
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  const out = await engine.runCycle(tenantId);
  assert.equal(out.ok, true, out.error);
  const prods = stubState.tables.products || [];
  assert.equal(prods.length, 1);
  assert.equal(prods[0].name, 'Daal Chana');
  assert.equal(prods[0].stock_qty, 98);
  const sales = stubState.tables.sales_cache || [];
  assert.equal(sales.length, 1);
  assert.equal(sales[0].total, 580);
  assert.equal(sales[0].items[0].qty, 2);
  assert.equal(sales[0].payments[0].amount, 580);
});

test('offline failure keeps state; reconnect flushes pending changes', { skip: !hasPg }, async () => {
  await q('UPDATE products SET sale_rate = 310 WHERE id = $1', [productId]);
  stubState.failAuth = true;
  const bad = await engine.runCycle(tenantId);
  assert.equal(bad.ok, false);
  const st = await engine.status(tenantId);
  assert.ok(st.pendingChanges >= 1, 'price edit still pending');
  assert.ok(st.lastError, 'error surfaced');
  stubState.failAuth = false;
  engine.tokens.delete(tenantId);
  const good = await engine.runCycle(tenantId);
  assert.equal(good.ok, true, good.error);
  assert.equal(stubState.tables.products[0].sale_rate, 310);
});

test('pull: remote price edit + remote sale apply with stock effect', { skip: !hasPg }, async () => {
  const prod = stubState.tables.products[0];
  prod.sale_rate = 330;
  prod.updated_at = new Date(Date.now() + 60000).toISOString();
  stubState.tables.sales_cache.push({
    id: 'sl_remote_1',
    client_uuid: 'remote-uuid-1',
    invoice_no: 'INV-20261220-0099',
    customer_id: null,
    customer_name: 'Walk-in',
    items: [{ product_id: prod.id, qty: 3, rate: 330, total: 990, unit_multiplier: 1 }],
    subtotal: 990, discount: 0, tax: 0, total: 990,
    payment_method: 'cash',
    payments: [{ method: 'cash', amount: 990, created_at: new Date().toISOString() }],
    tendered: 990, change: 0, paid_amount: 990, due_amount: 0,
    returned_total: 0, voided: false,
    created_at: new Date().toISOString(),
    updated_at: new Date(Date.now() + 60000).toISOString(),
  });
  const out = await engine.runCycle(tenantId);
  assert.equal(out.ok, true, out.error);
  const pr = await q('SELECT sale_rate, stock_qty FROM products WHERE id = $1', [productId]);
  assert.equal(Number(pr.rows[0].sale_rate), 330);
  assert.equal(Number(pr.rows[0].stock_qty), 95); // 98 - 3 remote sale
  const sr = await q(`SELECT total FROM sales WHERE tenant_id = $1 AND invoice_no = 'INV-20261220-0099'`, [tenantId]);
  assert.equal(sr.rows.length, 1);
  assert.equal(Number(sr.rows[0].total), 990);
});

test('remote deletion: product soft-deletes, customer row is removed', { skip: !hasPg }, async () => {
  const cr = await q(`INSERT INTO customers (tenant_id, name, phone) VALUES ($1, 'Khata Wala', '03001112223') RETURNING id`, [tenantId]);
  await engine.runCycle(tenantId);
  assert.equal((stubState.tables.customers || []).length, 1);
  // Remote side deletes both (rows vanish from the cloud snapshot).
  stubState.tables.customers = [];
  stubState.tables.products = [];
  const out = await engine.runCycle(tenantId);
  assert.equal(out.ok, true, out.error);
  const cust = await q('SELECT id FROM customers WHERE id = $1', [cr.rows[0].id]);
  assert.equal(cust.rows.length, 0);
  const prod = await q('SELECT is_active FROM products WHERE id = $1', [productId]);
  assert.equal(prod.rows[0].is_active, false);
});

test('conflict: newer updated_at wins', { skip: !hasPg }, async () => {
  await q('UPDATE products SET is_active = true, sale_rate = 300 WHERE id = $1', [productId]);
  await engine.runCycle(tenantId); // re-push product
  // Local edit now; remote edit with a LATER timestamp.
  await q('UPDATE products SET sale_rate = 305 WHERE id = $1', [productId]);
  const prod = stubState.tables.products[0];
  prod.sale_rate = 340;
  prod.updated_at = new Date(Date.now() + 120000).toISOString();
  const out = await engine.runCycle(tenantId);
  assert.equal(out.ok, true, out.error);
  assert.ok(out.summary.conflicts >= 1);
  const pr = await q('SELECT sale_rate FROM products WHERE id = $1', [productId]);
  assert.equal(Number(pr.rows[0].sale_rate), 340);
});

test('auth failure never wipes local data', { skip: !hasPg }, async () => {
  stubState.failAuth = true;
  engine.tokens.delete(tenantId);
  const out = await engine.runCycle(tenantId);
  assert.equal(out.ok, false);
  const pr = await q('SELECT sale_rate FROM products WHERE id = $1', [productId]);
  assert.equal(Number(pr.rows[0].sale_rate), 340);
  stubState.failAuth = false;
});
