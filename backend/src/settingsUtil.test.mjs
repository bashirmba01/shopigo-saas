import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampLogoScale, normalizeSettingValue, isLoyaltyEnabledSetting } from './settingsUtil.js';

test('clampLogoScale clamps to 50..200', () => {
  assert.equal(clampLogoScale(100), 100);
  assert.equal(clampLogoScale(0), 50);
  assert.equal(clampLogoScale(500), 200);
  assert.equal(clampLogoScale('175'), 175);
  assert.equal(clampLogoScale('junk'), 100);
});

test('normalizeSettingValue clamps logo_scale and stringifies others', () => {
  assert.equal(normalizeSettingValue('logo_scale', 999), '200');
  assert.equal(normalizeSettingValue('logo_scale', 20), '50');
  assert.equal(normalizeSettingValue('logo_scale', '150'), '150');
  assert.equal(normalizeSettingValue('store_name', 'QA Shop'), 'QA Shop');
  assert.equal(normalizeSettingValue('store_name', null), '');
  assert.equal(normalizeSettingValue('logo_url', undefined), '');
});

test('normalizeSettingValue slip header keys', () => {
  assert.equal(normalizeSettingValue('slip_brand_name_scale', 500), '300');
  assert.equal(normalizeSettingValue('slip_brand_name_scale', 50), '100');
  assert.equal(normalizeSettingValue('slip_brand_name_scale', '250'), '250');
  assert.equal(normalizeSettingValue('slip_header_image_scale', 400), '300');
  assert.equal(normalizeSettingValue('slip_header_image_scale', 10), '50');
  assert.equal(normalizeSettingValue('slip_header_mode', 'custom_image'), 'custom_image');
  assert.equal(normalizeSettingValue('slip_header_mode', 'banner'), 'logo_brand');
  assert.equal(normalizeSettingValue('slip_header_align', 'left'), 'left');
  assert.equal(normalizeSettingValue('slip_header_align', 'middle'), 'center');
  assert.equal(normalizeSettingValue('slip_brand_bold', false), 'false');
  assert.equal(normalizeSettingValue('slip_brand_bold', '0'), 'false');
  assert.equal(normalizeSettingValue('slip_brand_bold', true), 'true');
  assert.equal(normalizeSettingValue('slip_brand_bold', ''), 'true');
  assert.equal(normalizeSettingValue('slip_header_image', 'data:image/png;base64,x'), 'data:image/png;base64,x');
});

test('normalizeSettingValue sidebar background keys', () => {
  assert.equal(normalizeSettingValue('sidebar_bg_mode', 'custom_image'), 'custom_image');
  assert.equal(normalizeSettingValue('sidebar_bg_mode', 'logo'), 'logo');
  assert.equal(normalizeSettingValue('sidebar_bg_mode', 'brand'), 'brand');
  assert.equal(normalizeSettingValue('sidebar_bg_mode', 'none'), 'none');
  assert.equal(normalizeSettingValue('sidebar_bg_mode', 'banner'), 'default');
  assert.equal(normalizeSettingValue('sidebar_bg_mode', ''), 'default');
  assert.equal(normalizeSettingValue('sidebar_bg_visibility', 150), '100');
  assert.equal(normalizeSettingValue('sidebar_bg_visibility', -5), '0');
  assert.equal(normalizeSettingValue('sidebar_bg_visibility', 0), '0');
  assert.equal(normalizeSettingValue('sidebar_bg_visibility', '40'), '40');
  assert.equal(normalizeSettingValue('sidebar_bg_visibility', 'junk'), '100');
  assert.equal(normalizeSettingValue('sidebar_bg_image', 'data:image/png;base64,x'), 'data:image/png;base64,x');
  assert.equal(normalizeSettingValue('sidebar_bg_image', undefined), '');
});

test('isLoyaltyEnabledSetting: only explicit off values disable', () => {
  for (const off of ['false', 'FALSE', '0', 'no', 'off', false]) {
    assert.equal(isLoyaltyEnabledSetting(off), false, `off: ${String(off)}`);
  }
  for (const on of ['true', '1', 'yes', 'on', true, undefined, null, '']) {
    assert.equal(isLoyaltyEnabledSetting(on), true, `on: ${String(on)}`);
  }
});

test('normalizeSettingValue loyalty keys (Settings UI wiring)', () => {
  assert.equal(normalizeSettingValue('loyalty_enabled', false), 'false');
  assert.equal(normalizeSettingValue('loyalty_enabled', 'off'), 'false');
  assert.equal(normalizeSettingValue('loyalty_enabled', 'true'), 'true');
  assert.equal(normalizeSettingValue('loyalty_enabled', ''), 'true');
  assert.equal(normalizeSettingValue('loyalty_rate', '250'), '250');
  assert.equal(normalizeSettingValue('loyalty_rate', 0), '100');
  assert.equal(normalizeSettingValue('loyalty_rate', 'junk'), '100');
  assert.equal(normalizeSettingValue('loyalty_point_value', '2.5'), '2.5');
  assert.equal(normalizeSettingValue('loyalty_point_value', 0), '1');
  assert.equal(normalizeSettingValue('loyalty_min_redeem', '50'), '50');
  assert.equal(normalizeSettingValue('loyalty_min_redeem', -5), '0');
  assert.equal(normalizeSettingValue('loyalty_expiry_days', '365'), '365');
  assert.equal(normalizeSettingValue('loyalty_expiry_days', 'junk'), '0');
});
