// Sample demo data for Shopigo Cloud PWA & All-in-One Commercial ERP
const daysAgoISO = (d) => {
  const dt = new Date(Date.now() - d * 86400000);
  return dt.toISOString();
};
const daysAgoDate = (d) => daysAgoISO(d).slice(0, 10);
const futureMonth = (monthsAhead) => {
  const dt = new Date();
  dt.setMonth(dt.getMonth() + monthsAhead);
  return dt.toISOString().slice(0, 7);
};

export const SAMPLE_WAREHOUSES = [
  { id: 'wh_shop', name: 'Main Shop Counter', name_ur: 'مین شاپ کاؤنٹر', type: 'retail', location: 'Front Counter' },
  { id: 'wh_godown', name: 'Central Godown #1', name_ur: 'مرکزی گودام #1', type: 'warehouse', location: 'Basement / Back Godown' },
  { id: 'wh_van', name: 'Delivery Van #1', name_ur: 'ڈلیوری وین #1', type: 'van', location: 'Field Route PJP' },
];

export const SAMPLE_PRODUCTS = [
  // Grocery & Supermarket (with Multi-Unit Carton conversions & Wholesale Tiers)
  {
    id: 'prd_gro_1', name: 'Pulses & Daal Collection', name_ur: 'دالیں و اناج کلیکشن', sku: 'GRO-DAL-00', barcode: '890000000050',
    category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', secondary_unit: '25kg Bag', unit_conversion: 25,
    purchase_rate: 240, sale_rate: 290, wholesale_rate: 270, distributor_rate: 258, wholesale_min_qty: 10, mrp: 300,
    stock_qty: 350, min_stock: 40, warehouse_stocks: { wh_shop: 150, wh_godown: 200, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(12),
    variants: [
      { id: 'var_dal_1', variant_name: 'Daal Chana (دال چنا)', sku: 'GRO-DAL-00-1', barcode: '8900000000501', price: 260, wholesale_price: 242, stock_qty: 120 },
      { id: 'var_dal_2', variant_name: 'Daal Moong Dhali (دال مونگ دھلی)', sku: 'GRO-DAL-00-2', barcode: '8900000000502', price: 320, wholesale_price: 298, stock_qty: 90 },
      { id: 'var_dal_3', variant_name: 'Daal Masoor (دال مسور)', sku: 'GRO-DAL-00-3', barcode: '8900000000503', price: 290, wholesale_price: 272, stock_qty: 80 },
      { id: 'var_dal_4', variant_name: 'Daal Maash Dhali (دال ماش دھلی)', sku: 'GRO-DAL-00-4', barcode: '8900000000504', price: 420, wholesale_price: 395, stock_qty: 60 },
    ],
  },
  {
    id: 'prd_gro_2', name: 'Daal Chana Special 1kg', name_ur: 'دال چنا اسپیشل 1 کلو', sku: 'GRO-DAL-01', barcode: '890000000051',
    category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', secondary_unit: '50kg Bori', unit_conversion: 50,
    purchase_rate: 220, sale_rate: 260, wholesale_rate: 242, distributor_rate: 232, wholesale_min_qty: 10, mrp: 275,
    stock_qty: 150, min_stock: 25, warehouse_stocks: { wh_shop: 50, wh_godown: 100, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(10),
  },
  {
    id: 'prd_gro_3', name: 'Sugar 1kg (چینی)', name_ur: 'چینی 1 کلو', sku: 'GRO-001', barcode: '890000000001',
    category: 'Rice & Flour', pack: 'grocery', unit: 'kg', secondary_unit: '50kg Bori', unit_conversion: 50,
    purchase_rate: 128, sale_rate: 145, wholesale_rate: 136, distributor_rate: 132, wholesale_min_qty: 10, mrp: 150,
    stock_qty: 220, min_stock: 25, warehouse_stocks: { wh_shop: 70, wh_godown: 150, wh_van: 0 },
    batch_no: 'SUG-26A', expiry_date: futureMonth(10), is_active: true, created_at: daysAgoISO(14),
  },
  {
    id: 'prd_gro_4', name: 'Cooking Oil 1L Pouch', name_ur: 'کوکنگ آئل 1 لیٹر', sku: 'GRO-002', barcode: '890000000002',
    category: 'Pulses & Oil', pack: 'grocery', unit: 'ltr', secondary_unit: 'Carton (12x)', unit_conversion: 12,
    purchase_rate: 520, sale_rate: 585, wholesale_rate: 555, distributor_rate: 540, wholesale_min_qty: 6, mrp: 600,
    stock_qty: 96, min_stock: 12, warehouse_stocks: { wh_shop: 36, wh_godown: 48, wh_van: 12 },
    batch_no: 'OIL-882', expiry_date: futureMonth(2), is_active: true, created_at: daysAgoISO(8),
  },
  {
    id: 'prd_gro_5', name: 'Rice Basmati Super Kernel 5kg', name_ur: 'باسمتی چاول 5 کلو', sku: 'GRO-003', barcode: '890000000003',
    category: 'Rice & Flour', pack: 'grocery', unit: 'bag', secondary_unit: 'Bale (10x)', unit_conversion: 10,
    purchase_rate: 1650, sale_rate: 1890, wholesale_rate: 1790, distributor_rate: 1730, wholesale_min_qty: 5, mrp: 1950,
    stock_qty: 45, min_stock: 10, warehouse_stocks: { wh_shop: 15, wh_godown: 30, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(9),
  },
  {
    id: 'prd_gro_6', name: 'Danedar Tea 950g Pack', name_ur: 'چائے دانہ دار 950 گرام', sku: 'GRO-004', barcode: '890000000004',
    category: 'Beverages & Snacks', pack: 'grocery', unit: 'pack', secondary_unit: 'Carton (12x)', unit_conversion: 12,
    purchase_rate: 1380, sale_rate: 1520, wholesale_rate: 1460, distributor_rate: 1425, wholesale_min_qty: 6, mrp: 1560,
    stock_qty: 28, min_stock: 15, warehouse_stocks: { wh_shop: 16, wh_godown: 12, wh_van: 0 },
    batch_no: 'TEA-410', expiry_date: futureMonth(1), is_active: true, created_at: daysAgoISO(6),
  },
  {
    id: 'prd_gro_7', name: 'Wheat Flour 20kg Bag', name_ur: 'آٹا 20 کلو تھیلا', sku: 'GRO-005', barcode: '890000000005',
    category: 'Rice & Flour', pack: 'grocery', unit: '20kg bag', secondary_unit: 'Lot (10 Bags)', unit_conversion: 10,
    purchase_rate: 2450, sale_rate: 2680, wholesale_rate: 2580, distributor_rate: 2520, wholesale_min_qty: 5, mrp: 2750,
    stock_qty: 30, min_stock: 8, warehouse_stocks: { wh_shop: 10, wh_godown: 20, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(5),
  },

  // Atta Chakki & Flour Mill
  {
    id: 'prd_chk_1', name: 'Raw Wheat 50kg (گندم بوری)', name_ur: 'گندم خام (منڈی بوری)', sku: 'CHK-001', barcode: '890000000021',
    category: 'Raw Wheat', pack: 'chakki', unit: '50kg bag', secondary_unit: 'Ton (20 Bags)', unit_conversion: 20,
    purchase_rate: 4200, sale_rate: 4500, wholesale_rate: 4380, distributor_rate: 4300, wholesale_min_qty: 5, mrp: 4600,
    stock_qty: 40, min_stock: 10, warehouse_stocks: { wh_shop: 10, wh_godown: 30, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(7),
  },
  {
    id: 'prd_chk_2', name: 'Whole Wheat Flour 20kg (چکی آٹا)', name_ur: 'خالص چکی آٹا (20 کلو تھیلا)', sku: 'CHK-002', barcode: '890000000022',
    category: 'Flour Bags', pack: 'chakki', unit: '20kg bag', secondary_unit: 'Lot (10 Bags)', unit_conversion: 10,
    purchase_rate: 2400, sale_rate: 2600, wholesale_rate: 2510, distributor_rate: 2460, wholesale_min_qty: 5, mrp: 2650,
    stock_qty: 35, min_stock: 8, warehouse_stocks: { wh_shop: 15, wh_godown: 20, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(4),
  },
  {
    id: 'prd_chk_3', name: 'Whole Wheat Flour 10kg', name_ur: 'خالص چکی آٹا (10 کلو تھیلا)', sku: 'CHK-003', barcode: '890000000023',
    category: 'Flour Bags', pack: 'chakki', unit: '10kg bag', secondary_unit: 'Lot (10 Bags)', unit_conversion: 10,
    purchase_rate: 1250, sale_rate: 1350, wholesale_rate: 1300, distributor_rate: 1275, wholesale_min_qty: 5, mrp: 1380,
    stock_qty: 25, min_stock: 5, warehouse_stocks: { wh_shop: 15, wh_godown: 10, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(4),
  },
  {
    id: 'prd_chk_4', name: 'Wheat Grinding Service (پسائی اجرت)', name_ur: 'گندم چکی پسائی اجرت', sku: 'CHK-008', barcode: '890000000028',
    category: 'Milling Services', pack: 'chakki', unit: 'kg', secondary_unit: 'Mann (40kg)', unit_conversion: 40,
    purchase_rate: 0, sale_rate: 8, wholesale_rate: 7, distributor_rate: 6, wholesale_min_qty: 40, mrp: 8,
    stock_qty: 9999, is_service: true, min_stock: 0, warehouse_stocks: { wh_shop: 9999, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(3),
  },

  // Cosmetics & Beauty Store
  {
    id: 'prd_cos_1', name: 'Gentle Face Wash 100ml', name_ur: 'فیس واش 100 ملی لیٹر', sku: 'COS-001', barcode: '890000000006',
    category: 'Skincare', pack: 'cosmetics', unit: 'pcs', secondary_unit: 'Box (12x)', unit_conversion: 12,
    purchase_rate: 380, sale_rate: 495, wholesale_rate: 440, distributor_rate: 410, wholesale_min_qty: 6, mrp: 520,
    stock_qty: 40, min_stock: 10, warehouse_stocks: { wh_shop: 24, wh_godown: 16, wh_van: 0 },
    batch_no: 'COS-101', expiry_date: futureMonth(3), is_active: true, created_at: daysAgoISO(11),
  },
  {
    id: 'prd_cos_2', name: 'Anti-Dandruff Shampoo 400ml', name_ur: 'شیمپو 400 ملی لیٹر', sku: 'COS-002', barcode: '890000000007',
    category: 'Haircare', pack: 'cosmetics', unit: 'pcs', secondary_unit: 'Carton (24x)', unit_conversion: 24,
    purchase_rate: 640, sale_rate: 780, wholesale_rate: 720, distributor_rate: 685, wholesale_min_qty: 6, mrp: 820,
    stock_qty: 30, min_stock: 12, warehouse_stocks: { wh_shop: 18, wh_godown: 12, wh_van: 0 },
    batch_no: 'SHM-205', expiry_date: futureMonth(8), is_active: true, created_at: daysAgoISO(9),
  },
  {
    id: 'prd_cos_3', name: 'Matte Liquid Longstay Lipstick', name_ur: 'میٹ لپ اسٹک', sku: 'COS-004', barcode: '890000000009',
    category: 'Makeup', pack: 'cosmetics', unit: 'pcs', secondary_unit: 'Box (12x)', unit_conversion: 12,
    purchase_rate: 450, sale_rate: 650, wholesale_rate: 560, distributor_rate: 510, wholesale_min_qty: 6, mrp: 699,
    stock_qty: 40, min_stock: 5, warehouse_stocks: { wh_shop: 40, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(8),
    variants: [
      { id: 'var_lip_01', sku: 'COS-004-01', barcode: '8900000000091', variant_name: 'Shade #01 — Ruby Red', size: '01', color: 'Ruby Red', price: 650, wholesale_price: 560, stock_qty: 12 },
      { id: 'var_lip_02', sku: 'COS-004-02', barcode: '8900000000092', variant_name: 'Shade #02 — Nude Pink', size: '02', color: 'Nude Pink', price: 650, wholesale_price: 560, stock_qty: 10 },
      { id: 'var_lip_03', sku: 'COS-004-03', barcode: '8900000000093', variant_name: 'Shade #03 — Berry Plum', size: '03', color: 'Berry Plum', price: 650, wholesale_price: 560, stock_qty: 10 },
      { id: 'var_lip_04', sku: 'COS-004-04', barcode: '8900000000094', variant_name: 'Shade #04 — Coral Rose', size: '04', color: 'Coral Rose', price: 650, wholesale_price: 560, stock_qty: 8 },
    ],
  },
  {
    id: 'prd_cos_4', name: 'Oud Royal Perfume Spray 50ml', name_ur: 'عود رائل پرفیوم 50 ملی', sku: 'COS-006', barcode: '890000000032',
    category: 'Fragrances', pack: 'cosmetics', unit: 'bottle', secondary_unit: 'Box (6x)', unit_conversion: 6,
    purchase_rate: 2200, sale_rate: 2800, wholesale_rate: 2550, distributor_rate: 2400, wholesale_min_qty: 6, mrp: 3000,
    stock_qty: 18, min_stock: 4, warehouse_stocks: { wh_shop: 12, wh_godown: 6, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(6),
  },

  // Garments & Footwear
  {
    id: 'prd_gar_1', name: 'Premium Cotton Shalwar Kameez', name_ur: 'مردانہ کاٹن شلوار قمیض', sku: 'GAR-001', barcode: '890000000041',
    category: 'Suits & Shirts', pack: 'garments', unit: 'suit', secondary_unit: 'Bundle (10x)', unit_conversion: 10,
    purchase_rate: 2200, sale_rate: 3200, wholesale_rate: 2750, distributor_rate: 2500, wholesale_min_qty: 5, mrp: 3500,
    stock_qty: 30, min_stock: 5, warehouse_stocks: { wh_shop: 18, wh_godown: 12, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(12),
    variants: [
      { id: 'var_gar_s', variant_name: 'S (White)', size: 'S', color: 'White', sku: 'GAR-001-S-WHT', barcode: '8900000000411', price: 3200, wholesale_price: 2750, stock_qty: 8 },
      { id: 'var_gar_m', variant_name: 'M (Black)', size: 'M', color: 'Black', sku: 'GAR-001-M-BLK', barcode: '8900000000412', price: 3200, wholesale_price: 2750, stock_qty: 12 },
      { id: 'var_gar_l', variant_name: 'L (Navy Blue)', size: 'L', color: 'Navy Blue', sku: 'GAR-001-L-NVY', barcode: '8900000000413', price: 3200, wholesale_price: 2750, stock_qty: 10 },
    ],
  },
  {
    id: 'prd_gar_2', name: 'Denim Stretch Jeans 32-38', name_ur: 'مردانہ ڈینم جینز پینٹ', sku: 'GAR-002', barcode: '890000000042',
    category: 'Pants & Trousers', pack: 'garments', unit: 'pcs', secondary_unit: 'Dozen (12x)', unit_conversion: 12,
    purchase_rate: 1400, sale_rate: 2100, wholesale_rate: 1750, distributor_rate: 1620, wholesale_min_qty: 6, mrp: 2300,
    stock_qty: 25, min_stock: 6, warehouse_stocks: { wh_shop: 15, wh_godown: 10, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(10),
    variants: [
      { id: 'var_jean_32', variant_name: '32 (Blue)', size: '32', color: 'Blue', sku: 'GAR-002-32', barcode: '8900000000421', price: 2100, wholesale_price: 1750, stock_qty: 5 },
      { id: 'var_jean_34', variant_name: '34 (Blue)', size: '34', color: 'Blue', sku: 'GAR-002-34', barcode: '8900000000422', price: 2100, wholesale_price: 1750, stock_qty: 8 },
      { id: 'var_jean_36', variant_name: '36 (Black)', size: '36', color: 'Black', sku: 'GAR-002-36', barcode: '8900000000423', price: 2100, wholesale_price: 1750, stock_qty: 7 },
      { id: 'var_jean_38', variant_name: '38 (Black)', size: '38', color: 'Black', sku: 'GAR-002-38', barcode: '8900000000424', price: 2100, wholesale_price: 1750, stock_qty: 5 },
    ],
  },
  {
    id: 'prd_gar_3', name: 'Casual Leather Loafers / Shoes', name_ur: 'چمڑے کے کیژول جوتے', sku: 'GAR-003', barcode: '890000000043',
    category: 'Footwear', pack: 'garments', unit: 'pair', secondary_unit: 'Carton (12x)', unit_conversion: 12,
    purchase_rate: 2800, sale_rate: 3900, wholesale_rate: 3400, distributor_rate: 3150, wholesale_min_qty: 6, mrp: 4200,
    stock_qty: 20, min_stock: 4, warehouse_stocks: { wh_shop: 12, wh_godown: 8, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(9),
    variants: [
      { id: 'var_shoe_40', variant_name: '40 (Brown)', size: '40', color: 'Brown', sku: 'GAR-003-40', barcode: '8900000000431', price: 3900, wholesale_price: 3400, stock_qty: 2 },
      { id: 'var_shoe_41', variant_name: '41 (Brown)', size: '41', color: 'Brown', sku: 'GAR-003-41', barcode: '8900000000432', price: 3900, wholesale_price: 3400, stock_qty: 3 },
      { id: 'var_shoe_42', variant_name: '42 (Black)', size: '42', color: 'Black', sku: 'GAR-003-42', barcode: '8900000000433', price: 3900, wholesale_price: 3400, stock_qty: 6 },
      { id: 'var_shoe_43', variant_name: '43 (Black)', size: '43', color: 'Black', sku: 'GAR-003-43', barcode: '8900000000434', price: 3900, wholesale_price: 3400, stock_qty: 5 },
      { id: 'var_shoe_44', variant_name: '44 (Black)', size: '44', color: 'Black', sku: 'GAR-003-44', barcode: '8900000000435', price: 3900, wholesale_price: 3400, stock_qty: 3 },
      { id: 'var_shoe_45', variant_name: '45 (Black)', size: '45', color: 'Black', sku: 'GAR-003-45', barcode: '8900000000436', price: 3900, wholesale_price: 3400, stock_qty: 1 },
    ],
  },

  // Hardware & Sanitary (Canonical pack: 'hardware')
  {
    id: 'prd_hrd_1', name: 'Impact Drill Machine 13mm', name_ur: 'ڈرل مشین 13 ملی میٹر', sku: 'HRD-001', barcode: '890000000061',
    category: 'Tools & Machinery', pack: 'hardware', unit: 'pcs', secondary_unit: 'Carton (5x)', unit_conversion: 5,
    purchase_rate: 4500, sale_rate: 5800, wholesale_rate: 5200, distributor_rate: 4950, wholesale_min_qty: 3, mrp: 6200,
    stock_qty: 12, min_stock: 3, warehouse_stocks: { wh_shop: 6, wh_godown: 6, wh_van: 0 },
    track_serial: true, warranty_months: 12,
    is_active: true, created_at: daysAgoISO(15),
  },
  {
    id: 'prd_hrd_2', name: 'PPRC Cold/Hot Water Pipe 25mm 13ft', name_ur: 'پی پی آر سی پائپ 25 ملی', sku: 'HRD-002', barcode: '890000000062',
    category: 'Sanitary & Pipes', pack: 'hardware', unit: 'length', secondary_unit: 'Bundle (25x)', unit_conversion: 25,
    purchase_rate: 420, sale_rate: 560, wholesale_rate: 495, distributor_rate: 465, wholesale_min_qty: 10, mrp: 600,
    stock_qty: 100, min_stock: 20, warehouse_stocks: { wh_shop: 25, wh_godown: 75, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(11),
  },
  {
    id: 'prd_hrd_3', name: 'Premium Weather Emulsion 16L', name_ur: 'وال پینٹ بالٹی 16 لیٹر', sku: 'HRD-003', barcode: '890000000063',
    category: 'Paints & Chemicals', pack: 'hardware', unit: 'bucket', secondary_unit: 'Pallet (8x)', unit_conversion: 8,
    purchase_rate: 6800, sale_rate: 8500, wholesale_rate: 7900, distributor_rate: 7450, wholesale_min_qty: 4, mrp: 9000,
    stock_qty: 15, min_stock: 4, warehouse_stocks: { wh_shop: 7, wh_godown: 8, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(7),
  },

  // FMCG Distribution & Wholesale Cartons
  {
    id: 'prd_dst_1', name: 'Tapal Danedar Master Carton (24x)', name_ur: 'ٹپال دانہ دار ماسٹر کارٹن (24 پیک)', sku: 'DST-001', barcode: '890000000071',
    category: 'Wholesale Cartons', pack: 'distribution', unit: 'carton', secondary_unit: 'Pallet (20 Ctn)', unit_conversion: 20,
    purchase_rate: 16200, sale_rate: 17400, wholesale_rate: 16900, distributor_rate: 16500, wholesale_min_qty: 3, mrp: 18000,
    stock_qty: 42, min_stock: 6, warehouse_stocks: { wh_shop: 10, wh_godown: 26, wh_van: 6 },
    batch_no: 'DST-TAP-901', expiry_date: futureMonth(7), is_active: true, created_at: daysAgoISO(6),
  },
  {
    id: 'prd_dst_2', name: 'Surf Excel 1kg Wholesale Bale (12x)', name_ur: 'سرف ایکسل 1 کلو ہول سیل بیل (12 پیک)', sku: 'DST-002', barcode: '890000000072',
    category: 'Wholesale Cartons', pack: 'distribution', unit: 'bale', secondary_unit: 'Pallet (15 Bales)', unit_conversion: 15,
    purchase_rate: 6200, sale_rate: 6850, wholesale_rate: 6600, distributor_rate: 6420, wholesale_min_qty: 3, mrp: 7100,
    stock_qty: 30, min_stock: 5, warehouse_stocks: { wh_shop: 8, wh_godown: 16, wh_van: 6 },
    batch_no: 'DST-SRF-402', expiry_date: futureMonth(11), is_active: true, created_at: daysAgoISO(5),
  },

  {
    id: 'prd_dst_3', name: 'Cooking Oil 5L DSR Pack (4x)', name_ur: 'کوکنگ آئل 5 لیٹر ڈی ایس آر پیک', sku: 'DST-003', barcode: '890000000073',
    category: 'Wholesale Cartons', pack: 'distribution', unit: 'carton', secondary_unit: 'Pallet (12 Ctn)', unit_conversion: 12,
    purchase_rate: 9800, sale_rate: 10450, wholesale_rate: 10150, distributor_rate: 9950, wholesale_min_qty: 3, mrp: 10800,
    stock_qty: 26, min_stock: 5, warehouse_stocks: { wh_shop: 6, wh_godown: 14, wh_van: 6 },
    batch_no: 'DST-OIL-118', expiry_date: futureMonth(9), is_active: true, created_at: daysAgoISO(4),
  },
  {
    id: 'prd_dst_4', name: 'Biscuit Family Pack Master Carton (24x)', name_ur: 'بسکٹ فیملی پیک ماسٹر کارٹن', sku: 'DST-004', barcode: '890000000074',
    category: 'Wholesale Cartons', pack: 'distribution', unit: 'carton', secondary_unit: 'Pallet (18 Ctn)', unit_conversion: 18,
    purchase_rate: 5400, sale_rate: 5900, wholesale_rate: 5650, distributor_rate: 5500, wholesale_min_qty: 4, mrp: 6200,
    stock_qty: 34, min_stock: 6, warehouse_stocks: { wh_shop: 8, wh_godown: 18, wh_van: 8 },
    batch_no: 'DST-BSC-220', expiry_date: futureMonth(5), is_active: true, created_at: daysAgoISO(3),
  },

  // Electronics / Mobile / Solar (IMEI & Warranty Serial Tracking)
  {
    id: 'prd_elc_1', name: 'Samsung Galaxy A15 128GB', name_ur: 'سام سنگ گلیکسی A15 موبائل', sku: 'ELC-001', barcode: '890000000081',
    category: 'Electronics & Mobiles', pack: 'electronics', unit: 'pcs', secondary_unit: 'Master Box (10x)', unit_conversion: 10,
    purchase_rate: 43500, sale_rate: 48500, wholesale_rate: 46500, distributor_rate: 45200, wholesale_min_qty: 3, mrp: 49999,
    stock_qty: 3, min_stock: 2, warehouse_stocks: { wh_shop: 2, wh_godown: 1, wh_van: 0 },
    track_serial: true, warranty_months: 12,
    is_active: true, created_at: daysAgoISO(5),
  },
  {
    id: 'prd_elc_2', name: 'Inverex Nitrox 3.2kW Solar Inverter', name_ur: 'انوریکس سولر انورٹر 3.2 کلو واٹ', sku: 'ELC-002', barcode: '890000000082',
    category: 'Electronics & Mobiles', pack: 'electronics', unit: 'unit', secondary_unit: 'Carton (2x)', unit_conversion: 2,
    purchase_rate: 98000, sale_rate: 112000, wholesale_rate: 106000, distributor_rate: 102000, wholesale_min_qty: 2, mrp: 118000,
    stock_qty: 2, min_stock: 1, warehouse_stocks: { wh_shop: 1, wh_godown: 1, wh_van: 0 },
    track_serial: true, warranty_months: 24,
    is_active: true, created_at: daysAgoISO(4),
  },
  {
    id: 'prd_elc_3', name: 'Fast Charger 25W USB-C', name_ur: 'فاسٹ چارجر 25 واٹ', sku: 'ELC-003', barcode: '890000000083',
    category: 'Accessories', pack: 'electronics', unit: 'pcs', secondary_unit: 'Box (20x)', unit_conversion: 20,
    purchase_rate: 850, sale_rate: 1250, wholesale_rate: 1050, distributor_rate: 980, wholesale_min_qty: 10, mrp: 1400,
    stock_qty: 60, min_stock: 10, warehouse_stocks: { wh_shop: 35, wh_godown: 25, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(3),
  },

  // Services & Salon (service items — no stock deduction)
  {
    id: 'prd_svc_1', name: 'Haircut & Styling', name_ur: 'بال کٹائی و اسٹائلنگ', sku: 'SVC-001', barcode: '890000000091',
    category: 'Salon Services', pack: 'services', unit: 'service', secondary_unit: '', unit_conversion: 1,
    purchase_rate: 0, sale_rate: 500, wholesale_rate: 500, distributor_rate: 500, wholesale_min_qty: 1, mrp: 500,
    stock_qty: 0, is_service: true, min_stock: 0, warehouse_stocks: { wh_shop: 0, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(3),
  },
  {
    id: 'prd_svc_2', name: 'Beard Trim & Shave', name_ur: 'داڑھی تراش و شیو', sku: 'SVC-002', barcode: '890000000092',
    category: 'Salon Services', pack: 'services', unit: 'service', secondary_unit: '', unit_conversion: 1,
    purchase_rate: 0, sale_rate: 300, wholesale_rate: 300, distributor_rate: 300, wholesale_min_qty: 1, mrp: 300,
    stock_qty: 0, is_service: true, min_stock: 0, warehouse_stocks: { wh_shop: 0, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(3),
  },
  {
    id: 'prd_svc_3', name: 'Facial Treatment', name_ur: 'فیشل ٹریٹمنٹ', sku: 'SVC-003', barcode: '890000000093',
    category: 'Salon Services', pack: 'services', unit: 'service', secondary_unit: '', unit_conversion: 1,
    purchase_rate: 400, sale_rate: 1500, wholesale_rate: 1500, distributor_rate: 1500, wholesale_min_qty: 1, mrp: 1500,
    stock_qty: 0, is_service: true, min_stock: 0, warehouse_stocks: { wh_shop: 0, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(2),
  },
  {
    id: 'prd_svc_4', name: 'Workshop Labor (per job)', name_ur: 'ورکشاپ مزدوری فی کام', sku: 'SVC-004', barcode: '890000000094',
    category: 'Workshop Services', pack: 'services', unit: 'job', secondary_unit: '', unit_conversion: 1,
    purchase_rate: 0, sale_rate: 1000, wholesale_rate: 1000, distributor_rate: 1000, wholesale_min_qty: 1, mrp: 1000,
    stock_qty: 0, is_service: true, min_stock: 0, warehouse_stocks: { wh_shop: 0, wh_godown: 0, wh_van: 0 },
    is_active: true, created_at: daysAgoISO(2),
  },
];

export const SAMPLE_IMEI_SERIALS = [
  { id: 'ser_1', product_id: 'prd_elc_1', product_name: 'Samsung Galaxy A15 128GB', serial_no: '358492091122331', warehouse_id: 'wh_shop', status: 'in_stock', warranty_months: 12, created_at: daysAgoISO(5) },
  { id: 'ser_2', product_id: 'prd_elc_1', product_name: 'Samsung Galaxy A15 128GB', serial_no: '358492091122332', warehouse_id: 'wh_shop', status: 'in_stock', warranty_months: 12, created_at: daysAgoISO(5) },
  { id: 'ser_3', product_id: 'prd_elc_1', product_name: 'Samsung Galaxy A15 128GB', serial_no: '358492091122333', warehouse_id: 'wh_godown', status: 'in_stock', warranty_months: 12, created_at: daysAgoISO(5) },
  { id: 'ser_4', product_id: 'prd_elc_2', product_name: 'Inverex Nitrox 3.2kW Solar Inverter', serial_no: 'INV-32KW-2026-901', warehouse_id: 'wh_shop', status: 'in_stock', warranty_months: 24, created_at: daysAgoISO(4) },
  { id: 'ser_5', product_id: 'prd_elc_2', product_name: 'Inverex Nitrox 3.2kW Solar Inverter', serial_no: 'INV-32KW-2026-902', warehouse_id: 'wh_godown', status: 'in_stock', warranty_months: 24, created_at: daysAgoISO(4) },
  { id: 'ser_6', product_id: 'prd_hrd_1', product_name: 'Impact Drill Machine 13mm', serial_no: 'DRL-13MM-5501', warehouse_id: 'wh_shop', status: 'in_stock', warranty_months: 12, created_at: daysAgoISO(10) },
];

export const SAMPLE_CUSTOMERS = [
  { id: 'cust_walkin', name: 'Walk-in Customer (Cash)', name_ur: 'نقد گاہک (کاؤنٹر سیل)', phone: '0300-0000000', address: 'Counter Sale', balance: 0, current_balance: 0, credit_limit: 0, loyalty_points: 0, price_tier: 'retail', shop_name: 'Cash Sale' },
  { id: 'cust_1', name: 'Haji Rasheed General Store', name_ur: 'حاجی رشید جنرل اسٹور', shop_name: 'Haji Rasheed General Store', shopkeeper_name: 'Haji Rasheed', phone: '0300-1234567', address: 'Main Bazar, Shop #12', route_area: 'Main City Route', balance: 28500, current_balance: 28500, credit_limit: 50000, loyalty_points: 340, price_tier: 'wholesale' },
  { id: 'cust_2', name: 'Al-Madina Traders & Bakery', name_ur: 'المدینہ ٹریڈرز و بیکری', shop_name: 'Al-Madina Traders', shopkeeper_name: 'Muhammad Aslam', phone: '0301-7654321', address: 'Circular Road, Chowk', route_area: 'Circular Road Route', balance: 14200, current_balance: 14200, credit_limit: 30000, loyalty_points: 185, price_tier: 'wholesale' },
  { id: 'cust_3', name: 'Malik Zafar Contractor', name_ur: 'ملک ظفر ٹھیکیدار', shop_name: 'Zafar Hardware & Building', shopkeeper_name: 'Malik Zafar', phone: '0303-9876543', address: 'Model Town Block B', route_area: 'Model Town Route', balance: 45700, current_balance: 45700, credit_limit: 40000, loyalty_points: 510, price_tier: 'distributor' },
  { id: 'cust_4', name: 'Bismillah Super Mart', name_ur: 'بسم اللہ سپر مارٹ', shop_name: 'Bismillah Super Mart', shopkeeper_name: 'Sheikh Noman', phone: '0321-4455667', address: 'Jinnah Road Bazar', route_area: 'Main City Route', balance: 19600, current_balance: 19600, credit_limit: 35000, loyalty_points: 220, price_tier: 'wholesale' },
];

export const SAMPLE_CUSTOMER_LEDGER = [
  { id: 'cl_1', customer_id: 'cust_1', date: daysAgoDate(45), ref: 'INV-2026-081', description: 'Wholesale Cooking Oil & Rice', debit: 38500, credit: 0, note: '30d credit', created_at: daysAgoISO(45) },
  { id: 'cl_2', customer_id: 'cust_1', date: daysAgoDate(22), ref: 'PAY-104', description: 'Cash Recovery (Part)', debit: 0, credit: 18000, note: 'Bank Transfer', created_at: daysAgoISO(22) },
  { id: 'cl_3', customer_id: 'cust_1', date: daysAgoDate(8), ref: 'INV-2026-119', description: 'Pulses & Tea Cartons', debit: 8000, credit: 0, note: 'Credit bill', created_at: daysAgoISO(8) },

  { id: 'cl_4', customer_id: 'cust_2', date: daysAgoDate(19), ref: 'INV-2026-098', description: 'Flour & Sugar Bags', debit: 24200, credit: 0, note: 'Route delivery', created_at: daysAgoISO(19) },
  { id: 'cl_5', customer_id: 'cust_2', date: daysAgoDate(5), ref: 'PAY-118', description: 'Cash Received', debit: 0, credit: 10000, note: 'Received by DSR', created_at: daysAgoISO(5) },

  { id: 'cl_6', customer_id: 'cust_3', date: daysAgoDate(74), ref: 'INV-2026-034', description: 'Sanitary Pipes & Emulsion Paint', debit: 35700, credit: 0, note: 'Contractor credit', created_at: daysAgoISO(74) },
  { id: 'cl_7', customer_id: 'cust_3', date: daysAgoDate(36), ref: 'INV-2026-079', description: 'Impact Drill & Fittings', debit: 15000, credit: 0, note: 'Site delivery', created_at: daysAgoISO(36) },
  { id: 'cl_8', customer_id: 'cust_3', date: daysAgoDate(12), ref: 'PAY-111', description: 'Partial Cheque Payment', debit: 0, credit: 5000, note: 'Cleared', created_at: daysAgoISO(12) },

  { id: 'cl_9', customer_id: 'cust_4', date: daysAgoDate(14), ref: 'INV-2026-109', description: 'FMCG Mixed Cartons', debit: 19600, credit: 0, note: '15d credit', created_at: daysAgoISO(14) },
];

export const SAMPLE_SUPPLIERS = [
  { id: 'sup_1', name: 'Unilever FMCG Pakistan Distribution', name_ur: 'یونی لیور پاکستان ایجنسی', contact_person: 'Kamran Shah', phone: '0300-9988776', address: 'Depot Industrial Area', balance: 24500, opening_balance: 24500, payable: 24500 },
  { id: 'sup_2', name: 'Nestlé Pakistan Authorized Depot', name_ur: 'نیسلے پاکستان اتھرائزڈ ایجنسی', contact_person: 'Waqas Ahmed', phone: '0301-3322110', address: 'Warehouse #4, GT Road', balance: 18600, opening_balance: 18600, payable: 18600 },
  { id: 'sup_3', name: 'Punjab Grains & Flour Mills Ltd', name_ur: 'پنجاب غلہ و آٹا ملز', contact_person: 'Chaudhry Akram', phone: '0302-5544332', address: 'Grain Market Silo', balance: 12000, opening_balance: 12000, payable: 12000 },
  { id: 'sup_4', name: 'Diamond Paint & Hardware Corp', name_ur: 'ڈائمنڈ پینٹس و ہارڈویئر کارپوریشن', contact_person: 'Engr. Bilal', phone: '0303-7788990', address: 'Hardware Complex', balance: 32000, opening_balance: 32000, payable: 32000 },
];

export const SAMPLE_EXPENSES = [
  { id: 'exp_1', title: 'Shop Monthly Rent', category: 'Rent', amount: 25000, payment_mode: 'bank', note: 'Main Plaza', date: daysAgoDate(0), created_at: daysAgoISO(0) },
  { id: 'exp_2', title: 'Electricity Commercial Bill', category: 'Utility', amount: 14200, payment_mode: 'cash', note: 'WAPDA Meter #4', date: daysAgoDate(1), created_at: daysAgoISO(1) },
  { id: 'exp_3', title: 'Staff Meals & Tea Expense', category: 'Other', amount: 1200, payment_mode: 'cash', note: 'Daily tea & lunch', date: daysAgoDate(0), created_at: daysAgoISO(0) },
  { id: 'exp_4', title: 'Delivery Van Fuel', category: 'Transport', amount: 4800, payment_mode: 'cash', note: 'Route PJP Diesel', date: daysAgoDate(2), created_at: daysAgoISO(2) },
];

export const SAMPLE_PURCHASE_ORDERS = [
  {
    id: 'po_1', po_no: 'PO-2026-001', supplier_id: 'sup_1', supplier_name: 'Unilever FMCG Pakistan Distribution',
    status: 'sent', expected_date: daysAgoDate(-2), created_at: daysAgoISO(1), subtotal: 62220, total: 62220,
    items: [
      { id: 'poi_1', product_id: 'prd_gro_4', product_name: 'Cooking Oil 1L Pouch', qty: 48, ordered_qty: 48, received_qty: 0, rate: 520 },
      { id: 'poi_2', product_id: 'prd_gro_6', product_name: 'Danedar Tea 950g Pack', qty: 27, ordered_qty: 27, received_qty: 0, rate: 1380 },
    ],
  },
];

export const SAMPLE_BOOKERS = [
  { id: 'bkr_1', name: 'Muhammad Ali (DSR)', username: 'booker1', phone: '0300-1122334', commission_rate: 2.5, assigned_route: 'Main City Route', monthly_target: 800000 },
  { id: 'bkr_2', name: 'Tariq Mehmood (DSR)', username: 'booker2', phone: '0302-9988771', commission_rate: 3.0, assigned_route: 'Circular Road Route', monthly_target: 650000 },
];

export const SAMPLE_ROUTES = [
  { id: 'rt_1', name: 'Main City Route', name_ur: 'مین سٹی روٹ', shops_count: 18 },
  { id: 'rt_2', name: 'Circular Road Route', name_ur: 'سرکلر روڈ روٹ', shops_count: 14 },
  { id: 'rt_3', name: 'Model Town Route', name_ur: 'ماڈل ٹاؤن روٹ', shops_count: 12 },
];

export const SAMPLE_DISTRIBUTION_ORDERS = [
  {
    id: 'ord_101', order_no: 'ORD-2601', customer_id: 'cust_1', customer_name: 'Haji Rasheed General Store',
    shop_name: 'Haji Rasheed General Store', route_area: 'Main City Route', booker_id: 'bkr_1', booker_name: 'Muhammad Ali (DSR)',
    status: 'booked', payment_mode: 'credit', item_count: 2, total: 20480, created_at: daysAgoISO(0),
    items: [
      { product_id: 'prd_gro_4', product_name: 'Cooking Oil 1L Pouch', company_brand: 'Cooking Oil', pack_size: 12, qty_cartons: 2, qty_pieces: 24, qty: 24, unit_tp: 555, rate: 555, line_total: 13320, amount: 13320 },
      { product_id: 'prd_gro_5', product_name: 'Rice Basmati Super Kernel 5kg', company_brand: 'Basmati Rice', pack_size: 10, qty_cartons: 0, qty_pieces: 4, qty: 4, unit_tp: 1790, rate: 1790, line_total: 7160, amount: 7160 },
    ],
  },
];

export const SAMPLE_CATEGORIES = [
  { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
  { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚', pack: 'grocery', sort_order: 2 },
  { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
  { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },
  { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾', pack: 'chakki', sort_order: 1 },
  { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚', pack: 'chakki', sort_order: 2 },
  { name: 'By-Products', name_ur: 'چوکر، سوجی و میدہ', icon: '🌾', pack: 'chakki', sort_order: 3 },
  { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️', pack: 'chakki', sort_order: 4 },
  { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄', pack: 'cosmetics', sort_order: 1 },
  { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴', pack: 'cosmetics', sort_order: 2 },
  { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸', pack: 'cosmetics', sort_order: 3 },
  { name: 'Haircare', name_ur: 'ہیئر کیئر و شیمپو', icon: '💇‍♀️', pack: 'cosmetics', sort_order: 4 },
  { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔', pack: 'garments', sort_order: 1 },
  { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖', pack: 'garments', sort_order: 2 },
  { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞', pack: 'garments', sort_order: 3 },
  { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'hardware', sort_order: 1 },
  { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'hardware', sort_order: 2 },
  { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'hardware', sort_order: 3 },
  { name: 'Wholesale Cartons', name_ur: 'ہول سیل کارٹن', icon: '📦', pack: 'distribution', sort_order: 1 },
  { name: 'Electronics & Mobiles', name_ur: 'الیکٹرانکس و موبائل', icon: '📱', pack: 'electronics', sort_order: 1 },
  { name: 'Solar & Inverters', name_ur: 'سولر و انورٹرز', icon: '☀️', pack: 'electronics', sort_order: 2 },
  { name: 'Accessories', name_ur: 'موبائل لوازمات', icon: '🎧', pack: 'electronics', sort_order: 3 },
  { name: 'Salon Services', name_ur: 'سیلون سروسز', icon: '💇', pack: 'services', sort_order: 1 },
  { name: 'Workshop Services', name_ur: 'ورکشاپ سروسز', icon: '🛠️', pack: 'services', sort_order: 2 },
  { name: 'Clinic Services', name_ur: 'کلینک سروسز', icon: '🩺', pack: 'services', sort_order: 3 },
];
