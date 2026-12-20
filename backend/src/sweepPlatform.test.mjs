// Sweep part 3 — SYNC/USERS/SETTINGS/LICENSE/BACKUP/IMPORT/AUTH.
// Run directly: node --test src/sweepPlatform.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.ALLOW_INSECURE_JWT = '1';

const licenseCrypto = await import('./licenseCrypto.js');
const { licenseState, TRIAL_PACKS, GRACE_DAYS } = await import('./routes/license.js');
const { sanitizePermissionMatrix, KNOWN_PERMISSIONS } = await import('./permissions.js');
const { wouldRemoveLastAdmin, MIN_PASSWORD_LENGTH } = await import('./routes/users.js');
const authRoutes = await import('./routes/auth.js');
const { settingWriteError, isBlockedSettingKey } = await import('./routes/settings.js');
const { saleNeedsDiscountPermission, saleItemAmount } = await import('./routes/sync.js');
const { normalizeRestoreTables, summarizeBackup, idKey, TENANT_TABLES, DELETE_ORDER } = await import('./routes/backup.js');
const { parseDate, parseNumber, validateRows, canonHeader } = await import('./routes/import.js');
const { effectiveSubscriptionStatus, trialExpiryFrom, TRIAL_DAYS } = await import('./subscriptionStatus.js');
const { subscriptionSkipped } = await import('./subscription.js');
const { validPinFormat } = await import('./pinUtil.js');
const { clampLogoScale, normalizeSettingValue } = await import('./settingsUtil.js');
const { isSecretSettingKey, settingsRowsToMaskedObject, redactSettingsRows } = await import('./secrets.js');
const userPin = await import('../../frontend/src/utils/userPin.js');

// ---------- license crypto ----------

function makeV2Key(payload, privateKey) {
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.sign(null, Buffer.from(b64, 'utf8'), privateKey);
  return `MBA2.${b64}.${sig.toString('base64url')}`;
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
process.env.LICENSE_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
const todayDays = Math.floor(Date.now() / 86400000);

test('v2 key verifies; tampered payload fails', () => {
  const key = makeV2Key({ v: 2, code: 'GRO', exp: todayDays + 30, counters: 3, hwid: 'ABCD1234', iat: 1 }, privateKey);
  const ok = licenseCrypto.verifyLicenseKeyV2(key, 'machine-ABCD1234');
  assert.equal(ok.ok, true);
  assert.equal(ok.pack, 'grocery');
  const [p, payload, sig] = key.split('.');
  const forged = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  forged.counters = 99;
  const bad = `${p}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${sig}`;
  assert.equal(licenseCrypto.verifyLicenseKeyV2(bad, 'machine-ABCD1234').reason, 'invalid_signature');
});

test('v2 HWID lock fails closed on empty/garbage device id', () => {
  const key = makeV2Key({ v: 2, code: 'GRO', exp: null, counters: 3, hwid: 'ABCD1234', iat: 1 }, privateKey);
  assert.equal(licenseCrypto.verifyLicenseKeyV2(key, '').reason, 'hwid_mismatch');
  assert.equal(licenseCrypto.verifyLicenseKeyV2(key, '---').reason, 'hwid_mismatch');
  assert.equal(licenseCrypto.verifyLicenseKeyV2(key, 'WXYZ9999').reason, 'hwid_mismatch');
  assert.equal(licenseCrypto.verifyLicenseKeyV2(key, 'xx-abcd1234').ok, true);
});

test('v2 expiry is end-of-day: exp=today still valid, exp=yesterday expired with payload facts', () => {
  const todayKey = makeV2Key({ v: 2, code: 'CHK', exp: todayDays, counters: 5, hwid: '', iat: 1 }, privateKey);
  assert.equal(licenseCrypto.verifyLicenseKeyV2(todayKey, 'anything').ok, true);
  const oldKey = makeV2Key({ v: 2, code: 'CHK', exp: todayDays - 1, counters: 5, hwid: '', iat: 1 }, privateKey);
  const v = licenseCrypto.verifyLicenseKeyV2(oldKey, 'anything');
  assert.equal(v.ok, false);
  assert.equal(v.reason, 'expired');
  assert.equal(v.pack, 'chakki');
  assert.equal(v.counters, 5);
  assert.ok(v.expires_at);
});

test('v2 lifetime key (exp null) never expires; public key \\n escapes normalized', () => {
  process.env.LICENSE_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' }).replace(/\n/g, '\\n');
  const key = makeV2Key({ v: 2, code: 'ALL', exp: null, counters: 3, hwid: '', iat: 1 }, privateKey);
  const v = licenseCrypto.verifyLicenseKeyV2(key, 'dev');
  assert.equal(v.ok, true);
  assert.equal(v.expires_at, null);
  process.env.LICENSE_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
});

test('license key hash/mask never expose the raw key', () => {
  const h = licenseCrypto.licenseKeyHash(' MBA2.secret ');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, licenseCrypto.licenseKeyHash('MBA2.secret'));
  assert.ok(!licenseCrypto.maskLicenseKey('MBA2.abcdefghijklmnop').includes('abcdefgh'));
});

