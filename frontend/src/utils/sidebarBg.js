// Customizable sidebar background (Settings -> Appearance / Branding).
// Modes: Default Art | Custom Image | Logo | Brand Name | None (plain glass).
// Pure helpers (localStorage reads guarded) so the rules are unit-testable.

export const SIDEBAR_BG_MODES = ['default', 'custom_image', 'logo', 'brand', 'none'];
export const SIDEBAR_BG_MODE_DEFAULT = 'default';
export const SIDEBAR_BG_VISIBILITY_DEFAULT = 100;
export const SIDEBAR_BG_DEFAULT_ART = '/sidebar-art.webp';

export const SIDEBAR_BG_STORAGE_KEYS = {
  mode: 'shopigo_sidebar_bg_mode',
  image: 'shopigo_sidebar_bg_image',
  visibility: 'shopigo_sidebar_bg_visibility',
};

export function normalizeSidebarBgMode(value) {
  return SIDEBAR_BG_MODES.includes(value) ? value : SIDEBAR_BG_MODE_DEFAULT;
}

/** Clamp visibility to an integer in [0, 100]; junk -> 100, explicit 0 stays 0. */
export function clampSidebarBgVisibility(value) {
  if (value === null || value === undefined || value === '') return SIDEBAR_BG_VISIBILITY_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return SIDEBAR_BG_VISIBILITY_DEFAULT;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function ls(key) {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage?.getItem(key);
  } catch {
    return null;
  }
}

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

/** Custom background image from settings/localStorage (explicit '' clears). */
export function sidebarBgImageFromSettings(settings) {
  if (hasOwn(settings, 'sidebar_bg_image')) return settings.sidebar_bg_image || '';
  return ls(SIDEBAR_BG_STORAGE_KEYS.image) || '';
}

/**
 * Resolve the effective sidebar background.
 * Fallbacks keep the panel from ever rendering broken:
 * - custom_image with no image -> Default Art
 * - logo with no store logo -> Default Art (Settings shows the hint)
 * - brand with no store name -> Default Art
 */
export function resolveSidebarBg(settings, opts = {}) {
  const requestedMode = normalizeSidebarBgMode(
    settings?.sidebar_bg_mode ?? ls(SIDEBAR_BG_STORAGE_KEYS.mode)
  );
  const visibility = clampSidebarBgVisibility(
    settings?.sidebar_bg_visibility ?? ls(SIDEBAR_BG_STORAGE_KEYS.visibility)
  );
  const customImage = sidebarBgImageFromSettings(settings);
  const logoPath =
    opts.storeLogo ?? settings?.store_logo ?? settings?.logo_url ?? ls('shopigo_store_logo') ?? '';
  const brandName = String(
    opts.storeName ?? settings?.store_name ?? ls('shopigo_store_name') ?? ''
  ).trim();

  let effectiveMode = requestedMode;
  let fallbackReason = '';
  if (requestedMode === 'custom_image' && !customImage) {
    effectiveMode = 'default';
    fallbackReason = 'custom_image_missing';
  } else if (requestedMode === 'logo' && !logoPath) {
    effectiveMode = 'default';
    fallbackReason = 'logo_missing';
  } else if (requestedMode === 'brand' && !brandName) {
    effectiveMode = 'default';
    fallbackReason = 'brand_missing';
  }

  const imageUrl =
    effectiveMode === 'custom_image'
      ? customImage
      : effectiveMode === 'logo'
        ? logoPath
        : effectiveMode === 'default'
          ? SIDEBAR_BG_DEFAULT_ART
          : '';

  const showImage = ['default', 'custom_image', 'logo'].includes(effectiveMode);
  const showBrand = effectiveMode === 'brand';

  return {
    requestedMode,
    effectiveMode,
    fallbackReason,
    visibility,
    customImage,
    logoPath,
    brandName,
    imageUrl,
    showImage,
    showBrand,
    // Brand watermark stays subtle even at 100% visibility.
    brandOpacity: showBrand ? (visibility / 100) * 0.18 : 0,
  };
}

/** Safe CSS url("...") value for a data URL or path. */
export function cssImageValue(url) {
  if (!url) return 'none';
  const safe = String(url).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `url("${safe}")`;
}

/**
 * CSS custom properties consumed by .sidebar-art in index.css.
 * `resolvedImageUrl` is the display URL (assetUrl() applied by the caller).
 */
export function sidebarBgStyleVars(resolved, resolvedImageUrl) {
  const mode = resolved?.effectiveMode || 'default';
  const visibility = clampSidebarBgVisibility(resolved?.visibility);
  const isLogo = mode === 'logo';
  return {
    '--sidebar-bg-image': resolved?.showImage ? cssImageValue(resolvedImageUrl || resolved.imageUrl) : 'none',
    '--sidebar-bg-opacity': String(visibility / 100),
    '--sidebar-bg-size': isLogo ? 'min(78%, 190px) auto' : 'cover',
    '--sidebar-bg-position': isLogo ? 'right 12px bottom 18%' : 'right bottom',
    '--sidebar-bg-position-rtl': isLogo ? 'left 12px bottom 18%' : 'left bottom',
  };
}
