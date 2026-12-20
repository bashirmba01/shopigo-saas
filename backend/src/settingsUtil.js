// Settings value normalization shared by the settings route and its tests.

export const LOGO_SCALE_MIN = 50;
export const LOGO_SCALE_MAX = 200;
export const LOGO_SCALE_DEFAULT = 100;

/** Clamp a logo_scale setting value to an integer percent in [50, 200]. */
export function clampLogoScale(value) {
  if (value === null || value === undefined || value === '') return LOGO_SCALE_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return LOGO_SCALE_DEFAULT;
  return Math.min(LOGO_SCALE_MAX, Math.max(LOGO_SCALE_MIN, Math.round(n)));
}

export const SLIP_HEADER_MODES = ['logo', 'brand', 'logo_brand', 'custom_image'];
export const SLIP_HEADER_ALIGNS = ['left', 'center', 'right'];
export const SIDEBAR_BG_MODES = ['default', 'custom_image', 'logo', 'brand', 'none'];

/** Clamp an integer percent setting to [min, max]; junk -> fallback. */
export function clampPercent(value, min, max, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Normalize a settings key/value pair before storage. */
// Single source for the loyalty on/off setting (mirrors the frontend
// saleMath helper): only an explicit off value disables the programme.
export function isLoyaltyEnabledSetting(value) {
  if (value === false) return false;
  return !['false', '0', 'no', 'off'].includes(String(value ?? 'true').trim().toLowerCase());
}

export function normalizeSettingValue(key, value) {
  if (key === 'logo_scale') return String(clampLogoScale(value));
  if (key === 'slip_brand_name_scale') return String(clampPercent(value, 100, 300, 100));
  if (key === 'slip_header_image_scale') return String(clampPercent(value, 50, 300, 100));
  if (key === 'slip_header_mode') return SLIP_HEADER_MODES.includes(value) ? value : 'logo_brand';
  if (key === 'slip_header_align') return SLIP_HEADER_ALIGNS.includes(value) ? value : 'center';
  if (key === 'sidebar_bg_mode') return SIDEBAR_BG_MODES.includes(value) ? value : 'default';
  if (key === 'sidebar_bg_visibility') return String(clampPercent(value, 0, 100, 100));
  if (key === 'slip_brand_bold') {
    if (value === undefined || value === null || value === '') return 'true';
    if (typeof value === 'boolean') return String(value);
    return ['false', '0', 'no', 'off'].includes(String(value).toLowerCase()) ? 'false' : 'true';
  }
  if (key === 'loyalty_enabled') {
    if (value === undefined || value === null || value === '') return 'true';
    if (typeof value === 'boolean') return String(value);
    return ['false', '0', 'no', 'off'].includes(String(value).toLowerCase()) ? 'false' : 'true';
  }
  if (key === 'loyalty_rate') {
    const n = Number(value);
    return String(Number.isFinite(n) && n >= 1 ? Math.floor(n) : 100);
  }
  if (key === 'loyalty_point_value') {
    const n = Number(value);
    return String(Number.isFinite(n) && n > 0 ? n : 1);
  }
  if (key === 'loyalty_min_redeem' || key === 'loyalty_expiry_days') {
    const n = Number(value);
    return String(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0);
  }
  return value === undefined || value === null ? '' : String(value);
}