// ---------- license state machine ----------

const NOW = Date.parse('2026-12-20T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

test('licenseState: no license / suspended / unknown status block; data kept', () => {
  assert.equal(licenseState(null, NOW).reason, 'no_license');
  assert.equal(licenseState({ status: 'suspended', expires_at: iso(NOW + 86400000) }, NOW).ok, false);
  assert.equal(licenseState({ status: 'revoked', expires_at: iso(NOW + 86400000) }, NOW).ok, false);
  assert.equal(licenseState({ status: '', expires_at: null }, NOW).ok, false);
});

test('licenseState: active, grace window, past-grace expiry, lifetime', () => {
  assert.equal(GRACE_DAYS, 7);
  assert.equal(licenseState({ status: 'active', expires_at: iso(NOW + 86400000) }, NOW).state, 'active');
  const grace = licenseState({ status: 'active', expires_at: iso(NOW - 3 * 86400000) }, NOW);
  assert.equal(grace.ok, true);
  assert.equal(grace.in_grace, true);
  const past = licenseState({ status: 'active', expires_at: iso(NOW - 8 * 86400000) }, NOW);
  assert.equal(past.ok, false);
  assert.equal(past.reason, 'expired');
  assert.equal(licenseState({ status: 'active', expires_at: null }, NOW).ok, true);
});

test('trial packs are a closed allowlist', () => {
  assert.ok(TRIAL_PACKS.has('grocery'));
  assert.ok(TRIAL_PACKS.has('chakki'));
  assert.ok(!TRIAL_PACKS.has('bogus-pack'));
  assert.ok(!TRIAL_PACKS.has(''));
});

// ---------- permissions ----------

test('sanitizePermissionMatrix accepts array and object forms', () => {
  const a = sanitizePermissionMatrix({ cashier: ['discount'], manager: { void: true, refund: false } });
  assert.deepEqual(a.errors, []);
  assert.deepEqual(a.matrix.cashier, ['discount']);
  assert.deepEqual(a.matrix.manager, ['void']);
});

test('sanitizePermissionMatrix rejects unknown role/permission and stored wildcard', () => {
  assert.ok(sanitizePermissionMatrix({ superuser: [] }).errors.length > 0);
  assert.ok(sanitizePermissionMatrix({ cashier: ['fly'] }).errors.length > 0);
  assert.ok(sanitizePermissionMatrix({ cashier: ['*'] }).errors.length > 0);
  assert.ok(sanitizePermissionMatrix({ cashier: 'discount' }).errors.length > 0);
  assert.ok(KNOWN_PERMISSIONS.includes('write-off'));
});

// ---------- users ----------

test('wouldRemoveLastAdmin guards demote/deactivate of the sole admin', () => {
  const sole = [{ id: 1, role: 'admin', is_active: true }, { id: 2, role: 'cashier', is_active: true }];
  assert.equal(wouldRemoveLastAdmin(sole, 1, { role: 'cashier' }), true);
  assert.equal(wouldRemoveLastAdmin(sole, 1, { is_active: false }), true);
  assert.equal(wouldRemoveLastAdmin(sole, 1, { role: 'admin' }), false);
  assert.equal(wouldRemoveLastAdmin(sole, 2, { is_active: false }), false);
  const two = [...sole, { id: 3, role: 'admin', is_active: true }];
  assert.equal(wouldRemoveLastAdmin(two, 1, { is_active: false }), false);
  assert.equal(MIN_PASSWORD_LENGTH, 8);
});

// ---------- auth lockout ----------

test('auth lockout: 5 failures lock, success clears', () => {
  const key = authRoutes.lockoutKey('pin', '7:1.2.3.4');
  authRoutes.clearFailures(key);
  for (let i = 0; i < authRoutes.MAX_FAILURES - 1; i++) authRoutes.recordFailure(key);
  assert.equal(authRoutes.isLockedOut(key), false);
  authRoutes.recordFailure(key);
  assert.equal(authRoutes.isLockedOut(key), true);
  authRoutes.clearFailures(key);
  assert.equal(authRoutes.isLockedOut(key), false);
  assert.notEqual(authRoutes.lockoutKey('pin', '7:1.2.3.4'), authRoutes.lockoutKey('pin', '8:1.2.3.4'));
});

// ---------- settings ----------

test('settingWriteError validates tax_rate and size caps', () => {
  assert.equal(settingWriteError('tax_rate', '18'), null);
  assert.equal(settingWriteError('tax_rate', 0), null);
  assert.ok(settingWriteError('tax_rate', 'abc'));
  assert.ok(settingWriteError('tax_rate', '-5'));
  assert.ok(settingWriteError('tax_rate', '150'));
  assert.ok(settingWriteError('logo_url', 'x'.repeat(5_000_001)));
  assert.equal(settingWriteError('logo_url', 'data:image/png;base64,abc'), null);
  assert.ok(settingWriteError('sidebar_bg_image', 'x'.repeat(5_000_001)));
  assert.equal(settingWriteError('sidebar_bg_image', 'data:image/png;base64,abc'), null);
  assert.ok(settingWriteError('store_name', 'x'.repeat(201)));
  assert.equal(settingWriteError('receipt_header', 'Thank you'), null);
});

test('blocked setting keys cover billing, license/trial machinery and permissions', () => {
  for (const k of ['subscription_status', 'subscription_expiry', 'license_status', 'trial_started_at', 'trial_device_id', 'permissions', 'last_close_date']) {
    assert.equal(isBlockedSettingKey(k), true, k);
  }
  for (const k of ['store_name', 'tax_rate', 'receipt_footer', 'business_pack', 'gemini_api_key']) {
    assert.equal(isBlockedSettingKey(k), false, k);
  }
});

test('secret settings are masked/redacted on every surface', () => {
  assert.equal(isSecretSettingKey('gemini_api_key'), true);
  assert.equal(isSecretSettingKey('alerts.wa_access_token'), true);
  assert.equal(isSecretSettingKey('manager_pin'), true);
  assert.equal(isSecretSettingKey('store_name'), false);
  const masked = settingsRowsToMaskedObject([
    { key: 'store_name', value: 'QA Shop' },
    { key: 'groq_api_key', value: 'gsk_secret' },
  ]);
  assert.equal(masked.store_name, 'QA Shop');
  assert.notEqual(masked.groq_api_key, 'gsk_secret');
  const redacted = redactSettingsRows([{ key: 'license_key', value: 'MBA2.x' }, { key: 'tax_rate', value: '5' }]);
  assert.equal(redacted[0].value, '');
  assert.equal(redacted[1].value, '5');
});

test('logo scale persistence regression (clamp 50..200)', () => {
  assert.equal(clampLogoScale(999), 200);
  assert.equal(clampLogoScale(10), 50);
  assert.equal(normalizeSettingValue('logo_scale', '150'), '150');
  assert.equal(normalizeSettingValue('store_name', 'QA Shop'), 'QA Shop');
});

// ---------- sync ----------

test('saleNeedsDiscountPermission mirrors the sales route (promo alone is not a discount)', () => {
  assert.equal(saleNeedsDiscountPermission({ discount: 10, items: [] }), true);
  assert.equal(saleNeedsDiscountPermission({ discount: 0, items: [{ line_discount: 5 }] }), true);
  assert.equal(saleNeedsDiscountPermission({ discount: 0, promo_code: 'EID10', items: [{}] }), false);
  assert.equal(saleNeedsDiscountPermission({ discount: 0, items: [{}] }), false);
  assert.equal(saleNeedsDiscountPermission(null), false);
});

test('saleItemAmount prefers stored total, falls back to qty*rate*multiplier-discount', () => {
  assert.equal(saleItemAmount({ total: 450, qty: 2, rate: 300, line_discount: 150 }), 450);
  assert.equal(saleItemAmount({ qty: 2, rate: 100, unit_multiplier: 12, line_discount: 50 }), 2350);
  assert.equal(saleItemAmount({ qty: 1, rate: 100 }), 100);
});

// ---------- backup ----------

test('backup roundtrip: settings object-map normalizes to rows; counts/amounts preserved', () => {
  const source = {
    products: [{ id: 1, name: 'Rice' }, { id: 2, name: 'Oil' }],
    sales: [{ id: 10, total: 1250.5 }, { id: 11, total: 749.5 }],
    settings: { store_name: 'QA Shop', tax_rate: '5' },
  };
  const normalized = normalizeRestoreTables(source);
  assert.deepEqual(normalized.settings, [
    { key: 'store_name', value: 'QA Shop' },
    { key: 'tax_rate', value: '5' },
  ]);
  const before = summarizeBackup({ ...source, settings: normalized.settings });
  const after = summarizeBackup(normalized);
  assert.deepEqual(after, before);
  assert.equal(after.sales_total, 2000);
  assert.equal(after.counts.products, 2);
});

test('idKey normalizes numeric/string ids for FK remapping', () => {
  assert.equal(idKey(5), idKey('5'));
  assert.equal(idKey(null), null);
});

test('DELETE_ORDER covers every restorable table except settings/employees (handled specially)', () => {
  const del = new Set(DELETE_ORDER);
  for (const t of TENANT_TABLES) {
    if (t === 'settings' || t === 'employees') continue;
    assert.ok(del.has(t), `missing delete order for ${t}`);
  }
  // Children before parents spot checks.
  assert.ok(DELETE_ORDER.indexOf('sale_items') < DELETE_ORDER.indexOf('sales'));
  assert.ok(DELETE_ORDER.indexOf('sales') < DELETE_ORDER.indexOf('products'));
  assert.ok(DELETE_ORDER.indexOf('students') < DELETE_ORDER.indexOf('classrooms'));
});

// ---------- import ----------

test('parseDate rejects rollover dates, accepts DD/MM/YYYY and serials', () => {
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('2026-02-31'), null);
  assert.equal(parseDate('2026-13-01'), null);
  assert.equal(parseDate('05/06/2026'), '2026-06-05');
  assert.equal(parseDate('2026-06-05'), '2026-06-05');
  assert.equal(parseDate('not-a-date'), null);
  assert.equal(parseDate(46000), '2025-12-09');
});

