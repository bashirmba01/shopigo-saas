// Settings: read (auth) / upsert (admin only). Settings are per-tenant:
// PRIMARY KEY (tenant_id, key).
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { normalizeSettingValue } from '../settingsUtil.js';

const router = newRouter();

// Settings keys whose values are secrets: never returned raw by GET
// (frontends read a masked/saved flag from a dedicated endpoint instead).
const SECRET_KEYS = new Set(['alerts.wa_access_token']);
const MASK = '••••••';

router.get('/', requireAuth, requireTenant, async (req, res) => {
  const r = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [req.user.tenantId]);
  const out = {};
  for (const row of r.rows) {
    // Secret values are never echoed back raw: the Alerts tab reads the
    // masked state via /api/alerts/config instead.
    out[row.key] = SECRET_KEYS.has(row.key) && row.value ? MASK : row.value;
  }
  res.json(out);
});

router.put('/', requireAuth, requireTenant, requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  const tid = req.user.tenantId;
  // Accepts BOTH {key, value} (single) and {k1: v1, k2: v2} (bulk map).
  const pairs = [];
  if (b.key !== undefined && b.key !== null && String(b.key).trim() !== '') {
    pairs.push([String(b.key).trim(), b.value]);
  } else {
    for (const [k, v] of Object.entries(b)) {
      if (k && String(k).trim() !== '') pairs.push([String(k).trim(), v]);
    }
  }
  if (!pairs.length) {
    return res.status(400).json({ error: 'key is required' });
  }
  for (const [k, v] of pairs) {
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, k, normalizeSettingValue(k, v)]
    );
  }
  res.json({ ok: true, updated: pairs.map(([k]) => k) });
});

export default router;
