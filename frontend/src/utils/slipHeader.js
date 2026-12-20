// POS slip header options: what prints at the top of the billing slip.
// Modes: Logo only | Brand Name only | Logo + Name | Custom Image.
// Pure helpers (no DOM except localStorage reads guarded by typeof window)
// so the rules are unit-testable under node --test.

import { clampLogoScale, logoScaleFromSettings } from './logo.js';

export const HEADER_MODES = ['logo', 'brand', 'logo_brand', 'custom_image'];
export const HEADER_MODE_DEFAULT = 'logo_brand';

export const BRAND_NAME_SCALE_MIN = 100;
export const BRAND_NAME_SCALE_MAX = 300;
export const BRAND_NAME_SCALE_DEFAULT = 100;

export const HEADER_IMAGE_SCALE_MIN = 50;
export const HEADER_IMAGE_SCALE_MAX = 300;
export const HEADER_IMAGE_SCALE_DEFAULT = 100;

export const HEADER_ALIGNS = ['left', 'center', 'right'];
export const HEADER_ALIGN_DEFAULT = 'center';

export const SLIP_HEADER_STORAGE_KEYS = {
  mode: 'shopigo_slip_header_mode',
  brandNameScale: 'shopigo_slip_brand_name_scale',
  brandBold: 'shopigo_slip_brand_bold',
  align: 'shopigo_slip_header_align',
  customImage: 'shopigo_slip_header_image',
  customImageScale: 'shopigo_slip_header_image_scale',
};

export function normalizeHeaderMode(value) {
  return HEADER_MODES.includes(value) ? value : HEADER_MODE_DEFAULT;
}

export function clampBrandNameScale(value) {
  if (value === null || value === undefined || value === '') return BRAND_NAME_SCALE_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return BRAND_NAME_SCALE_DEFAULT;
  return Math.min(BRAND_NAME_SCALE_MAX, Math.max(BRAND_NAME_SCALE_MIN, Math.round(n)));
}

export function clampHeaderImageScale(value) {
  if (value === null || value === undefined || value === '') return HEADER_IMAGE_SCALE_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return HEADER_IMAGE_SCALE_DEFAULT;
  return Math.min(HEADER_IMAGE_SCALE_MAX, Math.max(HEADER_IMAGE_SCALE_MIN, Math.round(n)));
}

export function normalizeHeaderAlign(value) {
  return HEADER_ALIGNS.includes(value) ? value : HEADER_ALIGN_DEFAULT;
}

/** Settings may store booleans as true/'true'/'1'; default true (bold). */
export function normalizeBrandBold(value) {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value === 'boolean') return value;
  return !['false', '0', 'no', 'off'].includes(String(value).toLowerCase());
}

/** Brand-name font size in px for a base size at the chosen scale %. */
export function brandNameFontPx(basePx, scale) {
  return Math.round(basePx * (clampBrandNameScale(scale) / 100));
}

function ls(key) {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage?.getItem(key);
  } catch {
    return null;
  }
}

/** Custom header image (data URL or path) from settings/localStorage. */
export function headerImageFromSettings(store) {
  return store?.slip_header_image || ls(SLIP_HEADER_STORAGE_KEYS.customImage) || '';
}

/**
 * Resolve the effective slip header from a settings/store object.
 * Fallbacks keep the header from ever printing blank:
 * - mode 'logo' with no logo uploaded -> brand name prints instead.
 * - mode 'custom_image' with no image -> logo + name print instead.
 * - logo_enabled=false hides the logo in every mode.
 */
export function resolveSlipHeader(store) {
  const logoPath =
    store?.store_logo || store?.logo_url || store?.school_logo || store?.logo || ls('shopigo_store_logo') || '';
  const hasLogo = store?.logo_enabled !== false && !!logoPath;
  const customImage = headerImageFromSettings(store);
  const hasCustomImage = !!customImage;

  let mode = normalizeHeaderMode(store?.slip_header_mode ?? ls(SLIP_HEADER_STORAGE_KEYS.mode));
  if (mode === 'logo' && !hasLogo) mode = 'brand';
  if (mode === 'custom_image' && !hasCustomImage) mode = 'logo_brand';

  return {
    mode,
    logoPath,
    customImage,
    showLogo: hasLogo && (mode === 'logo' || mode === 'logo_brand'),
    showBrandName: mode === 'brand' || mode === 'logo_brand',
    showCustomImage: hasCustomImage && mode === 'custom_image',
    logoScale: logoScaleFromSettings(store),
    brandNameScale: clampBrandNameScale(
      store?.slip_brand_name_scale ?? ls(SLIP_HEADER_STORAGE_KEYS.brandNameScale)
    ),
    brandBold: normalizeBrandBold(store?.slip_brand_bold ?? ls(SLIP_HEADER_STORAGE_KEYS.brandBold)),
    align: normalizeHeaderAlign(store?.slip_header_align ?? ls(SLIP_HEADER_STORAGE_KEYS.align)),
    customImageScale: clampHeaderImageScale(
      store?.slip_header_image_scale ?? ls(SLIP_HEADER_STORAGE_KEYS.customImageScale)
    ),
  };
}

/** Tailwind alignment classes for the header block. */
export function headerAlignClasses(align) {
  switch (normalizeHeaderAlign(align)) {
    case 'left':
      return { block: 'text-left', row: 'justify-start' };
    case 'right':
      return { block: 'text-right', row: 'justify-end' };
    default:
      return { block: 'text-center', row: 'justify-center' };
  }
}

export { clampLogoScale };
