// Sample demo data for Shopigo Cloud PWA when running in client-mode or Cloudflare Pages
export const SAMPLE_PRODUCTS = [
  // Grocery & Supermarket
  {
    id: 'prd_gro_1', name: 'Pulses & Daal Collection', name_ur: 'دالیں و اناج کلیکشن', sku: 'GRO-DAL-00', barcode: '890000000050',
    category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 240, sale_rate: 290, mrp: 300, stock_qty: 350, min_stock: 40,
    is_active: true, created_at: new Date().toISOString(),
    variants: [
      { variant_name: 'Daal Chana (دال چنا)', price: 260, stock_qty: 80 },
      { variant_name: 'Daal Moong Dhali (دال مونگ دھلی)', price: 320, stock_qty: 60 },
      { variant_name: 'Daal Masoor (دال مسور)', price: 290, stock_qty: 50 },
      { variant_name: 'Daal Maash Dhali (دال ماش دھلی)', price: 420, stock_qty: 40 },
    ],
  },
  { id: 'prd_gro_2', name: 'Daal Chana Special 1kg', name_ur: 'دال چنا اسپیشل 1 کلو', sku: 'GRO-DAL-01', barcode: '890000000051', category: 'Pulses & Oil', pack: 'grocery', unit: 'kg', purchase_rate: 220, sale_rate: 260, mrp: 275, stock_qty: 150, min_stock: 25, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gro_3', name: 'Sugar 1kg (چینی)', name_ur: 'چینی 1 کلو', sku: 'GRO-001', barcode: '890000000001', category: 'Rice & Flour', pack: 'grocery', unit: 'kg', purchase_rate: 128, sale_rate: 145, mrp: 150, stock_qty: 120, min_stock: 20, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gro_4', name: 'Cooking Oil 1L Pouch', name_ur: 'کوکنگ آئل 1 لیٹر', sku: 'GRO-002', barcode: '890000000002', category: 'Pulses & Oil', pack: 'grocery', unit: 'ltr', purchase_rate: 520, sale_rate: 585, mrp: 600, stock_qty: 60, min_stock: 12, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gro_5', name: 'Rice Basmati Super Kernel 5kg', name_ur: 'باسمتی چاول 5 کلو', sku: 'GRO-003', barcode: '890000000003', category: 'Rice & Flour', pack: 'grocery', unit: 'kg', purchase_rate: 1650, sale_rate: 1890, mrp: 1950, stock_qty: 25, min_stock: 10, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gro_6', name: 'Danedar Tea 950g Pack', name_ur: 'چائے دانہ دار 950 گرام', sku: 'GRO-004', barcode: '890000000004', category: 'Beverages & Snacks', pack: 'grocery', unit: 'pack', purchase_rate: 1380, sale_rate: 1520, mrp: 1560, stock_qty: 14, min_stock: 15, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gro_7', name: 'Wheat Flour 20kg Bag', name_ur: 'آٹا 20 کلو تھیلا', sku: 'GRO-005', barcode: '890000000005', category: 'Rice & Flour', pack: 'grocery', unit: '20kg bag', purchase_rate: 2450, sale_rate: 2680, mrp: 2750, stock_qty: 18, min_stock: 8, is_active: true, created_at: new Date().toISOString() },

  // Atta Chakki & Flour Mill
  { id: 'prd_chk_1', name: 'Raw Wheat 50kg (گندم بوری)', name_ur: 'گندم خام (منڈی بوری)', sku: 'CHK-001', barcode: '890000000021', category: 'Raw Wheat', pack: 'chakki', unit: '50kg bag', purchase_rate: 4200, sale_rate: 4500, mrp: 4600, stock_qty: 40, min_stock: 10, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_chk_2', name: 'Whole Wheat Flour 20kg (چکی آٹا)', name_ur: 'خالص چکی آٹا (20 کلو تھیلا)', sku: 'CHK-002', barcode: '890000000022', category: 'Flour Bags', pack: 'chakki', unit: '20kg bag', purchase_rate: 2400, sale_rate: 2600, mrp: 2650, stock_qty: 35, min_stock: 8, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_chk_3', name: 'Whole Wheat Flour 10kg', name_ur: 'خالص چکی آٹا (10 کلو تھیلا)', sku: 'CHK-003', barcode: '890000000023', category: 'Flour Bags', pack: 'chakki', unit: '10kg bag', purchase_rate: 1250, sale_rate: 1350, mrp: 1380, stock_qty: 25, min_stock: 5, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_chk_4', name: 'Wheat Grinding Service (پسائی اجرت)', name_ur: 'گندم چکی پسائی اجرت', sku: 'CHK-008', barcode: '890000000028', category: 'Milling Services', pack: 'chakki', unit: 'kg', purchase_rate: 0, sale_rate: 8, mrp: 8, stock_qty: 9999, min_stock: 0, is_active: true, created_at: new Date().toISOString() },

  // Cosmetics & Beauty Store
  { id: 'prd_cos_1', name: 'Gentle Face Wash 100ml', name_ur: 'فیس واش 100 ملی لیٹر', sku: 'COS-001', barcode: '890000000006', category: 'Skincare', pack: 'cosmetics', unit: 'pcs', purchase_rate: 380, sale_rate: 495, mrp: 520, stock_qty: 40, min_stock: 10, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_cos_2', name: 'Anti-Dandruff Shampoo 400ml', name_ur: 'شیمپو 400 ملی لیٹر', sku: 'COS-002', barcode: '890000000007', category: 'Haircare', pack: 'cosmetics', unit: 'pcs', purchase_rate: 640, sale_rate: 780, mrp: 820, stock_qty: 30, min_stock: 12, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_cos_3', name: 'Matte Liquid Longstay Lipstick', name_ur: 'میٹ لپ اسٹک', sku: 'COS-004', barcode: '890000000009', category: 'Makeup', pack: 'cosmetics', unit: 'pcs', purchase_rate: 450, sale_rate: 650, mrp: 699, stock_qty: 25, min_stock: 5, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_cos_4', name: 'Oud Royal Perfume Spray 50ml', name_ur: 'عود رائل پرفیوم 50 ملی', sku: 'COS-006', barcode: '890000000032', category: 'Fragrances', pack: 'cosmetics', unit: 'bottle', purchase_rate: 2200, sale_rate: 2800, mrp: 3000, stock_qty: 18, min_stock: 4, is_active: true, created_at: new Date().toISOString() },

  // Garments & Footwear
  { id: 'prd_gar_1', name: 'Premium Cotton Shalwar Kameez', name_ur: 'مردانہ کاٹن شلوار قمیض', sku: 'GAR-001', barcode: '890000000041', category: 'Suits & Shirts', pack: 'garments', unit: 'suit', purchase_rate: 2200, sale_rate: 3200, mrp: 3500, stock_qty: 30, min_stock: 5, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gar_2', name: 'Denim Stretch Jeans 32-38', name_ur: 'مردانہ ڈینم جینز پینٹ', sku: 'GAR-002', barcode: '890000000042', category: 'Pants & Trousers', pack: 'garments', unit: 'pcs', purchase_rate: 1400, sale_rate: 2100, mrp: 2300, stock_qty: 25, min_stock: 6, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_gar_3', name: 'Casual Leather Loafers / Shoes', name_ur: 'چمڑے کے کیژول جوتے', sku: 'GAR-003', barcode: '890000000043', category: 'Footwear', pack: 'garments', unit: 'pair', purchase_rate: 2800, sale_rate: 3900, mrp: 4200, stock_qty: 20, min_stock: 4, is_active: true, created_at: new Date().toISOString() },

  // Hardware & Sanitary
  { id: 'prd_hrd_1', name: 'Impact Drill Machine 13mm', name_ur: 'ڈرل مشین 13 ملی میٹر', sku: 'HRD-001', barcode: '890000000061', category: 'Tools & Machinery', pack: 'retail', unit: 'pcs', purchase_rate: 4500, sale_rate: 5800, mrp: 6200, stock_qty: 12, min_stock: 3, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_hrd_2', name: 'PPRC Cold/Hot Water Pipe 25mm 13ft', name_ur: 'پی پی آر سی پائپ 25 ملی', sku: 'HRD-002', barcode: '890000000062', category: 'Sanitary & Pipes', pack: 'retail', unit: 'length', purchase_rate: 420, sale_rate: 560, mrp: 600, stock_qty: 100, min_stock: 20, is_active: true, created_at: new Date().toISOString() },
  { id: 'prd_hrd_3', name: 'Premium Weather Emulsion 16L', name_ur: 'وال پینٹ بالٹی 16 لیٹر', sku: 'HRD-003', barcode: '890000000063', category: 'Paints & Chemicals', pack: 'retail', unit: 'bucket', purchase_rate: 6800, sale_rate: 8500, mrp: 9000, stock_qty: 15, min_stock: 4, is_active: true, created_at: new Date().toISOString() },
];

export const SAMPLE_CUSTOMERS = [
  { id: 'cust_walkin', name: 'Walk-in Customer (Cash)', name_ur: 'نقد گاہک (کاؤنٹر سیل)', phone: '0300-0000000', address: 'Counter Sale', balance: 0, shop_name: 'Cash Sale' },
  { id: 'cust_1', name: 'Haji Rasheed General Store', name_ur: 'حاجی رشید جنرل اسٹور', shop_name: 'Haji Rasheed General Store', shopkeeper_name: 'Haji Rasheed', phone: '0300-1234567', address: 'Main Bazar, Shop #12', route_area: 'Main City Route', balance: 28500, current_balance: 28500 },
  { id: 'cust_2', name: 'Al-Madina Traders & Bakery', name_ur: 'المدینہ ٹریڈرز و بیکری', shop_name: 'Al-Madina Traders', shopkeeper_name: 'Muhammad Aslam', phone: '0301-7654321', address: 'Circular Road, Chowk', route_area: 'Circular Road Route', balance: 14200, current_balance: 14200 },
  { id: 'cust_3', name: 'Malik Zafar Contractor', name_ur: 'ملک ظفر ٹھیکیدار', shop_name: 'Zafar Hardware & Building', shopkeeper_name: 'Malik Zafar', phone: '0303-9876543', address: 'Model Town Block B', route_area: 'Model Town Route', balance: 45700, current_balance: 45700 },
  { id: 'cust_4', name: 'Bismillah Super Mart', name_ur: 'بسم اللہ سپر مارٹ', shop_name: 'Bismillah Super Mart', shopkeeper_name: 'Sheikh Noman', phone: '0321-4455667', address: 'Jinnah Road Bazar', route_area: 'Main City Route', balance: 19600, current_balance: 19600 },
];

export const SAMPLE_SUPPLIERS = [
  { id: 'sup_1', name: 'Unilever FMCG Pakistan Distribution', name_ur: 'یونی لیور پاکستان ایجنسی', contact_person: 'Kamran Shah', phone: '0300-9988776', address: 'Depot Industrial Area', balance: 24500, payable: 24500 },
  { id: 'sup_2', name: 'Nestlé Pakistan Authorized Depot', name_ur: 'نیسلے پاکستان اتھرائزڈ ایجنسی', contact_person: 'Waqas Ahmed', phone: '0301-3322110', address: 'Warehouse #4, GT Road', balance: 18600, payable: 18600 },
  { id: 'sup_3', name: 'Punjab Grains & Flour Mills Ltd', name_ur: 'پنجاب غلہ و آٹا ملز', contact_person: 'Chaudhry Akram', phone: '0302-5544332', address: 'Grain Market Silo', balance: 12000, payable: 12000 },
  { id: 'sup_4', name: 'Diamond Paint & Hardware Corp', name_ur: 'ڈائمنڈ پینٹس و ہارڈویئر کارپوریشن', contact_person: 'Engr. Bilal', phone: '0303-7788990', address: 'Hardware Complex', balance: 32000, payable: 32000 },
];

export const SAMPLE_EXPENSES = [
  { id: 'exp_1', title: 'Shop Monthly Rent', category: 'Rent', amount: 25000, created_at: new Date().toISOString() },
  { id: 'exp_2', title: 'Electricity Commercial Bill', category: 'Utilities', amount: 14200, created_at: new Date().toISOString() },
  { id: 'exp_3', title: 'Staff Meals & Tea Expense', category: 'Refreshment', amount: 3500, created_at: new Date().toISOString() },
  { id: 'exp_4', title: 'Backup Generator Diesel', category: 'Maintenance', amount: 4800, created_at: new Date().toISOString() },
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

export const SAMPLE_CATEGORIES = [
  { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
  { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚', pack: 'grocery', sort_order: 2 },
  { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
  { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },
  { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾', pack: 'chakki', sort_order: 1 },
  { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚', pack: 'chakki', sort_order: 2 },
  { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️', pack: 'chakki', sort_order: 3 },
  { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄', pack: 'cosmetics', sort_order: 1 },
  { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴', pack: 'cosmetics', sort_order: 2 },
  { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸', pack: 'cosmetics', sort_order: 3 },
  { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔', pack: 'garments', sort_order: 1 },
  { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖', pack: 'garments', sort_order: 2 },
  { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞', pack: 'garments', sort_order: 3 },
  { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'retail', sort_order: 1 },
  { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'retail', sort_order: 2 },
  { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'retail', sort_order: 3 },
];
