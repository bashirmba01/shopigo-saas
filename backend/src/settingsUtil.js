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

/** Normalize a settings key/value pair before storage. */
export function normalizeSettingValue(key, value) {
  if (key === 'logo_scale') return String(clampLogoScale(value));
  return value === undefined || value === null ? '' : String(value);
}
