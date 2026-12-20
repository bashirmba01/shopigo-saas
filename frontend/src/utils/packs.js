/**
 * Single source of truth for Shopigo business packs (business models).
 * Onboarding, the Shell suite switcher and Settings all derive their
 * lists from this registry so the three can never disagree again.
 *
 * Canonical pack ids: grocery, distribution, garments, hardware,
 * chakki, cosmetics, electronics, services, all.
 * Legacy aliases: retail -> hardware. Foreign products (pharmacy,
 * restaurant, hotel, campus/school) are separate Shopigo-family apps
 * and normalize to grocery inside Shopigo.
 */

export const FOREIGN_PACKS = ['hotel', 'pharmacy', 'campus', 'restaurant'];
export const EXPIRY_ENABLED_PACKS = ['grocery', 'cosmetics', 'distribution', 'all'];

export const PACK_REGISTRY = [
  {
    id: 'grocery',
    icon: '🛒',
    titleEn: 'Supermarket & Grocery',
    titleUr: 'سپر مارکیٹ و گروسری اسٹور',
    titleRoman: 'Supermarket aur Grocery Store',
    descEn: 'Fast barcode scanning, digital weighing scale, pack/bulk pricing, expiry dates & batch tracking.',
    descUr: 'تیز رفتار بارکوڈ، الیکٹرانک وزنی کانٹا، بلک و پرچون ریٹ، اور ایکسپائری و بیچ ٹریکنگ۔',
    descRoman: 'Tez barcode scanning, digital wazan scale, pack/bulk rate, expiry dates aur batch tracking.',
    expiry: true,
  },
  {
    id: 'distribution',
    icon: '🚚',
    titleEn: 'FMCG Distribution & Wholesale Agency',
    titleUr: 'ایف ایم سی جی ڈسٹری بیوشن و ہول سیل ایجنسی',
    titleRoman: 'FMCG Distribution aur Wholesale Agency',
    descEn: 'Field Order Booker DSR, Route Van Dispatch, Market Khata Ledgers & Delivery Challans.',
    descUr: 'فیلڈ آرڈر بوکر ایپ، روٹ وین ڈلیوری چالان، کمپنی برانڈز اور دکاندار کھاتہ۔',
    descRoman: 'Field Order Booker DSR, route van dispatch, market khata aur delivery challans.',
    expiry: true,
  },
  {
    id: 'garments',
    icon: '👗',
    titleEn: 'Garments, Cloth & Shoes (Candela Style)',
    titleUr: 'گارمنٹس، کپڑا و جوتے (کینڈیلا سٹائل)',
    titleRoman: 'Garments, Kapra aur Jootay (Candela Style)',
    descEn: 'Candela size/color matrix (S/M/L/XL, shoe sizes 38–45), cloth cutting, barcode stickers, seasonal clearance.',
    descUr: 'سائز و رنگ میٹرکس، گز/میٹر کٹنگ، بارکوڈ پرنٹنگ اور فیشن کسٹمر بلنگ۔',
    descRoman: 'Candela size/color matrix (S/M/L/XL, jootay 38-45), kapra cutting, barcode stickers, seasonal clearance.',
    expiry: false,
  },
  {
    id: 'hardware',
    icon: '🔧',
    titleEn: 'Hardware, Sanitary & Building Materials',
    titleUr: 'ہارڈویئر، سینیٹری و جنرل اسٹور',
    titleRoman: 'Hardware, Sanitary aur Building Material',
    descEn: 'Multi-unit inventory (Piece, Feet, Bundle, Meter), contractor credit ledger, quotation builder.',
    descUr: 'ملٹی یونٹ پیمائش (عدد، فٹ، گز، بنڈل)، ٹھیکیدار ادھار کھاتہ، اور سیلز کوٹیشن۔',
    descRoman: 'Multi-unit stock (Piece, Feet, Bundle, Meter), contractor udhar khata, quotation builder.',
    expiry: false,
  },
  {
    id: 'chakki',
    icon: '🌾',
    titleEn: 'Atta Chakki & Flour Mill',
    titleUr: 'آٹا چکی و غلہ منڈی مینجمنٹ',
    titleRoman: 'Atta Chakki aur Flour Mill',
    descEn: 'Wheat procurement, peesai/katai grinding ledger, moisture loss, 5-50kg branded bags.',
    descUr: 'گندم اسٹاک، پسائی کٹوتی/نقد کاؤنٹر، ملنگ رن کھات نقصان و تھیلا پیکنگ۔',
    descRoman: 'Gandum kharidari, peesai/katai ledger, moisture loss, 5-50kg branded bags.',
    expiry: false,
  },
  {
    id: 'cosmetics',
    icon: '💄',
    titleEn: 'Cosmetics & Beauty Store',
    titleUr: 'کاسمیٹکس، بیوٹی و میک اپ اسٹور',
    titleRoman: 'Cosmetics aur Beauty Store',
    descEn: 'Makeup shades, skincare, perfumes, haircare, beauty cosmetics & batch expiration.',
    descUr: 'میک اپ شیڈز، سکن کیئر، پرفیومز، بیوٹی کاسمیٹکس اور کیش میمو۔',
    descRoman: 'Makeup shades, skincare, perfumes, haircare, beauty cosmetics aur batch expiry.',
    expiry: true,
  },
  {
    id: 'electronics',
    icon: '📱',
    titleEn: 'Electronics, Mobiles & Solar',
    titleUr: 'الیکٹرانکس، موبائل و سولر',
    titleRoman: 'Electronics, Mobiles aur Solar',
    descEn: 'IMEI/serial registry, warranty tracking, mobile & solar billing with serial on receipt.',
    descUr: 'آئی ایم ای آئی و سیریل رجسٹری، وارنٹی ٹریکنگ، موبائل و سولر بلنگ۔',
    descRoman: 'IMEI/serial registry, warranty tracking, mobile aur solar billing serial ke sath receipt par.',
    expiry: false,
  },
  {
    id: 'services',
    icon: '💇',
    titleEn: 'Services & Salon',
    titleUr: 'سیلون، سروسز و ورکشاپ',
    titleRoman: 'Services aur Salon',
    descEn: 'Appointments booking, walk-in tokens, staff commission & service billing.',
    descUr: 'اپائنٹمنٹس بکنگ، واک اِن ٹوکن، کاریگر کمیشن و سروس بلنگ۔',
    descRoman: 'Appointments booking, walk-in tokens, staff commission aur service billing.',
    expiry: false,
  },
  {
    id: 'all',
    icon: '⚡',
    titleEn: 'General Retail & Superstore',
    titleUr: 'جنرل ریٹیل و سپر اسٹور (تمام ماڈیولز)',
    titleRoman: 'General Retail aur Superstore',
    descEn: 'Supermarket, Garments, Hardware, Chakki, Cosmetics, Electronics & Services modules combined.',
    descUr: 'گروسری، گارمنٹس، ہارڈویئر، چکی، کاسمیٹکس، الیکٹرانکس و سروسز کے تمام ماڈیولز ایک ساتھ۔',
    descRoman: 'Supermarket, Garments, Hardware, Chakki, Cosmetics, Electronics aur Services modules ek sath.',
    expiry: true,
  },
];

