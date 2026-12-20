// Customizable sidebar background: resolver vectors + wiring.
// Modes: Default Art | Custom Image | Logo | Brand Name | None.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SIDEBAR_BG_MODES,
  normalizeSidebarBgMode,
  clampSidebarBgVisibility,
  resolveSidebarBg,
  cssImageValue,
  sidebarBgStyleVars,
} from './sidebarBg.js';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = src('../index.css');
const shell = src('../components/Shell.jsx');
const settings = src('../pages/Settings.jsx');
const i18n = src('../i18n.js');
const fallback = src('../offline/cloudFallback.js');

test('normalize/clamp: modes and visibility', () => {
  assert.deepEqual(SIDEBAR_BG_MODES, ['default', 'custom_image', 'logo', 'brand', 'none']);
  assert.equal(normalizeSidebarBgMode('custom_image'), 'custom_image');
  assert.equal(normalizeSidebarBgMode('none'), 'none');
  assert.equal(normalizeSidebarBgMode('banner'), 'default');
  assert.equal(normalizeSidebarBgMode(undefined), 'default');
  assert.equal(clampSidebarBgVisibility(0), 0);
  assert.equal(clampSidebarBgVisibility(150), 100);
  assert.equal(clampSidebarBgVisibility(-5), 0);
  assert.equal(clampSidebarBgVisibility('40'), 40);
  assert.equal(clampSidebarBgVisibility('junk'), 100);
  assert.equal(clampSidebarBgVisibility(''), 100);
  assert.equal(clampSidebarBgVisibility(null), 100);
});

test('resolve: default art and none', () => {
  const d = resolveSidebarBg({});
  assert.equal(d.effectiveMode, 'default');
  assert.equal(d.imageUrl, '/sidebar-art.webp');
  assert.equal(d.showImage, true);
  assert.equal(d.visibility, 100);

  const n = resolveSidebarBg({ sidebar_bg_mode: 'none', sidebar_bg_visibility: 80 });
  assert.equal(n.effectiveMode, 'none');
  assert.equal(n.showImage, false);
  assert.equal(n.showBrand, false);
  assert.equal(n.imageUrl, '');
});

test('resolve: custom image, missing-image fallback', () => {
  const c = resolveSidebarBg({ sidebar_bg_mode: 'custom_image', sidebar_bg_image: 'data:image/png;base64,x', sidebar_bg_visibility: 60 });
  assert.equal(c.effectiveMode, 'custom_image');
  assert.equal(c.imageUrl, 'data:image/png;base64,x');
  assert.equal(c.visibility, 60);

  const missing = resolveSidebarBg({ sidebar_bg_mode: 'custom_image', sidebar_bg_image: '' });
  assert.equal(missing.effectiveMode, 'default');
  assert.equal(missing.fallbackReason, 'custom_image_missing');
  assert.equal(missing.imageUrl, '/sidebar-art.webp');
});

test('resolve: logo mode, no-logo fallback to Default Art', () => {
  const l = resolveSidebarBg({ sidebar_bg_mode: 'logo' }, { storeLogo: 'data:image/png;base64,logo', storeName: 'QA Shop' });
  assert.equal(l.effectiveMode, 'logo');
  assert.equal(l.imageUrl, 'data:image/png;base64,logo');

  const noLogo = resolveSidebarBg({ sidebar_bg_mode: 'logo' }, { storeLogo: '', storeName: 'QA Shop' });
  assert.equal(noLogo.effectiveMode, 'default');
  assert.equal(noLogo.fallbackReason, 'logo_missing');
});

test('resolve: brand watermark, blank-name fallback, subtle opacity', () => {
  const b = resolveSidebarBg({ sidebar_bg_mode: 'brand', sidebar_bg_visibility: 100 }, { storeName: 'Al-Madina Store' });
  assert.equal(b.effectiveMode, 'brand');
  assert.equal(b.showBrand, true);
  assert.equal(b.showImage, false);
  assert.equal(b.brandName, 'Al-Madina Store');
  assert.ok(Math.abs(b.brandOpacity - 0.18) < 1e-9);

  const half = resolveSidebarBg({ sidebar_bg_mode: 'brand', sidebar_bg_visibility: 50 }, { storeName: 'QA' });
  assert.ok(Math.abs(half.brandOpacity - 0.09) < 1e-9);

  const blank = resolveSidebarBg({ sidebar_bg_mode: 'brand' }, { storeName: '  ' });
  assert.equal(blank.effectiveMode, 'default');
  assert.equal(blank.fallbackReason, 'brand_missing');
});

test('css vars: image/opacity/size/position per mode, url escaping', () => {
  assert.equal(cssImageValue('data:image/png;base64,abc'), 'url("data:image/png;base64,abc")');
  assert.equal(cssImageValue(''), 'none');
  assert.equal(cssImageValue('a"b'), 'url("a\\"b")');

  const d = sidebarBgStyleVars(resolveSidebarBg({}), '/sidebar-art.webp');
  assert.equal(d['--sidebar-bg-image'], 'url("/sidebar-art.webp")');
  assert.equal(d['--sidebar-bg-opacity'], '1');
  assert.equal(d['--sidebar-bg-size'], 'cover');
  assert.equal(d['--sidebar-bg-position'], 'right bottom');
  assert.equal(d['--sidebar-bg-position-rtl'], 'left bottom');

  const logo = sidebarBgStyleVars(
    resolveSidebarBg({ sidebar_bg_mode: 'logo', sidebar_bg_visibility: 25 }, { storeLogo: 'data:x' }),
    'data:x'
  );
  assert.equal(logo['--sidebar-bg-size'], 'min(78%, 190px) auto');
  assert.equal(logo['--sidebar-bg-position'], 'right 12px bottom 18%');
  assert.equal(logo['--sidebar-bg-position-rtl'], 'left 12px bottom 18%');
  assert.equal(logo['--sidebar-bg-opacity'], '0.25');

  const none = sidebarBgStyleVars(resolveSidebarBg({ sidebar_bg_mode: 'none' }), '');
  assert.equal(none['--sidebar-bg-image'], 'none');
});

