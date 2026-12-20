import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampLogoScale, normalizeSettingValue } from './settingsUtil.js';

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
