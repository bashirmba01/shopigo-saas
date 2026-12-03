/**
 * waUtils.js — Shopigo International WhatsApp Utilities
 * Reads country phone code from localStorage (set in Settings > Business tab)
 * Default fallback: Pakistan (92)
 */

export function getCountryCode() {
  return (
    (typeof window !== 'undefined' &&
      localStorage.getItem('shopigo_country_phone_code')) ||
    '92'
  );
}

/**
 * Convert any local phone number to international WhatsApp-ready number.
 * Strips non-digits, strips leading 0 (local), prepends country code if needed.
 * @param {string} phone  — raw phone from DB/input
 * @param {string} [cc]   — override country code (without +), default from localStorage
 * @returns {string} e.g. "923001234567"
 */
export function toWaNumber(phone, cc) {
  const countryCode = String(cc || getCountryCode()).replace(/\D/g, '');
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';

  // Already has full country code prefix
  if (digits.startsWith(countryCode)) return digits;

  // Starts with 0 — local format, strip leading 0 and prepend country code
  if (digits.startsWith('0')) return countryCode + digits.slice(1);

  // Short number (looks local), just prepend country code
  if (digits.length <= 11) return countryCode + digits;

  return digits;
}

/**
 * Build a wa.me link for a given phone.
 */
export function waLink(phone, message) {
  const num = toWaNumber(phone);
  if (!num) return null;
  return message
    ? `https://wa.me/${num}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${num}`;
}
