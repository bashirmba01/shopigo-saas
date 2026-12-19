// Settings: read (auth) / upsert (admin only). Settings are per-tenant:
// PRIMARY KEY (tenant_id, key).
//
// Secret values (tokens, license keys, PINs, gateway URLs...) are masked
// on every read via ../secrets.js — the same masking sync pull and backup
// export use. Reserved keys (license/trial/day-close machinery) cannot be
// written through this endpoint.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { maskSettingsObject, isReservedSettingKey } from '../secrets.js';
import { isGenericStoreName } from '../storeName.js';

const router = newRouter();

router.get('/', requireAuth, requireTenant, async (req, res) => {
  const r = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [req.user.tenantId]);
  const out = {};
  for (const row of r.rows) out[row.key] = row.value;
  // Fresh tenants have no store_name setting yet — and older seeds wrote a
  // generic product default ("Shopigo Enterprise POS" etc.) into the row.
  // Both count as unset: the shop's own business name (from signup) is the
  // store name, never a generic one.
  if (!String(out.store_name || '').trim() || isGenericStoreName(out.store_name)) {
    const tr = await query('SELECT business_name FROM tenants WHERE id = $1', [req.user.tenantId]).catch(() => ({ rows: [] }));
    const biz = tr.rows[0]?.business_name;
    if (biz) out.store_name = biz;
  }
  res.json(maskSettingsObject(out));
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
  const reserved = pairs.map(([k]) => k).filter(isReservedSettingKey);
  if (reserved.length) {
    return res.status(403).json({
      error: `These settings are managed by the system and cannot be edited directly: ${reserved.join(', ')}`,
    });
  }
  for (const [k, v] of pairs) {
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, k, v === undefined || v === null ? '' : String(v)]
    );
  }
  res.json({ ok: true, updated: pairs.map(([k]) => k) });
});

export default router;
