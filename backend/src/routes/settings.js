// Settings: read (auth) / upsert (admin only). Settings are per-tenant:
// PRIMARY KEY (tenant_id, key).
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { normalizeSettingValue } from '../settingsUtil.js';
import { isSecretSettingKey, isReservedSettingKey, SECRET_MASK } from '../secrets.js';

const router = newRouter();

// Billing-owned keys: tenants must never write these through settings.
// Subscription state lives in the subscriptions table and changes only via
// /api/billing (owner-approved renewals). Writing subscription_status here
// previously let the Settings "Renew" button fake a renewal.
const PROTECTED_KEYS = new Set(['subscription_status', 'subscription_expiry', 'subscription_plan']);

// Keys owned by dedicated machinery (license/trial/day-close in
// secrets.js, the permission matrix in /api/roles/permissions). Writing
// them here would reset trials, fake a license, or bypass matrix
// validation.
export function isBlockedSettingKey(key) {
  // cloud_sync_* keys are owned by /api/cloud-sync (the license key must
  // never be writable through generic settings).
  return PROTECTED_KEYS.has(key) || isReservedSettingKey(key) || key === 'permissions' || String(key || '').startsWith('cloud_sync_');
}

const MAX_LOGO_CHARS = 5_000_000; // data-URL logos: generous for large PNGs, bounded for the DB

// Validate one settings pair before storage. Returns an error string or
// null. Pure so the rules are unit-testable.
export function settingWriteError(key, value) {
  const k = String(key || '');
  if (k === 'tax_rate') {
    if (value === '' || value === null || value === undefined) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) return 'tax_rate must be a number between 0 and 100';
  }
  if (k === 'logo_url' || k === 'store_logo') {
    if (String(value ?? '').length > MAX_LOGO_CHARS) return 'logo image is too large (max ~5 MB)';
  }
  if (k === 'sidebar_bg_image') {
    if (String(value ?? '').length > MAX_LOGO_CHARS) return 'sidebar background image is too large (max ~5 MB)';
  }
  if (k === 'store_name' && String(value ?? '').length > 200) return 'store_name is too long (max 200 characters)';
  if ((k === 'receipt_header' || k === 'receipt_footer') && String(value ?? '').length > 500) {
    return `${k} is too long (max 500 characters)`;
  }
  return null;
}

router.get('/', requireAuth, requireTenant, async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
  const out = {};
  for (const row of r.rows) {
    // Secret values are never echoed back raw (WhatsApp/SMS credentials,
    // AI keys, license key, PINs...): every secret-looking key is masked
    // via the shared rule in secrets.js, not a one-key list.
    out[row.key] = isSecretSettingKey(row.key) && row.value ? SECRET_MASK : row.value;
  }
  // Seed store_name from the tenant's signup business_name when the setting
  // is missing/blank, so a fresh cloud tenant never shows a blank store name.
  if (!out.store_name || !String(out.store_name).trim()) {
    const t = await query('SELECT business_name FROM tenants WHERE id = $1', [tid]);
    const businessName = t.rows[0]?.business_name?.trim();
    if (businessName) {
      await query(
        `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'store_name', $2)
         ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
        [tid, businessName]
      );
      out.store_name = businessName;
    }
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
  const ignored = [];
  const writable = [];
  for (const [k, v] of pairs) {
    if (isBlockedSettingKey(k)) {
      ignored.push(k);
      continue;
    }
    // A masked secret echoed back by a form means "keep the saved
    // value" — never overwrite the real secret with the mask itself.
    if (isSecretSettingKey(k) && v === SECRET_MASK) {
      ignored.push(k);
      continue;
    }
    const err = settingWriteError(k, v);
    if (err) return res.status(400).json({ error: err });
    writable.push([k, v]);
  }
  if (!writable.length) {
    return res.status(400).json({
      error: 'These settings are managed elsewhere and cannot be changed here',
      ignored,
    });
  }
  // One transaction: a bulk save never lands half-written.
  const client = await getClient();
  try {
    await client.query('BEGIN');
    for (const [k, v] of writable) {
      // Object/array values (e.g. cashmemo_columns) persist as JSON text;
      // String({...}) would store "[object Object]" and lose the setting.
      const stored = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      await client.query(
        `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
         ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
        [tid, k, normalizeSettingValue(k, stored)]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
  }
  res.json({ ok: true, updated: writable.map(([k]) => k), ...(ignored.length ? { ignored } : {}) });
});

export default router;