export const PACK_IDS = PACK_REGISTRY.map((p) => p.id);

const PACK_ALIASES = {
  retail: 'hardware',
  pharmacy: 'grocery',
  restaurant: 'grocery',
  hotel: 'grocery',
  campus: 'grocery',
  academic: 'grocery',
  school: 'grocery',
  madrasa: 'grocery',
};

export function normalizeShopigoPack(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return 'grocery';
  if (PACK_ALIASES[clean]) return PACK_ALIASES[clean];
  return PACK_IDS.includes(clean) ? clean : 'grocery';
}

export function isForeignPack(resolvedPack) {
  return FOREIGN_PACKS.includes(String(resolvedPack || '').toLowerCase());
}

export function getPackMeta(packId) {
  return PACK_REGISTRY.find((p) => p.id === normalizeShopigoPack(packId)) || PACK_REGISTRY[0];
}

/** Default categories seeded for a pack (idempotent upsert on switch). */
export const PACK_DEFAULT_CATEGORIES = {
  grocery: [
    { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
    { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚', pack: 'grocery', sort_order: 2 },
    { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
    { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },
  ],
  distribution: [
    { name: 'Wholesale Cartons', name_ur: 'ہول سیل کارٹن', icon: '📦', pack: 'distribution', sort_order: 1 },
    { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 2 },
    { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
    { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },
  ],
  garments: [
    { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔', pack: 'garments', sort_order: 1 },
    { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖', pack: 'garments', sort_order: 2 },
    { name: 'Ladies Collection', name_ur: 'خواتین کلیکشن', icon: '👗', pack: 'garments', sort_order: 3 },
    { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞', pack: 'garments', sort_order: 4 },
  ],
  hardware: [
    { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'hardware', sort_order: 1 },
    { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'hardware', sort_order: 2 },
    { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'hardware', sort_order: 3 },
    { name: 'Fittings & Screws', name_ur: 'فٹنگز و نٹ بولٹ', icon: '🔩', pack: 'hardware', sort_order: 4 },
  ],
  chakki: [
    { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾', pack: 'chakki', sort_order: 1 },
    { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚', pack: 'chakki', sort_order: 2 },
    { name: 'By-Products', name_ur: 'چوکر، سوجی و میدہ', icon: '🌾', pack: 'chakki', sort_order: 3 },
    { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️', pack: 'chakki', sort_order: 4 },
  ],
  cosmetics: [
    { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄', pack: 'cosmetics', sort_order: 1 },
    { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴', pack: 'cosmetics', sort_order: 2 },
    { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸', pack: 'cosmetics', sort_order: 3 },
    { name: 'Haircare', name_ur: 'ہیئر کیئر و شیمپو', icon: '💇‍♀️', pack: 'cosmetics', sort_order: 4 },
    { name: 'Nail & Beauty', name_ur: 'نیلز و بیوٹی لوازمات', icon: '💅', pack: 'cosmetics', sort_order: 5 },
  ],
  electronics: [
    { name: 'Electronics & Mobiles', name_ur: 'الیکٹرانکس و موبائل', icon: '📱', pack: 'electronics', sort_order: 1 },
    { name: 'Solar & Inverters', name_ur: 'سولر و انورٹرز', icon: '☀️', pack: 'electronics', sort_order: 2 },
    { name: 'Accessories', name_ur: 'موبائل لوازمات', icon: '🎧', pack: 'electronics', sort_order: 3 },
  ],
  services: [
    { name: 'Salon Services', name_ur: 'سیلون سروسز', icon: '💇', pack: 'services', sort_order: 1 },
    { name: 'Workshop Services', name_ur: 'ورکشاپ سروسز', icon: '🛠️', pack: 'services', sort_order: 2 },
    { name: 'Clinic Services', name_ur: 'کلینک سروسز', icon: '🩺', pack: 'services', sort_order: 3 },
  ],
};

export function defaultCategoriesForPack(packId) {
  const pack = normalizeShopigoPack(packId);
  if (pack === 'all') {
    const seen = new Set();
    const out = [];
    for (const cats of Object.values(PACK_DEFAULT_CATEGORIES)) {
      for (const c of cats) {
        if (!seen.has(c.name)) { seen.add(c.name); out.push(c); }
      }
    }
    return out;
  }
  return PACK_DEFAULT_CATEGORIES[pack] || [];
}
