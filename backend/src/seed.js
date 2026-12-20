// Seed script: platform owner, plans, demo tenant (Main Branch + admin),
// sample products and light sample data for every module.
// Run: npm run seed   (idempotent — never overwrites existing rows)
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query, initSchema, nowIso } from './db.js';

await initSchema();

const DEMO_TENANT_NAME = 'Demo Tenant';

// ---------- Platform owner ----------
// No known default passwords: env override, else a random one printed once.
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD || crypto.randomBytes(12).toString('base64url');
const ownerR = await query('SELECT id FROM platform_users WHERE username = $1', ['owner']);
if (!ownerR.rows[0]) {
  await query('INSERT INTO platform_users (username, password_hash, is_active) VALUES ($1, $2, true)',
    ['owner', bcrypt.hashSync(OWNER_PASSWORD, 10)]);
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║              SHOPIGO PLATFORM OWNER ACCOUNT CREATED          ║');
  console.log('╠══════════════════════════════════════════════════════════════╣');
  console.log('║  Username : owner                                            ║');
  console.log(`║  Password : ${OWNER_PASSWORD.padEnd(47)}║`);
  console.log('║                                                              ║');
  console.log('║  *** SAVE THIS NOW — it is printed only ONCE ***             ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log('');
} else {
  console.log('Platform owner "owner" already exists — skipping.');
}

// ---------- Plans ----------
const plans = [
  { name: 'Starter', price_monthly: 1500, max_branches: 1, max_users: 3, features: { pos: true, inventory: true, reports: true } },
  { name: 'Business', price_monthly: 3000, max_branches: 3, max_users: 10, features: { pos: true, inventory: true, reports: true, restaurant: true, hotel: true, staff: true } },
  { name: 'Enterprise', price_monthly: 0, max_branches: null, max_users: null, features: { all: true, custom: true } },
];
for (const p of plans) {
  await query(
    `INSERT INTO plans (name, price_monthly, max_branches, max_users, features)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (name) DO UPDATE SET price_monthly = excluded.price_monthly,
       max_branches = excluded.max_branches, max_users = excluded.max_users, features = excluded.features`,
    [p.name, p.price_monthly, p.max_branches, p.max_users, JSON.stringify(p.features)]
  );
}
console.log('Seeded plans: Starter (Rs 1500), Business (Rs 3000), Enterprise (custom).');

// ---------- Demo tenant + Main Branch + admin + subscription ----------
let tenantR = await query('SELECT id FROM tenants WHERE business_name = $1', [DEMO_TENANT_NAME]);
let tenantId;
if (!tenantR.rows[0]) {
  const ir = await query(
    `INSERT INTO tenants (business_name, business_type, pack, contact, status, created_at)
     VALUES ($1, 'retail', 'retail', '0300-0000000', 'active', $2) RETURNING id`,
    [DEMO_TENANT_NAME, nowIso()]
  );
  tenantId = ir.rows[0].id;
  console.log(`Created demo tenant "${DEMO_TENANT_NAME}" (id ${tenantId}, status active).`);
} else {
  tenantId = tenantR.rows[0].id;
  console.log(`Demo tenant already exists (id ${tenantId}) — skipping tenant creation.`);
}

let branchR = await query('SELECT id FROM branches WHERE tenant_id = $1 AND name = $2', [tenantId, 'Main Branch']);
let branchId;
if (!branchR.rows[0]) {
  const ir = await query('INSERT INTO branches (tenant_id, name) VALUES ($1, $2) RETURNING id', [tenantId, 'Main Branch']);
  branchId = ir.rows[0].id;
  console.log('Created branch "Main Branch".');
} else {
  branchId = branchR.rows[0].id;
}

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
const adminR = await query('SELECT id FROM users WHERE username = $1', ['admin']);
if (!adminR.rows[0]) {
  await query(
    `INSERT INTO users (tenant_id, branch_id, username, password_hash, role, is_active, created_at)
     VALUES ($1, $2, 'admin', $3, 'admin', true, $4)`,
    [tenantId, branchId, bcrypt.hashSync(ADMIN_PASSWORD, 10), nowIso()]
  );
  console.log('');
  console.log('==============================================================');
  console.log('  SHOPIGO DEMO TENANT ADMIN ACCOUNT CREATED');
  console.log('==============================================================');
  console.log('  Tenant   : Demo Tenant');
  console.log('  Username : admin');
  console.log(`  Password : ${ADMIN_PASSWORD}`);
  console.log('');
  console.log('  *** CHANGE THIS PASSWORD IMMEDIATELY AFTER FIRST LOGIN ***');
  console.log('==============================================================');
  console.log('');
} else {
  console.log('Admin user already exists — skipping user creation.');
}

const starterR = await query("SELECT id FROM plans WHERE name = 'Starter'", []);
const starterPlanId = starterR.rows[0].id;
const subR = await query('SELECT id FROM subscriptions WHERE tenant_id = $1', [tenantId]);
if (!subR.rows[0]) {
  const far = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  await query(
    `INSERT INTO subscriptions (tenant_id, plan_id, starts_at, expires_at, status, trial_ends_at)
     VALUES ($1, $2, $3, $4, 'active', $3)`,
    [tenantId, starterPlanId, nowIso(), far]
  );
  console.log('Created demo subscription (Starter, active).');
}

// ---------- Demo installer license (on-premise one-time-license model) ----------
// Only meaningful when the box runs with MODE=installer; harmless in SaaS
// mode. Idempotent and wrapped in try/catch so SaaS seeding never breaks.
try {
  const { initLicenseSchema } = await import('./routes/license.js');
  await initLicenseSchema();
  const DEMO_KEY = 'SHOPIGO-DEMO-INSTALLER-2026';
  const { licenseKeyHash } = await import('./licenseCrypto.js');
  const licR = await query('SELECT id FROM licenses WHERE license_key = $1 OR license_key = $2', [licenseKeyHash(DEMO_KEY), DEMO_KEY]);
  if (!licR.rows[0]) {
    const exp = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    await query(
      `INSERT INTO licenses (license_key, tenant_id, type, status, expires_at, max_devices)
       VALUES ($1, $2, 'installer', 'active', $3, 5)`,
      [licenseKeyHash(DEMO_KEY), tenantId, exp]
    );
    console.log('Seeded demo installer license (valid 1 year, 5 devices).');
  } else {
    console.log('Demo installer license already exists — skipping.');
  }
} catch (e) {
  console.log('Skipping installer license seed (harmless in SaaS mode):', e && e.message ? e.message : e);
}

// ---------- Sample products ----------
const products = [
  // Grocery & Supermarket
  {
    name: 'Pulses & Daal Collection', name_ur: 'دالیں و اناج کلیکشن', sku: 'GRO-DAL-00', barcode: '890000000050',
    category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 240, sale_rate: 290, mrp: 300, stock_qty: 350, min_stock: 40,
    variants: [
      { variant_name: 'Daal Chana (دال چنا)', price: 260, stock_qty: 80 },
      { variant_name: 'Daal Moong Dhali (دال مونگ دھلی)', price: 320, stock_qty: 60 },
      { variant_name: 'Daal Masoor (دال مسور)', price: 290, stock_qty: 50 },
      { variant_name: 'Daal Maash Dhali (دال ماش دھلی)', price: 420, stock_qty: 40 },
      { variant_name: 'Daal Arhar (دال ارہر)', price: 360, stock_qty: 30 },
      { variant_name: 'Kala Chana (کالا چنا)', price: 240, stock_qty: 50 },
      { variant_name: 'Safaid Chana Kabuli (سفید چنا)', price: 340, stock_qty: 40 },
    ],
  },
  { name: 'Daal Chana Special 1kg', name_ur: 'دال چنا اسپیشل 1 کلو', sku: 'GRO-DAL-01', barcode: '890000000051', category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 220, sale_rate: 260, mrp: 275, stock_qty: 150, min_stock: 25 },
  { name: 'Daal Moong Washed 1kg', name_ur: 'دال مونگ دھلی 1 کلو', sku: 'GRO-DAL-02', barcode: '890000000052', category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 280, sale_rate: 320, mrp: 335, stock_qty: 120, min_stock: 20 },
  { name: 'Daal Masoor 1kg', name_ur: 'دال مسور 1 کلو', sku: 'GRO-DAL-03', barcode: '890000000053', category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 250, sale_rate: 290, mrp: 305, stock_qty: 110, min_stock: 20 },
  { name: 'Daal Maash Washed 1kg', name_ur: 'دال ماش دھلی 1 کلو', sku: 'GRO-DAL-04', barcode: '890000000054', category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 370, sale_rate: 420, mrp: 440, stock_qty: 90, min_stock: 15 },
  { name: 'Sugar 1kg', name_ur: 'چینی 1 کلو', sku: 'GRO-001', barcode: '890000000001', category: 'Rice & Flour', pack: 'grocery', unit: 'kg', purchase_rate: 128, sale_rate: 145, mrp: 150, stock_qty: 120, min_stock: 20 },
  { name: 'Cooking Oil 1L', name_ur: 'کوکنگ آئل 1 لیٹر', sku: 'GRO-002', barcode: '890000000002', category: 'Pulses & Oil', pack: 'grocery', unit: 'ltr', purchase_rate: 520, sale_rate: 585, mrp: 600, stock_qty: 60, min_stock: 12 },
  { name: 'Rice Basmati 5kg', name_ur: 'باسمتی چاول 5 کلو', sku: 'GRO-003', barcode: '890000000003', category: 'Rice & Flour', pack: 'grocery', unit: 'kg', purchase_rate: 1650, sale_rate: 1890, mrp: 1950, stock_qty: 25, min_stock: 10 },
  { name: 'Tea 950g', name_ur: 'چائے 950 گرام', sku: 'GRO-004', barcode: '890000000004', category: 'Beverages & Snacks', pack: 'grocery', unit: 'pack', purchase_rate: 1380, sale_rate: 1520, mrp: 1560, stock_qty: 4, min_stock: 15 },
  { name: 'Wheat Flour 20kg', name_ur: 'آٹا 20 کلو', sku: 'GRO-005', barcode: '890000000005', category: 'Rice & Flour', pack: 'grocery', unit: '20kg bag', purchase_rate: 2450, sale_rate: 2680, mrp: 2750, stock_qty: 18, min_stock: 8 },

  // Atta Chakki & Flour Mill
  { name: 'Raw Wheat 50kg', name_ur: 'گندم خام (منڈی بوری)', sku: 'CHK-001', barcode: '890000000021', category: 'Raw Wheat', pack: 'chakki', unit: '50kg bag', purchase_rate: 4200, sale_rate: 4500, mrp: 4600, stock_qty: 40, min_stock: 10 },
  { name: 'Whole Wheat Flour 20kg', name_ur: 'خالص چکی آٹا (20 کلو تھیلا)', sku: 'CHK-002', barcode: '890000000022', category: 'Flour Bags', pack: 'chakki', unit: '20kg bag', purchase_rate: 2400, sale_rate: 2600, mrp: 2650, stock_qty: 35, min_stock: 8 },
  { name: 'Whole Wheat Flour 10kg', name_ur: 'خالص چکی آٹا (10 کلو تھیلا)', sku: 'CHK-003', barcode: '890000000023', category: 'Flour Bags', pack: 'chakki', unit: '10kg bag', purchase_rate: 1250, sale_rate: 1350, mrp: 1380, stock_qty: 25, min_stock: 5 },
  { name: 'Fine Flour 20kg', name_ur: 'فائن آٹا (20 کلو تھیلا)', sku: 'CHK-004', barcode: '890000000024', category: 'Flour Bags', pack: 'chakki', unit: '20kg bag', purchase_rate: 2550, sale_rate: 2750, mrp: 2800, stock_qty: 30, min_stock: 6 },
  { name: 'Wheat Bran / Chokar 40kg', name_ur: 'چوکر بوری (40 کلو)', sku: 'CHK-005', barcode: '890000000025', category: 'By-Products', pack: 'chakki', unit: '40kg bag', purchase_rate: 1650, sale_rate: 1800, mrp: 1850, stock_qty: 20, min_stock: 4 },
  { name: 'Maida Supreme 1kg', name_ur: 'میدہ سپریم کھلا', sku: 'CHK-006', barcode: '890000000026', category: 'By-Products', pack: 'chakki', unit: 'kg', purchase_rate: 135, sale_rate: 155, mrp: 160, stock_qty: 120, min_stock: 20 },
  { name: 'Suji / Semolina 1kg', name_ur: 'خالص سوجی', sku: 'CHK-007', barcode: '890000000027', category: 'By-Products', pack: 'chakki', unit: 'kg', purchase_rate: 140, sale_rate: 160, mrp: 170, stock_qty: 80, min_stock: 15 },
  { name: 'Wheat Grinding Service', name_ur: 'گندم چکی پسائی اجرت', sku: 'CHK-008', barcode: '890000000028', category: 'Milling Services', pack: 'chakki', unit: 'kg', purchase_rate: 0, sale_rate: 8, mrp: 8, stock_qty: 9999, min_stock: 0 },

  // Cosmetics & Beauty
  { name: 'Face Wash 100ml', name_ur: 'فیس واش', sku: 'COS-001', barcode: '890000000006', category: 'Skincare', pack: 'cosmetics', unit: 'pcs', purchase_rate: 380, sale_rate: 495, mrp: 520, stock_qty: 40, min_stock: 10 },
  { name: 'Shampoo 400ml', name_ur: 'شیمپو', sku: 'COS-002', barcode: '890000000007', category: 'Haircare', pack: 'cosmetics', unit: 'pcs', purchase_rate: 640, sale_rate: 780, mrp: 820, stock_qty: 3, min_stock: 12 },
  { name: 'Soap 135g', name_ur: 'بیوٹی صابن', sku: 'COS-003', barcode: '890000000008', category: 'Skincare', pack: 'cosmetics', unit: 'pcs', purchase_rate: 95, sale_rate: 130, mrp: 140, stock_qty: 200, min_stock: 30 },
  {
    name: 'Matte Liquid Lipstick', name_ur: 'میٹ لپ اسٹک', sku: 'COS-004', barcode: '890000000009', category: 'Makeup', pack: 'cosmetics', unit: 'pcs',
    purchase_rate: 450, sale_rate: 650, mrp: 699, stock_qty: 0, min_stock: 5,
    variants: [
      { variant_name: 'Ruby Red', price: 650, stock_qty: 10 },
      { variant_name: 'Nude Pink', price: 650, stock_qty: 12 },
      { variant_name: 'Deep Maroon', price: 680, stock_qty: 2 },
    ],
  },
  { name: 'HD Liquid Foundation 35ml', name_ur: 'ایچ ڈی فاؤنڈیشن', sku: 'COS-005', barcode: '890000000031', category: 'Makeup', pack: 'cosmetics', unit: 'bottle', purchase_rate: 980, sale_rate: 1250, mrp: 1300, stock_qty: 25, min_stock: 5 },
  { name: 'Oud Royal Perfume 50ml', name_ur: 'عود رائل پرفیوم', sku: 'COS-006', barcode: '890000000032', category: 'Fragrances', pack: 'cosmetics', unit: 'bottle', purchase_rate: 2200, sale_rate: 2800, mrp: 3000, stock_qty: 18, min_stock: 4 },
  { name: 'Nail Polish Set', name_ur: 'نیل پالش سیٹ', sku: 'COS-007', barcode: '890000000033', category: 'Nail & Beauty', pack: 'cosmetics', unit: 'set', purchase_rate: 320, sale_rate: 450, mrp: 480, stock_qty: 35, min_stock: 8 },

  // Household & Cleaning
  { name: 'Detergent Powder 1kg', name_ur: 'سرف 1 کلو', sku: 'HOU-001', barcode: '890000000010', category: 'Household & Soaps', pack: 'grocery', unit: 'pcs', purchase_rate: 420, sale_rate: 490, mrp: 510, stock_qty: 55, min_stock: 15 },
  { name: 'Dishwash Bar 400g', name_ur: 'برتن دھونے والا صابن', sku: 'HOU-002', barcode: '890000000011', category: 'Household & Soaps', pack: 'grocery', unit: 'pcs', purchase_rate: 85, sale_rate: 115, mrp: 125, stock_qty: 90, min_stock: 25 },
  { name: 'Tissue Box 200 sheets', name_ur: 'ٹشو', sku: 'HOU-003', barcode: '890000000012', category: 'Household & Soaps', pack: 'grocery', unit: 'pcs', purchase_rate: 150, sale_rate: 195, mrp: 210, stock_qty: 70, min_stock: 20 },
];

let added = 0;
for (const p of products) {
  const existing = await query('SELECT id FROM products WHERE tenant_id = $1 AND sku = $2', [tenantId, p.sku]);
  let pid;
  if (!existing.rows[0]) {
    const ir = await query(
      `INSERT INTO products (tenant_id, name, name_ur, sku, barcode, category, unit, purchase_rate, sale_rate, mrp, stock_qty, min_stock, pack, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true, $14) RETURNING id`,
      [tenantId, p.name, p.name_ur ?? null, p.sku, p.barcode, p.category, p.unit,
        p.purchase_rate ?? 0, p.sale_rate, p.mrp ?? null, p.stock_qty ?? 0, p.min_stock ?? 0, p.pack || 'all', nowIso()]
    );
    pid = ir.rows[0].id;
    added++;
  } else {
    pid = existing.rows[0].id;
    if (p.pack) {
      await query('UPDATE products SET pack = $1, category = $2 WHERE id = $3', [p.pack, p.category, pid]);
    }
  }
  if (Array.isArray(p.variants) && p.variants.length) {
    const vc = await query('SELECT COUNT(*) AS c FROM product_variants WHERE tenant_id = $1 AND product_id = $2', [tenantId, pid]);
    if (Number(vc.rows[0].c) === 0) {
      for (const v of p.variants) {
        await query(
          'INSERT INTO product_variants (tenant_id, product_id, variant_name, price, wholesale_price, stock_qty) VALUES ($1, $2, $3, $4, $5, $6)',
          [tenantId, pid, v.variant_name, v.price ?? null, v.wholesale_price ?? null, v.stock_qty ?? 0]
        );
      }
      // Variant products: product stock = sum of variant stocks.
      await query(
        `UPDATE products SET stock_qty = (
           SELECT COALESCE(SUM(stock_qty), 0) FROM product_variants WHERE tenant_id = $1 AND product_id = $2
         ) WHERE tenant_id = $1 AND id = $2`,
        [tenantId, pid]
      );
    }
  }
}
console.log(`Seeded/verified ${products.length} sample products (${added} newly added).`);

// ---------- Default Categories per Business Suite ----------
const defaultCategories = [
  // Atta Chakki & Flour Mill
  { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾', pack: 'chakki', sort_order: 1 },
  { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚', pack: 'chakki', sort_order: 2 },
  { name: 'By-Products', name_ur: 'چوکر، سوجی و میدہ', icon: '🌾', pack: 'chakki', sort_order: 3 },
  { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️', pack: 'chakki', sort_order: 4 },

  // Cosmetics & Beauty Store
  { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄', pack: 'cosmetics', sort_order: 1 },
  { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴', pack: 'cosmetics', sort_order: 2 },
  { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸', pack: 'cosmetics', sort_order: 3 },
  { name: 'Haircare', name_ur: 'ہیئر کیئر و شیمپو', icon: '💇‍♀️', pack: 'cosmetics', sort_order: 4 },
  { name: 'Nail & Beauty', name_ur: 'نیلز و بیوٹی لوازمات', icon: '💅', pack: 'cosmetics', sort_order: 5 },

  // Garments & Footwear
  { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔', pack: 'garments', sort_order: 1 },
  { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖', pack: 'garments', sort_order: 2 },
  { name: 'Ladies Collection', name_ur: 'خواتین کلیکشن', icon: '👗', pack: 'garments', sort_order: 3 },
  { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞', pack: 'garments', sort_order: 4 },

  // Hardware & Sanitary
  { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'retail', sort_order: 1 },
  { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'retail', sort_order: 2 },
  { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'retail', sort_order: 3 },
  { name: 'Fittings & Screws', name_ur: 'فٹنگز و نٹ بولٹ', icon: '🔩', pack: 'retail', sort_order: 4 },

  // Supermarket & Grocery
  { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
  { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚', pack: 'grocery', sort_order: 2 },
  { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
  { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },

  // Pharmacy & Medical
  { name: 'Tablets & Capsules', name_ur: 'گولیاں و کیپسول', icon: '💊', pack: 'pharmacy', sort_order: 1 },
  { name: 'Syrups & Suspensions', name_ur: 'شربت و سیرپ', icon: '🧪', pack: 'pharmacy', sort_order: 2 },
  { name: 'Injections', name_ur: 'انجیکشن و اینٹی بائیوٹکس', icon: '💉', pack: 'pharmacy', sort_order: 3 },
  { name: 'Surgical & First Aid', name_ur: 'طبی آلات و پٹیاں', icon: '🩹', pack: 'pharmacy', sort_order: 4 },

  // School & Campus
  { name: 'Books & Syllabi', name_ur: 'درسی کتب و کاپیاں', icon: '📚', pack: 'campus', sort_order: 1 },
  { name: 'School Uniforms', name_ur: 'اسکول یونیفارم', icon: '👕', pack: 'campus', sort_order: 2 },
  { name: 'Bags & Stationery', name_ur: 'بیگز و اسٹیشنری', icon: '🎒', pack: 'campus', sort_order: 3 },
];

for (const c of defaultCategories) {
  await query(
    `INSERT INTO categories (tenant_id, name, name_ur, icon, pack, sort_order, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, true)
     ON CONFLICT (tenant_id, name) DO UPDATE
     SET name_ur = COALESCE(EXCLUDED.name_ur, categories.name_ur),
         icon = EXCLUDED.icon,
         pack = EXCLUDED.pack,
         sort_order = EXCLUDED.sort_order`,
    [tenantId, c.name, c.name_ur, c.icon, c.pack, c.sort_order]
  );
}
console.log('Seeded business suite categories (Chakki, Cosmetics, Garments, Hardware, Grocery, Pharmacy, Campus).');

// ---------- Default settings (tenant-scoped) ----------
const settings = { store_name: 'Shopigo Demo Store', currency: 'PKR', tax_rate: '0' };
for (const [k, v] of Object.entries(settings)) {
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tenantId, k, v]
  );
}
console.log('Seeded default settings (store_name, currency, tax_rate).');

// ---------- Extra business-pack settings ----------
const dayStr = (offsetDays) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};
const extraSettings = {
  business_pack: 'retail',
  block_over_credit: '1',
  loyalty_rate: '100',
  loyalty_enabled: 'true',
  loyalty_point_value: '1',
  loyalty_min_redeem: '0',
  loyalty_expiry_days: '0',
  subscription_status: 'active',
  onboarded: '0',
  kot_ready_threshold_min: '15',
};
for (const [k, v] of Object.entries(extraSettings)) {
  await query(
    'INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (tenant_id, key) DO NOTHING',
    [tenantId, k, v]
  );
}
await query(
  'INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (tenant_id, key) DO NOTHING',
  [tenantId, 'permissions', JSON.stringify({
    admin: ['*'],
    manager: ['discount', 'void', 'refund', 'reports', 'settings'],
    cashier: [],
  })]
);
console.log('Seeded business-pack settings.');

// ---------- Suppliers ----------
const suppliers = [
  { name: 'Demo Cosmetics Supply', phone: '0300-1111111', address: 'Demo Market, Quetta' },
  { name: 'Demo Grocery Wholesale', phone: '0300-2222222', address: 'Wholesale Road, Quetta' },
];
for (const s of suppliers) {
  const fr = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND name = $2', [tenantId, s.name]);
  if (!fr.rows[0]) {
    await query(
      'INSERT INTO suppliers (tenant_id, name, phone, address, balance, is_active, created_at) VALUES ($1, $2, $3, $4, 0, true, $5)',
      [tenantId, s.name, s.phone, s.address, nowIso()]
    );
    console.log(`Seeded supplier: ${s.name}`);
  }
}

// ---------- Room-charges service product ----------
const hotR = await query("SELECT id FROM products WHERE tenant_id = $1 AND sku = 'HOT-001'", [tenantId]);
if (!hotR.rows[0]) {
  await query(
    `INSERT INTO products (tenant_id, name, sku, category, unit, purchase_rate, sale_rate, stock_qty, min_stock, is_active, created_at)
     VALUES ($1, 'Room Charges', 'HOT-001', 'Hotel', 'pcs', 0, 1, 999999, 0, true, $2)`,
    [tenantId, nowIso()]
  );
  console.log('Seeded service product: Room Charges (HOT-001).');
}

// ---------- One draft purchase order ----------
const poCheck = await query("SELECT id FROM purchase_orders WHERE tenant_id = $1 AND po_no LIKE 'PO-%' LIMIT 1", [tenantId]);
if (!poCheck.rows[0]) {
  const groceryR = await query('SELECT id FROM suppliers WHERE tenant_id = $1 AND name = $2', [tenantId, 'Demo Grocery Wholesale']);
  const sugarR = await query('SELECT id, purchase_rate FROM products WHERE tenant_id = $1 AND name = $2', [tenantId, 'Sugar 1kg']);
  const teaR = await query('SELECT id, purchase_rate FROM products WHERE tenant_id = $1 AND name = $2', [tenantId, 'Tea 950g']);
  const grocery = groceryR.rows[0];
  const sugar = sugarR.rows[0];
  const tea = teaR.rows[0];
  if (grocery && sugar && tea) {
    const poNo = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-0001`;
    const items = [
      { product_id: sugar.id, qty: 50, rate: Number(sugar.purchase_rate), total: 50 * Number(sugar.purchase_rate) },
      { product_id: tea.id, qty: 20, rate: Number(tea.purchase_rate), total: 20 * Number(tea.purchase_rate) },
    ];
    const subtotal = items.reduce((s, i) => s + i.total, 0);
    const por = await query(
      `INSERT INTO purchase_orders (tenant_id, po_no, supplier_id, status, expected_date, subtotal, created_by, created_at)
       VALUES ($1, $2, $3, 'draft', $4, $5, NULL, $6) RETURNING id`,
      [tenantId, poNo, grocery.id, dayStr(7), subtotal, nowIso()]
    );
    const poId = por.rows[0].id;
    for (const it of items) {
      await query(
        'INSERT INTO purchase_order_items (tenant_id, po_id, product_id, qty, rate, received_qty, total) VALUES ($1, $2, $3, $4, $5, 0, $6)',
        [tenantId, poId, it.product_id, it.qty, it.rate, it.total]
      );
    }
    console.log(`Seeded draft purchase order ${poNo}.`);
  }
}

// ---------- Customers ----------
const customers = [
  { name: 'Ahmed Khan', phone: '0300-3333333', address: 'Demo Street 1', credit_limit: 10000, balance: 12000 }, // over limit
  { name: 'Fatima Noor', phone: '0300-4444444', address: 'Demo Street 2', credit_limit: 20000, balance: 3500 },
  { name: 'Usman Tariq', phone: '0300-5555555', address: 'Demo Street 3', credit_limit: 15000, balance: 0 },
  { name: 'Ayesha Malik', phone: '0300-6666666', address: 'Demo Street 4', credit_limit: 5000, balance: 1200 },
  { name: 'Hassan Raza', phone: '0300-7777777', address: 'Demo Street 5', credit_limit: 8000, balance: 0 },
];
for (const c of customers) {
  const fr = await query('SELECT id FROM customers WHERE tenant_id = $1 AND name = $2', [tenantId, c.name]);
  if (!fr.rows[0]) {
    await query(
      `INSERT INTO customers (tenant_id, name, phone, address, credit_limit, balance, loyalty_points, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 0, true, $7)`,
      [tenantId, c.name, c.phone, c.address, c.credit_limit, c.balance, nowIso()]
    );
    console.log(`Seeded customer: ${c.name}`);
  }
}

// ---------- Employees (PINs -> bcrypt pin_hash) ----------
const employees = [
  { name: 'Bilal Ahmed', role: 'manager', branch: 'Main', phone: '0300-8888888', salary: 60000, pin: '1234' },
  { name: 'Sara Khan', role: 'cashier', branch: 'Main', phone: '0300-9999999', salary: 35000, pin: '2345' },
  { name: 'Usman Ali', role: 'cashier', branch: 'Main', phone: '0300-1010101', salary: 35000, pin: '3456' },
  { name: 'Imran Chef', role: 'chef', branch: 'Main', phone: '0300-1212121', salary: 45000, pin: '4567' },
];
for (const e of employees) {
  const fr = await query('SELECT id FROM employees WHERE tenant_id = $1 AND name = $2', [tenantId, e.name]);
  if (!fr.rows[0]) {
    await query(
      `INSERT INTO employees (tenant_id, branch_id, name, role, branch, phone, salary, pin_hash, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)`,
      [tenantId, branchId, e.name, e.role, e.branch, e.phone, e.salary, bcrypt.hashSync(e.pin, 10), nowIso()]
    );
    console.log(`Seeded employee: ${e.name} (${e.role}, PIN ${e.pin})`);
  }
}

// ---------- Restaurant tables ----------
const tables = [
  { name: 'T1', zone: 'Hall' }, { name: 'T2', zone: 'Hall' },
  { name: 'T3', zone: 'Hall' }, { name: 'T4', zone: 'Hall' },
  { name: 'T5', zone: 'Family' }, { name: 'T6', zone: 'Family' },
];
for (const t of tables) {
  const fr = await query('SELECT id FROM tables_r WHERE tenant_id = $1 AND name = $2', [tenantId, t.name]);
  if (!fr.rows[0]) {
    await query("INSERT INTO tables_r (tenant_id, name, zone, status) VALUES ($1, $2, $3, 'free')", [tenantId, t.name, t.zone]);
    console.log(`Seeded table: ${t.name}`);
  }
}

// ---------- Hotel rooms ----------
const rooms = [
  { number: '101', type: 'Standard', rate: 3000 }, { number: '102', type: 'Standard', rate: 3000 },
  { number: '103', type: 'Standard', rate: 3000 }, { number: '104', type: 'Standard', rate: 3000 },
  { number: '201', type: 'Deluxe', rate: 5000 }, { number: '202', type: 'Deluxe', rate: 5000 },
  { number: '203', type: 'Deluxe', rate: 5000 }, { number: '204', type: 'Deluxe', rate: 5000 },
];
for (const r of rooms) {
  const fr = await query('SELECT id FROM rooms WHERE tenant_id = $1 AND number = $2', [tenantId, r.number]);
  if (!fr.rows[0]) {
    await query("INSERT INTO rooms (tenant_id, number, type, status, rate) VALUES ($1, $2, $3, 'vacant', $4)",
      [tenantId, r.number, r.type, r.rate]);
    console.log(`Seeded room: ${r.number}`);
  }
}

// ---------- Appointments (today + tomorrow) ----------
const bilalR = await query('SELECT id FROM employees WHERE tenant_id = $1 AND name = $2', [tenantId, 'Bilal Ahmed']);
const bilal = bilalR.rows[0];
const apptCountR = await query('SELECT COUNT(*) AS c FROM appointments WHERE tenant_id = $1', [tenantId]);
if (Number(apptCountR.rows[0].c) === 0 && bilal) {
  const seedAppts = [
    { date: dayStr(0), time: '10:00', service: 'Haircut', customer_name: 'Demo Client A', phone: '0300-1313131' },
    { date: dayStr(0), time: '14:30', service: 'Facial', customer_name: 'Demo Client B', phone: '0300-1414141' },
    { date: dayStr(1), time: '11:00', service: 'Massage', customer_name: 'Demo Client C', phone: '0300-1515151' },
    { date: dayStr(1), time: '16:00', service: 'Haircut', customer_name: 'Demo Client D', phone: '0300-1616161' },
  ];
  for (const a of seedAppts) {
    await query(
      `INSERT INTO appointments (tenant_id, date, time, service, staff_id, customer_name, phone, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'booked', $8)`,
      [tenantId, a.date, a.time, a.service, bilal.id, a.customer_name, a.phone, nowIso()]
    );
  }
  console.log('Seeded 4 appointments.');
}

// ---------- Product batches ----------
const batchCountR = await query('SELECT COUNT(*) AS c FROM product_batches WHERE tenant_id = $1', [tenantId]);
if (Number(batchCountR.rows[0].c) === 0) {
  const sugarR = await query('SELECT id FROM products WHERE tenant_id = $1 AND name = $2', [tenantId, 'Sugar 1kg']);
  const teaR = await query('SELECT id FROM products WHERE tenant_id = $1 AND name = $2', [tenantId, 'Tea 950g']);
  if (sugarR.rows[0]) {
    await query('INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [tenantId, sugarR.rows[0].id, 'SUG-SEP26', dayStr(20), 120, nowIso()]); // expiring in ~20 days
  }
  if (teaR.rows[0]) {
    await query('INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [tenantId, teaR.rows[0].id, 'TEA-AUG26', dayStr(-1), 4, nowIso()]); // expired yesterday
  }
  console.log('Seeded product batches (1 expiring soon, 1 expired).');
}

// ---------- Sample expenses ----------
const expCountR = await query('SELECT COUNT(*) AS c FROM expenses WHERE tenant_id = $1', [tenantId]);
if (Number(expCountR.rows[0].c) === 0) {
  await query('INSERT INTO expenses (tenant_id, date, category, amount, note, by_user, created_at) VALUES ($1, $2, $3, $4, $5, NULL, $6)',
    [tenantId, dayStr(0), 'Utilities', 2500, 'Electricity bill (demo)', nowIso()]);
  await query('INSERT INTO expenses (tenant_id, date, category, amount, note, by_user, created_at) VALUES ($1, $2, $3, $4, $5, NULL, $6)',
    [tenantId, dayStr(0), 'Rent', 30000, 'Monthly shop rent (demo)', nowIso()]);
  console.log('Seeded 2 sample expenses.');
}

console.log('Business-pack seed complete.');

// ---------- Demo promo codes ----------
const promoCountR = await query('SELECT COUNT(*) AS c FROM promo_codes WHERE tenant_id = $1', [tenantId]);
if (Number(promoCountR.rows[0].c) === 0) {
  const promos = [
    { code: 'WELCOME10', type: 'percent', value: 10, min_bill: 0, max_discount: 500, valid_from: dayStr(-1), valid_to: dayStr(365), usage_limit: null },
    { code: 'FLAT100', type: 'flat', value: 100, min_bill: 1000, max_discount: null, valid_from: dayStr(-1), valid_to: dayStr(365), usage_limit: null },
  ];
  for (const p of promos) {
    await query(
      `INSERT INTO promo_codes (tenant_id, code, type, value, min_bill, max_discount, valid_from, valid_to, usage_limit, used_count, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, true, $10)
       ON CONFLICT (tenant_id, code) DO NOTHING`,
      [tenantId, p.code, p.type, p.value, p.min_bill, p.max_discount, p.valid_from, p.valid_to, p.usage_limit, nowIso()]
    );
  }
  console.log('Seeded 2 demo promo codes (WELCOME10, FLAT100).');
}

console.log('Seed complete.');

// ---------- Category placeholder images (inline SVG, no external downloads) ----------
// Writes seed-<slug>.svg files into backend/uploads/ (colored rounded square
// with the category initial) and assigns them to seeded products that have no
// image_url yet. Idempotent: files are only written when missing.
{
  const { UPLOAD_DIR } = await import('./routes/uploads.js');
  const fs = await import('node:fs');
  const path = await import('node:path');

  const SEED_CATS = [
    { slug: 'grocery', letter: 'G', bg: '#E6F6EF', fg: '#0E9F6E' },
    { slug: 'cosmetics', letter: 'C', bg: '#FCE7F3', fg: '#DB2777' },
    { slug: 'household', letter: 'H', bg: '#DBEAFE', fg: '#2563EB' },
    { slug: 'hotel', letter: 'R', bg: '#EDE9FE', fg: '#7C3AED' },
    { slug: 'default', letter: 'S', bg: '#F3F4F6', fg: '#6B7280' },
  ];
  const svgFor = (letter, bg, fg) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">` +
    `<rect width="256" height="256" rx="48" fill="${bg}"/>` +
    `<text x="128" y="172" font-size="132" text-anchor="middle" font-family="sans-serif" font-weight="bold" fill="${fg}">${letter}</text>` +
    `</svg>`;

  for (const c of SEED_CATS) {
    const file = path.join(UPLOAD_DIR, `seed-${c.slug}.svg`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, svgFor(c.letter, c.bg, c.fg));
  }
  const known = new Set(SEED_CATS.map((c) => c.slug));
  const slugOf = (cat) => {
    const s = String(cat || '').trim().toLowerCase();
    return known.has(s) ? s : 'default';
  };
  const catRows = await query(
    "SELECT DISTINCT category FROM products WHERE tenant_id = $1 AND image_url IS NULL AND category IS NOT NULL AND category <> ''",
    [tenantId]
  );
  for (const r of catRows.rows) {
    await query(
      'UPDATE products SET image_url = $1 WHERE tenant_id = $2 AND image_url IS NULL AND category = $3',
      [`/uploads/seed-${slugOf(r.category)}.svg`, tenantId, r.category]
    );
  }
  console.log('Seeded category placeholder images (backend/uploads/seed-*.svg).');
}

process.exit(0);
