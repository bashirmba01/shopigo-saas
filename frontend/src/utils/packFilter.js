/**
 * Shared Business Suite / Pack filtering helpers for Shopigo Commercial ERP.
 * Keeps sidebar menus, categories, inventory catalogs, POS tiles, matrix, and reports synchronized.
 */
export const FOREIGN_PACKS = ['hotel', 'pharmacy', 'campus', 'restaurant'];
export const EXPIRY_ENABLED_PACKS = ['grocery', 'cosmetics', 'distribution', 'all', 'campus', 'pharmacy'];

export function normalizeShopigoPack(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return 'grocery';
  if (['pharmacy', 'restaurant', 'hotel', 'campus', 'academic', 'school', 'madrasa'].includes(clean)) {
    return 'grocery';
  }
  if (clean === 'retail') return 'hardware';
  return clean;
}

export function getActiveShopigoPack() {
  if (typeof window === 'undefined') return 'grocery';
  try {
    return normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery');
  } catch {
    return 'grocery';
  }
}

export function isForeignPack(resolvedPack) {
  return FOREIGN_PACKS.includes(String(resolvedPack || '').toLowerCase());
}

export function getProductPack(p) {
  if (!p) return 'all';
  const explicit = String(p.pack || '').toLowerCase();
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toLowerCase();

  // Keep sample/legacy electronics isolated from unrelated suites (Chakki, Cosmetics, Garments)
  if (explicit === 'electronics' || p.id === 'prd_elc_1' || p.id === 'prd_elc_2' || sku.startsWith('elc-') || cat.includes('electronics')) {
    return 'electronics';
  }
  if (explicit && explicit !== 'all') return explicit;

  if (cat.includes('hotel') || cat.includes('room') || name.includes('room charge')) return 'hotel';
  if (
    ['raw wheat', 'flour bags', 'by-products', 'byproduct', 'milling services', 'flour', 'grain', 'chakki'].some((k) => cat.includes(k)) ||
    ['wheat', 'atta', 'chokar', 'maida', 'suji', 'grinding', 'peesai'].some((k) => name.includes(k) || cat.includes(k))
  ) {
    return 'chakki';
  }
  if (
    ['makeup', 'skincare', 'fragrances', 'haircare', 'nail & beauty', 'cosmetics', 'beauty'].some((k) => cat.includes(k)) ||
    ['lipstick', 'face wash', 'shampoo', 'foundation', 'perfume', 'attar', 'nail polish', 'lotion', 'serum', 'eyeliner'].some((k) => name.includes(k))
  ) {
    return 'cosmetics';
  }
  if (
    ['wholesale cartons', 'distribution', 'fmcg wholesale'].some((k) => cat.includes(k)) ||
    ['master carton', 'wholesale bale', 'dsr pack'].some((k) => name.includes(k))
  ) {
    return 'distribution';
  }
  if (
    ['pulses & oil', 'rice & flour', 'beverages & snacks', 'household & soaps', 'grocery'].some((k) => cat.includes(k)) ||
    ['sugar', 'cooking oil', 'rice', 'tea', 'detergent', 'dishwash', 'tissue'].some((k) => name.includes(k))
  ) {
    return 'grocery';
  }
  if (
    ['suits & shirts', 'pants & trousers', 'ladies collection', 'footwear', 'garments'].some((k) => cat.includes(k)) ||
    ['shirt', 'pant', 'trouser', 'shoe', 'kurta', 'dress'].some((k) => name.includes(k))
  ) {
    return 'garments';
  }
  if (
    ['tools & machinery', 'sanitary & pipes', 'paints & chemicals', 'fittings & screws', 'hardware'].some((k) => cat.includes(k)) ||
    ['wrench', 'drill', 'pipe', 'valve', 'screw', 'paint'].some((k) => name.includes(k))
  ) {
    return 'hardware';
  }
  if (
    ['tablets & capsules', 'syrups & suspensions', 'injections', 'surgical & first aid', 'pharmacy', 'medicines'].some((k) => cat.includes(k)) ||
    ['panadol', 'paracetamol', 'amoxil', 'disprin', 'syrup', 'tablet', 'capsule'].some((k) => name.includes(k))
  ) {
    return 'pharmacy';
  }
  if (
    ['books & syllabi', 'school uniforms', 'bags & stationery', 'campus'].some((k) => cat.includes(k)) ||
    ['syllabus', 'notebook', 'uniform'].some((k) => name.includes(k))
  ) {
    return 'campus';
  }

  return p.pack || 'all';
}

export function getCategoryPack(c) {
  if (!c) return 'all';
  const raw = String(c.pack || '').toLowerCase();
  const name = String(c.name || '').toLowerCase();
  if (raw === 'electronics' || name.includes('electronics')) return 'electronics';
  if (raw && raw !== 'all') return raw;
  return getProductPack({ name: c.name, category: c.name, pack: c.pack });
}

export function packMatches(resolvedPack, targetPack) {
  const rp = String(resolvedPack || 'all').toLowerCase();
  if (isForeignPack(rp)) return false;
  const tp = normalizeShopigoPack(targetPack || 'all');
  if (targetPack === 'all' || tp === 'all') return true;
  if (tp === 'hardware' || tp === 'retail') {
    return ['hardware', 'retail', 'electronics', 'all'].includes(rp);
  }
  if (tp === 'distribution') {
    return ['distribution', 'grocery', 'cosmetics', 'all'].includes(rp);
  }
  return rp === tp || rp === 'all';
}