test('css: art layer consumes vars, overlay + watermark keep nav AA', () => {
  assert.match(css, /background-image:\s*var\(--sidebar-bg-image, url\('\/sidebar-art\.webp'\)\)/);
  assert.match(css, /opacity:\s*var\(--sidebar-bg-opacity, 1\)/);
  assert.match(css, /background-size:\s*var\(--sidebar-bg-size, cover\)/);
  assert.match(css, /\[dir="rtl"\] \.sidebar-art::before\s*\{[^}]*--sidebar-bg-position-rtl/);
  // Dark glass overlay unchanged (AA under every mode)
  assert.match(css, /rgba\(5, 10, 8, 0\.88\)/);
  assert.match(css, /rgba\(5, 10, 8, 0\.55\)/);
  assert.match(css, /\.sidebar-art \.nav-item-inactive\s*\{[^}]*color:\s*#d7e2da/);
  // Brand watermark behind content
  assert.match(css, /\.sidebar-art \.sidebar-brand-watermark\s*\{[^}]*position:\s*absolute[^}]*z-index:\s*1/);
  assert.match(css, /\.sidebar-art > \*\s*\{[^}]*z-index:\s*2/);
});

test('shell: both sidebars apply resolved background + watermark', () => {
  const asides = shell.match(/<aside className="[^"]*sidebar-art[^"]*" data-sidebar-bg-mode=\{sidebarBg\.effectiveMode\} style=\{sidebarBgStyle\}/g) || [];
  assert.equal(asides.length, 2, `expected 2 wired asides, got ${asides.length}`);
  assert.match(shell, /resolveSidebarBg\(s, \{/);
  assert.match(shell, /sidebarBgStyleVars\(sidebarBg, assetUrl\(sidebarBg\.imageUrl\)\)/);
  assert.match(shell, /sidebar-brand-watermark/);
  assert.match(shell, /SIDEBAR_BG_STORAGE_KEYS\.mode/);
});

test('settings: section, modes, upload, slider, preview, persistence', () => {
  assert.match(settings, /cfg\.sidebarBg\.title/);
  for (const id of ['default', 'custom_image', 'logo', 'brand', 'none']) {
    assert.match(settings, new RegExp(`id: '${id}'`), `mode ${id}`);
  }
  assert.match(settings, /persistSidebarBg\(\{ mode: m\.id \}\)/);
  assert.match(settings, /persistSidebarBg\(\{ image: val \|\| '' \}\)/);
  assert.match(settings, /persistSidebarBg\(\{ visibility: e\.target\.value \}\)/);
  assert.match(settings, /sidebar_bg_mode: next\.mode/);
  assert.match(settings, /sidebar_bg_image: next\.image/);
  assert.match(settings, /sidebar_bg_visibility: next\.visibility/);
  assert.match(settings, /s\?\.sidebar_bg_mode/);
  // Custom upload reuses the downscale ImageUpload (<=10MB, 1024px)
  const uploadBlock = settings.slice(settings.indexOf("sidebarBgMode === 'custom_image'"));
  assert.match(uploadBlock, /<ImageUpload\s+downscale/);
  // Live preview mini-sidebar with the same art classes + vars
  assert.match(settings, /sidebarBgPreviewStyle/);
  assert.match(settings, /data-sidebar-bg-mode=\{sidebarBgPreview\.effectiveMode\}/);
  assert.match(settings, /cfg\.sidebarBg\.preview/);
  assert.match(settings, /cfg\.sidebarBg\.logoMissing/);
});

test('i18n: sidebar background labels in en, ur and ur-roman', () => {
  const keys = [
    'cfg.sidebarBg.title', 'cfg.sidebarBg.desc', 'cfg.sidebarBg.default',
    'cfg.sidebarBg.custom', 'cfg.sidebarBg.logo', 'cfg.sidebarBg.brand',
    'cfg.sidebarBg.none', 'cfg.sidebarBg.visibility', 'cfg.sidebarBg.preview',
    'cfg.sidebarBg.logoMissing', 'cfg.sidebarBg.upload',
  ];
  for (const k of keys) {
    const hits = i18n.split(`'${k}'`).length - 1;
    assert.ok(hits >= 3, `${k} should exist in en/ur/ur-roman, found ${hits}`);
  }
  assert.match(i18n, /'cfg\.sidebarBg\.custom': 'Custom Tasveer'/);
  assert.match(i18n, /'cfg\.sidebarBg\.brand': 'Brand Naam'/);
  assert.match(i18n, /'cfg\.sidebarBg\.title': 'سائیڈبار پس منظر'/);
});

test('fallback: sidebar background settings parity (mode/visibility/image cap)', () => {
  assert.match(fallback, /k === 'sidebar_bg_mode'/);
  assert.match(fallback, /\['default', 'custom_image', 'logo', 'brand', 'none'\]\.includes\(v\) \? v : 'default'/);
  assert.match(fallback, /k === 'sidebar_bg_visibility'/);
  assert.match(fallback, /k === 'sidebar_bg_image' && String\(v \?\? ''\)\.length > 5_000_000/);
});
