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
