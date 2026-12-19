// Store-logo helpers: validation, client-side downscale, and scale math.
// Pure functions (except downscaleLogoFile, which needs DOM canvas) so the
// scale/validation rules are unit-testable under node --test.

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// Large originals are accepted because they are downscaled before storage.
export const LOGO_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const LOGO_MAX_DIM = 1024;
export const LOGO_SCALE_MIN = 50;
export const LOGO_SCALE_MAX = 200;
export const LOGO_SCALE_DEFAULT = 100;
export const LOGO_SCALE_STORAGE_KEY = 'shopigo_logo_scale';

/** Clamp any incoming scale value to an integer in [50, 200]; junk -> 100. */
export function clampLogoScale(value) {
  if (value === null || value === undefined || value === '') return LOGO_SCALE_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return LOGO_SCALE_DEFAULT;
  return Math.min(LOGO_SCALE_MAX, Math.max(LOGO_SCALE_MIN, Math.round(n)));
}

/**
 * Resolve the effective logo scale (%) from a settings/store object,
 * falling back to localStorage, then to 100.
 */
export function logoScaleFromSettings(store) {
  const fromStore = store?.logo_scale ?? store?.store_logo_scale;
  if (fromStore !== undefined && fromStore !== null && fromStore !== '') {
    return clampLogoScale(fromStore);
  }
  if (typeof window !== 'undefined') {
    const saved = window.localStorage?.getItem(LOGO_SCALE_STORAGE_KEY);
    if (saved !== null && saved !== undefined && saved !== '') return clampLogoScale(saved);
  }
  return LOGO_SCALE_DEFAULT;
}

/** Scaled pixel box for a logo whose 100% size is baseW x baseH. */
export function scaledLogoDims(baseW, baseH, scale) {
  const f = clampLogoScale(scale) / 100;
  return {
    width: Math.max(1, Math.round(baseW * f)),
    height: Math.max(1, Math.round(baseH * f)),
  };
}

/** Validate a picked logo file. Returns { ok: true } or { ok: false, error }. */
export function validateLogoFile(file) {
  if (!file) return { ok: false, error: 'No file selected' };
  if (!LOGO_TYPES.includes(file.type)) {
    return { ok: false, error: 'PNG, JPG, or WEBP only' };
  }
  if (file.size > LOGO_MAX_INPUT_BYTES) {
    return { ok: false, error: 'File size must be under 10MB' };
  }
  return { ok: true };
}

/** Target dimensions after downscaling w x h so the longest side <= maxDim. */
export function downscaledDims(w, h, maxDim = LOGO_MAX_DIM) {
  const width = Math.max(1, Math.round(w) || 1);
  const height = Math.max(1, Math.round(h) || 1);
  const f = Math.min(1, maxDim / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * f)),
    height: Math.max(1, Math.round(height * f)),
    scaled: f < 1,
  };
}

/**
 * Downscale an image File client-side (max 1024px longest side) and return a
 * data URL. PNG/WebP keep transparency (PNG out); JPEG stays JPEG.
 * Rejects with a user-facing Error when validation fails.
 */
export function downscaleLogoFile(file, maxDim = LOGO_MAX_DIM) {
  const check = validateLogoFile(file);
  if (!check.ok) return Promise.reject(new Error(check.error));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          const { width, height } = downscaledDims(img.width, img.height, maxDim);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
          resolve(canvas.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.9));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => reject(new Error('Could not read this image'));
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
