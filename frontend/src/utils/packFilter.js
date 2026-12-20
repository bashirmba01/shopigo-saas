/**
 * Shared Business Suite / Pack filtering helpers for Shopigo Commercial ERP.
 * Keeps sidebar menus, categories, inventory catalogs, POS tiles, matrix, and reports synchronized.
 * Pack definitions live in ./packs.js (single registry).
 */
import { FOREIGN_PACKS, EXPIRY_ENABLED_PACKS, normalizeShopigoPack, isForeignPack } from './packs.js';

export { FOREIGN_PACKS, EXPIRY_ENABLED_PACKS, normalizeShopigoPack, isForeignPack };

export function getActiveShopigoPack() {
  if (typeof window === 'undefined') return 'grocery';
  try {
    return normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery');
  } catch {
    return 'grocery';
  }
}

const CATEGORY_PACK_RULES = [
  ['electronics', ['electronics']],
  ['hotel', ['hotel', 'room']],
  ['chakki', ['raw wheat', 'flour bags', 'by-products', 'byproduct', 'milling services', 'flour', 'grain', 'chakki']],
  ['cosmetics', ['makeup', 'skincare', 'fragrances', 'haircare', 'nail & beauty', 'cosmetics', 'beauty']],
  ['distribution', ['wholesale cartons', 'distribution', 'fmcg wholesale']],
  ['grocery', ['pulses & oil', 'rice & flour', 'beverages & snacks', 'household & soaps', 'grocery']],
  ['garments', ['suits & shirts', 'pants & trousers', 'ladies collection', 'footwear', 'garments']],
  ['hardware', ['tools & machinery', 'sanitary & pipes', 'paints & chemicals', 'fittings & screws', 'hardware']],
  ['pharmacy', ['tablets & capsules', 'syrups & suspensions', 'injections', 'surgical & first aid', 'pharmacy', 'medicines']],
  ['campus', ['books & syllabi', 'school uniforms', 'bags & stationery', 'campus']],
  ['services', ['salon services', 'workshop services', 'clinic services', 'services']],
];

const NAME_PACK_RULES = [
  ['chakki', ['wheat', 'atta', 'chokar', 'maida', 'suji', 'grinding', 'peesai']],
  ['cosmetics', ['lipstick', 'face wash', 'shampoo', 'foundation', 'perfume', 'attar', 'nail polish', 'lotion', 'serum', 'eyeliner']],
  ['distribution', ['master carton', 'wholesale bale', 'dsr pack']],
  ['grocery', ['sugar', 'cooking oil', 'rice', 'tea', 'detergent', 'dishwash', 'tissue']],
  ['garments', ['shirt', 'pant', 'trouser', 'shoe', 'kurta', 'dress']],
  ['hardware', ['wrench', 'drill', 'pipe', 'valve', 'screw', 'paint']],
  ['pharmacy', ['panadol', 'paracetamol', 'amoxil', 'disprin', 'syrup', 'tablet', 'capsule']],
  ['campus', ['syllabus', 'notebook', 'uniform']],
];

function classifyByCategory(cat) {
  for (const [pack, keys] of CATEGORY_PACK_RULES) {
    if (keys.some((k) => cat.includes(k))) return pack;
  }
  return null;
}

function classifyByName(name) {
  for (const [pack, keys] of NAME_PACK_RULES) {
    if (keys.some((k) => name.includes(k))) return pack;
  }
  return null;
}

export function getProductPack(p) {
  if (!p) return 'all';
  const explicit = String(p.pack || '').trim().toLowerCase();
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toLowerCase();

  // Sample/legacy electronics stay isolated from unrelated suites.
  if (explicit === 'electronics' || p.id === 'prd_elc_1' || p.id === 'prd_elc_2' || sku.startsWith('elc-')) {
    return 'electronics';
  }
  // An explicit pack is authoritative — including explicit 'all'.
  // Keyword reclassification of explicit-'all' products made superstore
  // items vanish from specific packs (D9); only the user-chosen
  // category may refine an explicit 'all', never the product name.
  if (explicit && explicit !== 'all') return explicit === 'retail' ? 'hardware' : explicit;
  if (explicit === 'all') {
    return classifyByCategory(cat) || 'all';
  }
  // No explicit pack (legacy rows): classify by category, then name.
  return classifyByCategory(cat) || classifyByName(name) || 'all';
}

export function getCategoryPack(c) {
  if (!c) return 'all';
  const raw = String(c.pack || '').trim().toLowerCase();
  if (raw && raw !== 'all') return raw === 'retail' ? 'hardware' : raw;
  if (raw === 'all') return classifyByCategory(String(c.name || '').toLowerCase()) || 'all';
  return getProductPack({ name: c.name, category: c.name, pack: c.pack });
}

export function packMatches(resolvedPack, targetPack) {
  const rp = String(resolvedPack || 'all').toLowerCase();
  if (isForeignPack(rp)) return false;
  const tp = normalizeShopigoPack(targetPack || 'all');
  if (targetPack === 'all' || tp === 'all') return true;
  if (tp === 'hardware') {
    return ['hardware', 'all'].includes(rp);
  }
  if (tp === 'distribution') {
    return ['distribution', 'grocery', 'cosmetics', 'electronics', 'all'].includes(rp);
  }
  return rp === tp || rp === 'all';
}