test('parseNumber handles commas and rejects junk', () => {
  assert.equal(parseNumber('1,250'), 1250);
  assert.equal(parseNumber(''), null);
  assert.ok(Number.isNaN(parseNumber('abc')));
});

test('canonHeader maps aliases to canonical keys', () => {
  assert.equal(canonHeader('Sale Price'), 'sale_price');
  assert.equal(canonHeader('Medicine Name'), 'name');
  assert.equal(canonHeader('Guardian Phone'), 'guardian_phone');
});

test('validateRows reports per-row errors and keeps good rows', () => {
  const headers = ['name', 'sale_price', 'stock_qty', 'sku', 'barcode'];
  const rows = [
    { rowNum: 2, cells: ['Rice', '500', '10', 'SKU-1', '111'] },
    { rowNum: 3, cells: ['', '500', '10', 'SKU-2', '222'] },
    { rowNum: 4, cells: ['Oil', '-5', '10', 'SKU-3', '333'] },
    { rowNum: 5, cells: ['Tea', 'abc', '10', 'SKU-4', '444'] },
    { rowNum: 6, cells: ['Sugar', '200', '5', 'SKU-1', '555'] },
    { rowNum: 7, cells: ['Salt', '50', '5', 'SKU-9', '111'] },
  ];
  const { valid, errors } = validateRows('products', headers, rows);
  assert.deepEqual(valid.map((v) => v.rowNum), [2]);
  const byRow = (r) => errors.filter((e) => e.row === r);
  assert.equal(byRow(3)[0].field, 'name');
  assert.equal(byRow(4)[0].field, 'sale_price');
  assert.equal(byRow(5)[0].field, 'sale_price');
  assert.equal(byRow(6)[0].field, 'sku');
  assert.equal(byRow(7)[0].field, 'barcode');
});

