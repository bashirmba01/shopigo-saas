import dotenv from 'dotenv';
import { createRequire } from 'module';
dotenv.config();
const require = createRequire(import.meta.url);
const pg = require('pg');
const { Pool } = pg;
const DB = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/shopigo';
console.log('[INFO] Connecting to:', DB);
const pool = new Pool({ connectionString: DB });
const far = new Date(Date.now() + 2*365*24*60*60*1000).toISOString();
console.log('[INFO] Will extend subscriptions until:', far.slice(0,10));
const run = async () => {
  try {
    const r = await pool.query(
      "UPDATE subscriptions SET expires_at = $1, status = 'active' WHERE expires_at < NOW() + INTERVAL '30 days' OR expires_at IS NULL",
      [far]
    );
    console.log('[FIX] Subscriptions updated:', r.rowCount, 'expires:', far.slice(0,10));
    const t = await pool.query(
      "UPDATE tenants SET status = 'active' WHERE status IN ('suspended', 'trial')"
    );
    console.log('[FIX] Tenants activated:', t.rowCount);
    console.log('[SUCCESS] All subscriptions active until:', far.slice(0,10));
    process.exit(0);
  } catch(e) {
    console.error('[ERROR] Full error:', e.message);
    console.error('[ERROR] Code:', e.code);
    console.error('[ERROR] Detail:', e.detail);
    process.exit(1);
  } finally {
    try { await pool.end(); } catch {}
  }
};
run();
