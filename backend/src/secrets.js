// Shared secret-masking for tenant settings.
//
// Settings are a generic key/value table, but some keys hold credentials
// (WhatsApp tokens, SMS gateway URLs with embedded keys, license keys,
// manager PINs...). Those values must NEVER be serialized to clients raw —
// not via GET /api/settings, not via /api/sync/pull, not in backup exports.
// Every surface that returns settings goes through maskSettingsObject /
// maskSettingsRows here so the rule lives in exactly one place.

export const SECRET_MASK = '••••••';

// Explicit secret keys (exact match).
const SECRET_KEYS = new Set([
  'alerts.wa_access_token',
  'alerts.sms_url',
  'alerts.sms_api_key',
  'alerts.wa_phone_id',
  'license_key',
  'manager_pin',
  'trial_device_id',
]);

// Pattern fallback: any key that *looks* like a credential is treated as a
// secret even if it was added after this list was written.
const SECRET_KEY_PATTERN = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|license_key|_pin$|pin_hash|credential)/i;

export function isSecretSettingKey(key) {
  const k = String(key || '');
  return SECRET_KEYS.has(k) || SECRET_KEY_PATTERN.test(k);
}

// Mask a {key: value} settings object. Secret values become SECRET_MASK
// (empty stays empty so the UI can tell "not set" apart from "set").
export function maskSettingsObject(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    out[k] = isSecretSettingKey(k) && v ? SECRET_MASK : v;
  }
  return out;
}

// Mask [{key, value}] rows -> {key: value} object (sync pull shape).
export function settingsRowsToMaskedObject(rows) {
  const out = {};
  for (const row of rows || []) {
    out[row.key] = isSecretSettingKey(row.key) && row.value ? SECRET_MASK : row.value;
  }
  return out;
}

// For backup export: secret values are dropped entirely (empty string),
// never masked-with-a-placeholder that a restore might write back.
export function redactSettingsRows(rows) {
  return (rows || []).map((row) =>
    isSecretSettingKey(row.key) ? { ...row, value: '' } : row
  );
}

// Settings keys that tenant admins may not write through PUT /api/settings:
// they are owned by the license/trial/day-close machinery. Writing them
// directly would reset trials or bypass day-close.
export const RESERVED_SETTING_KEYS = new Set([
  'license_key',
  'license_status',
  'license_pack',
  'trial_started_at',
  'trial_pack',
  'trial_device_id',
  'last_close_date',
]);

export function isReservedSettingKey(key) {
  return RESERVED_SETTING_KEYS.has(String(key || ''));
}