test('validateRows catches duplicate student admission_no in file', () => {
  const headers = ['full_name', 'father_name', 'guardian_phone', 'admission_no'];
  const rows = [
    { rowNum: 2, cells: ['Ali', 'Aslam', '03001', 'ADM-1'] },
    { rowNum: 3, cells: ['Fatima', 'Tariq', '03002', 'ADM-1'] },
  ];
  const { valid, errors } = validateRows('students', headers, rows);
  assert.equal(valid.length, 1);
  assert.equal(errors[0].field, 'admission_no');
  assert.equal(errors[0].row, 3);
});

// ---------- subscription truth + date-aware gate (regression) ----------

test('subscription truth: lapsed trial is expired, suspended wins, trial is +30d', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  assert.equal(TRIAL_DAYS, 30);
  assert.equal(trialExpiryFrom('2026-12-19T00:00:00.000Z'), '2027-01-18T00:00:00.000Z');
  assert.equal(effectiveSubscriptionStatus({ status: 'trial', expires_at: '2027-01-18T00:00:00Z', tenant_status: 'trial' }, now), 'trial');
  assert.equal(effectiveSubscriptionStatus({ status: 'trial', expires_at: '2026-12-01T00:00:00Z', tenant_status: 'trial' }, now), 'expired');
  assert.equal(effectiveSubscriptionStatus({ status: 'active', expires_at: '2027-06-01T00:00:00Z', tenant_status: 'suspended' }, now), 'suspended');
});

