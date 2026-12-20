import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHeaderMode,
  clampBrandNameScale,
  clampHeaderImageScale,
  normalizeHeaderAlign,
  normalizeBrandBold,
  brandNameFontPx,
  resolveSlipHeader,
  headerAlignClasses,
} from './slipHeader.js';

test('header mode defaults to logo_brand and rejects junk', () => {
  assert.equal(normalizeHeaderMode('logo'), 'logo');
  assert.equal(normalizeHeaderMode('custom_image'), 'custom_image');
  assert.equal(normalizeHeaderMode(''), 'logo_brand');
  assert.equal(normalizeHeaderMode(undefined), 'logo_brand');
  assert.equal(normalizeHeaderMode('banner'), 'logo_brand');
});

test('brand name scale clamps to 100-300', () => {
  assert.equal(clampBrandNameScale(100), 100);
  assert.equal(clampBrandNameScale(300), 300);
  assert.equal(clampBrandNameScale(999), 300);
  assert.equal(clampBrandNameScale(50), 100);
  assert.equal(clampBrandNameScale('250'), 250);
  assert.equal(clampBrandNameScale(''), 100);
  assert.equal(clampBrandNameScale(null), 100);
});

test('brand name font px scales from base', () => {
  assert.equal(brandNameFontPx(18, 100), 18);
  assert.equal(brandNameFontPx(18, 200), 36);
  assert.equal(brandNameFontPx(18, 300), 54);
  assert.equal(brandNameFontPx(24, 150), 36);
});

test('header image scale clamps to 50-300', () => {
  assert.equal(clampHeaderImageScale(50), 50);
  assert.equal(clampHeaderImageScale(400), 300);
  assert.equal(clampHeaderImageScale(10), 50);
  assert.equal(clampHeaderImageScale(''), 100);
});

test('align and bold normalization', () => {
  assert.equal(normalizeHeaderAlign('left'), 'left');
  assert.equal(normalizeHeaderAlign('middle'), 'center');
  assert.equal(normalizeBrandBold(undefined), true);
  assert.equal(normalizeBrandBold(false), false);
  assert.equal(normalizeBrandBold('false'), false);
  assert.equal(normalizeBrandBold('true'), true);
  assert.equal(normalizeBrandBold('0'), false);
});

test('resolve: default store prints logo + brand name', () => {
  const h = resolveSlipHeader({ store_logo: 'data:image/png;base64,x', logo_scale: 150 });
  assert.equal(h.mode, 'logo_brand');
  assert.equal(h.showLogo, true);
  assert.equal(h.showBrandName, true);
  assert.equal(h.showCustomImage, false);
  assert.equal(h.logoScale, 150);
  assert.equal(h.align, 'center');
});

test('resolve: logo mode without a logo falls back to brand name (never blank)', () => {
  const h = resolveSlipHeader({ slip_header_mode: 'logo' });
  assert.equal(h.mode, 'brand');
  assert.equal(h.showLogo, false);
  assert.equal(h.showBrandName, true);
});

test('resolve: brand mode hides logo even when uploaded', () => {
  const h = resolveSlipHeader({ slip_header_mode: 'brand', store_logo: 'data:x' });
  assert.equal(h.showLogo, false);
  assert.equal(h.showBrandName, true);
});

test('resolve: custom image mode shows image only', () => {
  const h = resolveSlipHeader({
    slip_header_mode: 'custom_image',
    slip_header_image: 'data:image/png;base64,y',
    slip_header_image_scale: 200,
    store_logo: 'data:x',
  });
  assert.equal(h.showCustomImage, true);
  assert.equal(h.showLogo, false);
  assert.equal(h.showBrandName, false);
  assert.equal(h.customImageScale, 200);
});

test('resolve: custom image mode without image falls back to logo + name', () => {
  const h = resolveSlipHeader({ slip_header_mode: 'custom_image', store_logo: 'data:x' });
  assert.equal(h.mode, 'logo_brand');
  assert.equal(h.showLogo, true);
  assert.equal(h.showBrandName, true);
});

test('resolve: logo_enabled=false hides logo in logo_brand mode', () => {
  const h = resolveSlipHeader({ store_logo: 'data:x', logo_enabled: false });
  assert.equal(h.showLogo, false);
  assert.equal(h.showBrandName, true);
});

test('resolve: brand scale/bold/align pass through with clamps', () => {
  const h = resolveSlipHeader({
    slip_brand_name_scale: 500,
    slip_brand_bold: 'false',
    slip_header_align: 'left',
  });
  assert.equal(h.brandNameScale, 300);
  assert.equal(h.brandBold, false);
  assert.equal(h.align, 'left');
});

test('align classes map correctly', () => {
  assert.deepEqual(headerAlignClasses('left'), { block: 'text-left', row: 'justify-start' });
  assert.deepEqual(headerAlignClasses('right'), { block: 'text-right', row: 'justify-end' });
  assert.deepEqual(headerAlignClasses('center'), { block: 'text-center', row: 'justify-center' });
  assert.deepEqual(headerAlignClasses('junk'), { block: 'text-center', row: 'justify-center' });
});
