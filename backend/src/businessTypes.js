// Business types accepted by the public signup API.
//
// Canonical ids mirror the frontend pack ids exactly:
//   Settings PACKS (frontend/src/pages/Settings.jsx):
//     grocery, distribution, garments, hardware, chakki, cosmetics,
//     electronics, all
//   Onboarding PACKS (frontend/src/pages/Onboarding.jsx) additionally
//   offers: services, and 'retail' as the Hardware & Sanitary id
//   (frontend normalizeShopigoPack maps retail -> hardware).
// Legacy hospitality types (restaurant, hotel) stay accepted so existing
// signup clients and the public ordering endpoints keep working.

export const FRONTEND_BUSINESS_TYPES = [
  'grocery',
  'distribution',
  'garments',
  'hardware',
  'chakki',
  'cosmetics',
  'electronics',
  'services',
  'all',
];

export const LEGACY_BUSINESS_TYPES = ['retail', 'restaurant', 'hotel'];

export const VALID_BUSINESS_TYPES = [...FRONTEND_BUSINESS_TYPES, ...LEGACY_BUSINESS_TYPES];

// Normalize a submitted business_type. Returns the canonical stored value
// or null when the type is not on the allowlist (caller responds 400).
export function normalizeBusinessType(raw) {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return null;
  return VALID_BUSINESS_TYPES.includes(clean) ? clean : null;
}

export function isValidBusinessType(raw) {
  return normalizeBusinessType(raw) !== null;
}

// The pack stored on the tenant (tenants.pack / settings.business_pack).
// 'retail' is the onboarding alias for the hardware pack; every other
// accepted type is its own pack id.
export function packForBusinessType(businessType) {
  const clean = normalizeBusinessType(businessType);
  if (!clean) return null;
  return clean === 'retail' ? 'hardware' : clean;
}

// Default categories seeded for a fresh tenant, per pack. Names mirror
// backend/src/seed.js suite categories (and the frontend packFilter
// keyword sets) so POS/category filtering matches from day one.
const PACK_CATEGORIES = {
  grocery: [
    { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫' },
    { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚' },
    { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃' },
    { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼' },
  ],
  distribution: [
    { name: 'FMCG Wholesale', name_ur: 'ایف ایم سی جی ہول سیل', icon: '🚚' },
    { name: 'Wholesale Cartons', name_ur: 'ہول سیل کارٹن', icon: '📦' },
    { name: 'DSR Packs', name_ur: 'ڈی ایس آر پیک', icon: '🧾' },
  ],
  garments: [
    { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔' },
    { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖' },
    { name: 'Ladies Collection', name_ur: 'خواتین کلیکشن', icon: '👗' },
    { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞' },
  ],
  hardware: [
    { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧' },
    { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿' },
    { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨' },
    { name: 'Fittings & Screws', name_ur: 'فٹنگز و نٹ بولٹ', icon: '🔩' },
  ],
  chakki: [
    { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾' },
    { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚' },
    { name: 'By-Products', name_ur: 'چوکر، سوجی و میدہ', icon: '🌾' },
    { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️' },
  ],
  cosmetics: [
    { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄' },
    { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴' },
    { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸' },
    { name: 'Haircare', name_ur: 'ہیئر کیئر و شیمپو', icon: '💇‍♀️' },
    { name: 'Nail & Beauty', name_ur: 'نیلز و بیوٹی لوازمات', icon: '💅' },
  ],
  electronics: [
    { name: 'Electronics', name_ur: 'الیکٹرانکس', icon: '🔌' },
    { name: 'Home Appliances', name_ur: 'گھریلو آلات', icon: '📺' },
    { name: 'Mobile & Accessories', name_ur: 'موبائل و لوازمات', icon: '📱' },
  ],
  services: [
    { name: 'Salon Services', name_ur: 'سیلون سروسز', icon: '💇' },
    { name: 'Workshop Services', name_ur: 'ورکشاپ سروسز', icon: '🛠️' },
    { name: 'Service Packages', name_ur: 'سروس پیکجز', icon: '🎟️' },
  ],
  restaurant: [
    { name: 'Main Course', name_ur: 'مین کورس', icon: '🍽️' },
    { name: 'Fast Food', name_ur: 'فاسٹ فوڈ', icon: '🍔' },
    { name: 'Beverages', name_ur: 'مشروبات', icon: '🥤' },
  ],
  hotel: [
    { name: 'Rooms', name_ur: 'کمرے', icon: '🛏️' },
    { name: 'Room Service', name_ur: 'روم سروس', icon: '🛎️' },
  ],
};

// 'all' (General Retail & Superstore) seeds the combined retail suites.
const ALL_PACKS = ['grocery', 'garments', 'hardware', 'chakki', 'cosmetics', 'electronics'];

export function defaultCategoriesFor(businessType) {
  const pack = packForBusinessType(businessType);
  if (!pack) return [];
  const packs = pack === 'all' ? ALL_PACKS : [pack];
  const rows = [];
  for (const p of packs) {
    (PACK_CATEGORIES[p] || []).forEach((c, i) => {
      rows.push({ ...c, pack: p, sort_order: i + 1 });
    });
  }
  return rows;
}

// Seed per-type defaults for a fresh tenant inside the signup
// transaction: business_pack/business_model settings + pack categories.
// Idempotent (ON CONFLICT DO NOTHING) so a retry never duplicates rows.
export async function seedBusinessTypeDefaults(client, tenantId, businessType) {
  const pack = packForBusinessType(businessType);
  if (!pack) return { pack: null, categories: 0 };
  for (const [key, value] of [['business_pack', pack], ['business_model', businessType]]) {
    await client.query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tenantId, key, value]
    );
  }
  const categories = defaultCategoriesFor(businessType);
  for (const c of categories) {
    await client.query(
      `INSERT INTO categories (tenant_id, name, name_ur, icon, pack, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       ON CONFLICT (tenant_id, name) DO NOTHING`,
      [tenantId, c.name, c.name_ur, c.icon, c.pack, c.sort_order]
    );
  }
  return { pack, categories: categories.length };
}
