import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampLogoScale,
  logoScaleFromSettings,
  scaledLogoDims,
  validateLogoFile,
  downscaledDims,
  LOGO_MAX_INPUT_BYTES,
} from './logo.js';

test('clampLogoScale clamps to 50..200 and defaults junk to 100', () => {
  assert.equal(clampLogoScale(100), 100);
  assert.equal(clampLogoScale(50), 50);
  assert.equal(clampLogoScale(200), 200);
  assert.equal(clampLogoScale(10), 50);
  assert.equal(clampLogoScale(999), 200);
  assert.equal(clampLogoScale('150'), 150);
  assert.equal(clampLogoScale('abc'), 100);
  assert.equal(clampLogoScale(undefined), 100);
  assert.equal(clampLogoScale(null), 100);
});

test('logoScaleFromSettings reads store value, clamps, defaults 100', () => {
  assert.equal(logoScaleFromSettings({ logo_scale: '175' }), 175);
  assert.equal(logoScaleFromSettings({ logo_scale: 30 }), 50);
  assert.equal(logoScaleFromSettings({}), 100);
  assert.equal(logoScaleFromSettings(null), 100);
  assert.equal(logoScaleFromSettings({ logo_scale: '' }), 100);
});

test('scaledLogoDims scales receipt/invoice base boxes', () => {
  // 80mm receipt base: max 150x48
  assert.deepEqual(scaledLogoDims(150, 48, 100), { width: 150, height: 48 });
  assert.deepEqual(scaledLogoDims(150, 48, 200), { width: 300, height: 96 });
  assert.deepEqual(scaledLogoDims(150, 48, 50), { width: 75, height: 24 });
  // A4 invoice base: 56x56
  assert.deepEqual(scaledLogoDims(56, 56, 150), { width: 84, height: 84 });
  // out-of-range scale is clamped before scaling
  assert.deepEqual(scaledLogoDims(56, 56, 500), { width: 112, height: 112 });
});

test('validateLogoFile accepts PNG/JPG/WebP incl. large files, rejects others', () => {
  assert.equal(validateLogoFile({ type: 'image/png', size: 5 * 1024 * 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/jpeg', size: 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/webp', size: 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/gif', size: 1024 }).ok, false);
  assert.equal(validateLogoFile({ type: 'application/pdf', size: 1024 }).ok, false);
  assert.equal(validateLogoFile({ type: 'image/png', size: LOGO_MAX_INPUT_BYTES + 1 }).ok, false);
  assert.equal(validateLogoFile(null).ok, false);
});

test('downscaledDims caps longest side at 1024 and keeps small images', () => {
  assert.deepEqual(downscaledDims(4000, 2000), { width: 1024, height: 512, scaled: true });
  assert.deepEqual(downscaledDims(800, 2400), { width: 341, height: 1024, scaled: true });
  assert.deepEqual(downscaledDims(512, 512), { width: 512, height: 512, scaled: false });
  assert.deepEqual(downscaledDims(1024, 300), { width: 1024, height: 300, scaled: false });
});
