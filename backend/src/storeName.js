// Store-name resolution: a tenant's own business name always wins over the
// generic product defaults that older seeds / onboarding wrote into the
// settings table. A settings store_name that is empty OR one of the known
// generic defaults counts as "unset" and falls back to the tenant's
// business_name from signup.

const GENERIC_STORE_NAMES = new Set([
  'shopigo',
  'shopigo erp',
  'shopigo pos',
  'shopigo store',
  'shopigo demo store',
  'shopigo enterprise pos',
  'shopigo commercial pos',
  'shopigo commercial erp',
]);

export function isGenericStoreName(name) {
  return GENERIC_STORE_NAMES.has(String(name || '').trim().toLowerCase());
}

/**
 * Resolve the display store name: the tenant's custom store_name when they
 * set one, otherwise their signup business_name, otherwise ''.
 */
export function resolveStoreName(storeName, businessName) {
  const custom = String(storeName || '').trim();
  if (custom && !isGenericStoreName(custom)) return custom;
  return String(businessName || '').trim();
}