test('date-aware gate skip list: settings/license/billing reachable, business routes gated', () => {
  for (const p of ['/settings', '/license/activate', '/billing/status', '/billing/renew-request', '/auth/login', '/auth/pin-login', '/health']) {
    assert.equal(subscriptionSkipped(p), true, p);
  }
  for (const p of ['/sales', '/sync/push', '/users', '/backup/export', '/import/products']) {
    assert.equal(subscriptionSkipped(p), false, p);
  }
});

// ---------- PIN persistence + seed password (regression) ----------

test('PIN format: 4-6 digits only', () => {
  assert.equal(validPinFormat('1234'), true);
  assert.equal(validPinFormat('123456'), true);
  assert.equal(validPinFormat('123'), false);
  assert.equal(validPinFormat('1234567'), false);
  assert.equal(validPinFormat('12a4'), false);
});

test('fallback user merge: PIN keep/clear/set and password keep semantics', async () => {
  const base = { id: 'usr_cashier', username: 'cashier', role: 'cashier', pin_hash: 'oldhash', password_hash: 'pwh', password_salt: 's' };
  const keep = userPin.mergeFallbackUser(base, { role: 'manager' }, undefined, undefined);
  assert.equal(keep.pin_hash, 'oldhash');
  assert.equal(keep.password_hash, 'pwh');
  assert.equal(keep.role, 'manager');
  const cleared = userPin.mergeFallbackUser(base, {}, null, undefined);
  assert.equal('pin_hash' in cleared, false);
  const hash = await userPin.hashPin('cashier', '4321');
  const set = userPin.mergeFallbackUser(base, {}, hash, undefined);
  assert.equal(set.pin_hash, hash);
  assert.equal(await userPin.verifyFallbackPin(set, '4321'), true);
  assert.equal(await userPin.verifyFallbackPin(set, '0000'), false);
  assert.equal(await userPin.verifyFallbackPin({ ...set, is_active: false }, '4321'), false);
});

test('seed password provisioning: seed usernames only, never overwrites', () => {
  assert.equal(userPin.shouldProvisionSeedPassword({ username: 'admin' }, 'admin'), true);
  assert.equal(userPin.shouldProvisionSeedPassword({ username: 'admin', password_hash: 'x' }, 'admin'), false);
  assert.equal(userPin.shouldProvisionSeedPassword({ username: 'ahmed' }, 'ahmed'), false);
  assert.equal(userPin.shouldProvisionSeedPassword(null, 'admin'), false);
});

test('fallback password verify + public shape strips secrets', async () => {
  const pair = await userPin.makePasswordHash('correct horse');
  const row = { username: 'admin', is_active: true, pin_hash: 'ph', ...pair };
  assert.equal(await userPin.verifyFallbackPassword(row, 'correct horse'), true);
  assert.equal(await userPin.verifyFallbackPassword(row, 'wrong'), false);
  assert.equal(await userPin.verifyFallbackPassword({ ...row, is_active: false }, 'correct horse'), false);
  const pub = userPin.publicFallbackUser(row);
  assert.equal(pub.has_pin, true);
  assert.equal('pin_hash' in pub, false);
  assert.equal('password_hash' in pub, false);
  assert.equal('password_salt' in pub, false);
});
