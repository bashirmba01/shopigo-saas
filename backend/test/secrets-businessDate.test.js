import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSecretSettingKey as isSecretKey, maskSettingsObject, settingsRowsToMaskedObject, redactSettingsRows, isReservedSettingKey } from '../src/secrets.js';
import { businessToday, safeTimezone, businessDateSql, DEFAULT_TIMEZONE } from '../src/businessDate.js';

test('secret keys are detected and masked', () => {
  assert.equal(isSecretKey('alerts.wa_access_token'), true);
  assert.equal(isSecretKey('license_key'), true);
  assert.equal(isSecretKey('manager_pin'), true);
  assert.equal(isSecretKey('store_name'), false);

  const masked = maskSettingsObject({
    store_name: 'Test Store',
    'alerts.wa_access_token': 'EAABsecretvalue',
    license_key: 'MBA2.abc.def',
  });
  assert.equal(masked.store_name, 'Test Store');
  assert.notEqual(masked['alerts.wa_access_token'], 'EAABsecretvalue');
  assert.ok(!masked['alerts.wa_access_token'].includes('secretvalue'));
  assert.ok(!masked.license_key.includes('abc.def'));
});

test('sync-pull masking matches settings masking', () => {
  const obj = settingsRowsToMaskedObject([
    { key: 'store_name', value: 'S' },
    { key: 'alerts.wa_access_token', value: 'token-value-123' },
  ]);
  assert.equal(obj.store_name, 'S');
  assert.ok(!obj['alerts.wa_access_token'].includes('token-value'));
});

test('backup redaction drops secret values entirely', () => {
  const rows = redactSettingsRows([
    { key: 'store_name', value: 'S' },
    { key: 'license_key', value: 'MBA2.x.y' },
  ]);
  assert.equal(rows[0].value, 'S');
  assert.equal(rows[1].value, '');
});

test('reserved settings keys cannot be written by clients', () => {
  assert.equal(isReservedSettingKey('license_status'), true);
  assert.equal(isReservedSettingKey('last_close_date'), true);
  assert.equal(isReservedSettingKey('store_name'), false);
});

test('business date uses Asia/Karachi by default, never invalid tz', () => {
  assert.equal(DEFAULT_TIMEZONE, 'Asia/Karachi');
  assert.match(businessToday(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(safeTimezone('Not/AZone'), 'Asia/Karachi');
  assert.equal(safeTimezone('Asia/Karachi'), 'Asia/Karachi');
  const sql = businessDateSql('s.created_at', 'Asia/Karachi');
  assert.ok(sql.includes('AT TIME ZONE'));
  // A hostile tz string can never reach SQL.
  assert.ok(!businessDateSql('s.created_at', "x'; DROP TABLE sales;--").includes('DROP'));
});
