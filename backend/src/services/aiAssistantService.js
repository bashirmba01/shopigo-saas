import { query } from '../db.js';
import { resolveStoreName } from '../storeName.js';

// Format currency
function formatMoney(amount, currency = 'Rs.') {
  const n = Number(amount) || 0;
  return `${currency} ${n.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

// 1. Gather live real-time business context for a tenant
export async function gatherTenantContext(tenantId) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayStart = `${todayStr}T00:00:00.000Z`;

  const [
    tenantRes,
    settingsRes,
    todaySalesRes,
    recentTopProductsRes,
    todayExpensesRes,
    lowStockRes,
    topDebtorsRes,
    topCreditorsRes,
    activeKotRes,
    totalProductsCountRes,
    distOrdersRes,
    distTripsRes,
    totalCustRes,
    totalSuppRes
  ] = await Promise.all([
    // Tenant details
    query('SELECT id, business_name, pack, contact FROM tenants WHERE id = $1', [tenantId]),
    // Settings map
    query('SELECT key, value FROM settings WHERE tenant_id = $1', [tenantId]),
    // Today's Sales summary
    query(`
      SELECT 
        COUNT(*)::int AS sales_count,
        COALESCE(SUM(total), 0)::numeric AS total_revenue,
        COALESCE(SUM(paid_amount), 0)::numeric AS cash_collected,
        COALESCE(SUM(due_amount), 0)::numeric AS credit_sales,
        COALESCE(SUM(discount), 0)::numeric AS total_discount
      FROM sales 
      WHERE tenant_id = $1 AND created_at >= $2
    `, [tenantId, todayStart]),
    // Top sold products today / this week
    query(`
      SELECT p.name, SUM(si.qty)::numeric AS qty_sold, SUM(si.total)::numeric AS revenue
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.tenant_id = $1 AND s.created_at >= (now() - interval '7 days')
      GROUP BY p.name
      ORDER BY qty_sold DESC
      LIMIT 5
    `, [tenantId]),
    // Today's expenses
    query(`
      SELECT COALESCE(SUM(amount), 0)::numeric AS total_expense, COUNT(*)::int AS expense_count
      FROM expenses 
      WHERE tenant_id = $1 AND (date = $2 OR created_at >= $3)
    `, [tenantId, todayStr, todayStart]),
    // Low stock items
    query(`
      SELECT id, name, stock_qty, min_stock, unit, sale_rate 
      FROM products 
      WHERE tenant_id = $1 AND is_active = true AND stock_qty <= COALESCE(min_stock, 5)
      ORDER BY stock_qty ASC 
      LIMIT 8
    `, [tenantId]),
    // Top Customer Debts (Receivables)
    query(`
      SELECT id, name, phone, balance 
      FROM customers 
      WHERE tenant_id = $1 AND is_active = true AND balance > 0 
      ORDER BY balance DESC 
      LIMIT 5
    `, [tenantId]),
    // Top Supplier Payables
    query(`
      SELECT id, name, phone, balance 
      FROM suppliers 
      WHERE tenant_id = $1 AND is_active = true AND balance > 0 
      ORDER BY balance DESC 
      LIMIT 5
    `, [tenantId]),
    // Active Food / Room Service KOT orders
    query(`
      SELECT COUNT(*)::int AS active_orders 
      FROM kot_orders 
      WHERE tenant_id = $1 AND status IN ('new', 'preparing', 'ready', 'on_the_way')
    `, [tenantId]),
    // Total products in catalog
    query('SELECT COUNT(*)::int AS total_items FROM products WHERE tenant_id = $1 AND is_active = true', [tenantId]),
    // FMCG Distribution orders today
    query(`
      SELECT 
        COUNT(*)::int AS total_orders,
        COUNT(CASE WHEN status = 'delivered' THEN 1 END)::int AS delivered_orders,
        COUNT(CASE WHEN shop_photo_url IS NOT NULL THEN 1 END)::int AS photo_verified_visits,
        COUNT(CASE WHEN visit_type = 'shop_closed' THEN 1 END)::int AS closed_shops_visited
      FROM distribution_orders 
      WHERE tenant_id = $1 AND (delivery_date = $2 OR created_at >= $3)
    `, [tenantId, todayStr, todayStart]).catch(() => ({ rows: [{ total_orders: 0, delivered_orders: 0, photo_verified_visits: 0, closed_shops_visited: 0 }] })),
    // FMCG Van Trips today
    query(`
      SELECT 
        COUNT(*)::int AS trips_count,
        COALESCE(SUM(total_km), 0)::numeric AS total_km,
        COALESCE(SUM(total_cash_collected), 0)::numeric AS total_cash
      FROM distribution_van_trips 
      WHERE tenant_id = $1 AND (trip_date = $2 OR created_at >= $3)
    `, [tenantId, todayStr, todayStart]).catch(() => ({ rows: [{ trips_count: 0, total_km: 0, total_cash: 0 }] })),
    // Total customers
    query('SELECT COUNT(*)::int AS total_customers FROM customers WHERE tenant_id = $1 AND is_active = true', [tenantId]).catch(() => ({ rows: [{ total_customers: 0 }] })),
    // Total suppliers
    query('SELECT COUNT(*)::int AS total_suppliers FROM suppliers WHERE tenant_id = $1 AND is_active = true', [tenantId]).catch(() => ({ rows: [{ total_suppliers: 0 }] }))
  ]);

  const settingsMap = {};
  for (const row of settingsRes.rows) {
    settingsMap[row.key] = row.value;
  }

  const tenant = tenantRes.rows[0] || {};
  const todaySales = todaySalesRes.rows[0] || { sales_count: 0, total_revenue: 0, cash_collected: 0, credit_sales: 0, total_discount: 0 };
  const todayExpense = todayExpensesRes.rows[0] || { total_expense: 0, expense_count: 0 };
  const netEstimatedProfit = Number(todaySales.total_revenue) - Number(todayExpense.total_expense);
  const distOrders = distOrdersRes.rows[0] || { total_orders: 0, delivered_orders: 0, photo_verified_visits: 0, closed_shops_visited: 0 };
  const distTrips = distTripsRes.rows[0] || { trips_count: 0, total_km: 0, total_cash: 0 };

  return {
    tenant_id: tenantId,
    business_name: resolveStoreName(settingsMap.store_name, tenant.business_name) || 'My Business',
    business_pack: settingsMap.business_pack || tenant.pack || 'retail',
    currency: settingsMap.currency || 'PKR',
    today: todayStr,
    sales: {
      count: Number(todaySales.sales_count),
      revenue: Number(todaySales.total_revenue),
      cash_collected: Number(todaySales.cash_collected),
      credit_given: Number(todaySales.credit_sales),
      discounts: Number(todaySales.total_discount),
    },
    expenses: {
      count: Number(todayExpense.expense_count),
      total: Number(todayExpense.total_expense),
    },
    net_profit_estimate: netEstimatedProfit,
    distribution: {
      orders: Number(distOrders.total_orders || 0),
      delivered: Number(distOrders.delivered_orders || 0),
      verified_visits: Number(distOrders.photo_verified_visits || 0),
      closed_shops: Number(distOrders.closed_shops_visited || 0),
      trips: Number(distTrips.trips_count || 0),
      total_km: Number(distTrips.total_km || 0),
      cash_collected: Number(distTrips.total_cash || 0),
    },
    top_products_7d: recentTopProductsRes.rows.map(r => ({ name: r.name, qty: Number(r.qty_sold), revenue: Number(r.revenue) })),
    low_stock: lowStockRes.rows.map(r => ({ id: r.id, name: r.name, stock: Number(r.stock_qty), min: Number(r.min_stock), unit: r.unit, rate: Number(r.sale_rate) })),
    customer_debtors: topDebtorsRes.rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, due: Number(r.balance) })),
    supplier_payables: topCreditorsRes.rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, payable: Number(r.balance) })),
    active_kot_orders: Number(activeKotRes.rows[0]?.active_orders || 0),
    total_catalog_items: Number(totalProductsCountRes.rows[0]?.total_items || 0),
    total_customers: Number(totalCustRes.rows[0]?.total_customers || 0),
    total_suppliers: Number(totalSuppRes.rows[0]?.total_suppliers || 0),
    gemini_api_key: settingsMap.gemini_api_key || process.env.GEMINI_API_KEY || '',
    groq_api_key: settingsMap.groq_api_key || process.env.GROQ_API_KEY || '',
    ai_persona: settingsMap.ai_persona || 'business_copilot'
  };
}

// Comprehensive Language & Script Detection (Pashto, Urdu, Roman Urdu, Arabic, English)
export function detectTextLanguage(text) {
  if (!text) return 'en';
  const lower = text.toLowerCase().trim();

  // 1. Pashto Script Detection
  // Pashto unique characters: ښ (069A), څ (0685), ځ (0681), ډ (0689), ړ (0695), ڼ (06BC), ږ (0696), ټ (067C), ۍ (06CD), ې (06D0), ۍ (06D2)
  const pashtoScriptRegex = /[\u069A\u0685\u0681\u0689\u0695\u06BC\u0696\u067C\u06CD\u06D0]/;
  const pashtoWordsArabicScript = [
    'څنګه', 'ښه', 'خرڅلاو', 'ګودام', 'پور', 'پيسې', 'روپۍ', 'نننی', 'نننۍ', 'راکړه',
    'ورکړه', 'ګټه', 'تاوان', 'خرڅ', 'څومره', 'ورزیات', 'کړه', 'کړی', 'ګاډی', 'ډرائیور',
    'پیرودونکی', 'بیه', 'نرخ', 'اوړه', 'غنم', 'درملتون', 'روغتون', 'بوجۍ', 'مننه', 'روغ'
  ];
  if (pashtoScriptRegex.test(text) || pashtoWordsArabicScript.some(w => text.includes(w))) {
    return 'pashto';
  }

  // 2. Roman Pashto Detection
  const romanPashtoWords = [
    'sangay', 'sanga', 'sanga ye', 'der kha', 'khaista', 'nananai', 'kharsoong', 'kharso',
    'por', 'pise', 'pese', 'roopay', 'dawa', 'shoro', 'dokan', 'kawa', 'kawal', 'ghwaram',
    'yast', 'zama', 'sta', 'mastoora', 'gudam', 'kharcha', 'daal kawa', 'bia', 'nirkh',
    'katoti', 'wazyata', 'ghaari', 'shoroo', 'wror', 'manana'
  ];
  const words = lower.split(/[\s,.\-!?:;]+/);
  if (words.some(w => romanPashtoWords.includes(w)) || /sangay|sanga|kharsoong|daal kawa|wazyata/i.test(lower)) {
    return 'roman_pashto';
  }

  // 3. Arabic Script Detection (Arabic specific keywords)
  const arabicWords = ['مبيعات', 'مخزون', 'ارباح', 'مصاريف', 'زبائن', 'فاتورة', 'اليوم', 'كم', 'تقرير'];
  if (arabicWords.some(w => text.includes(w))) {
    return 'arabic';
  }

  // 4. Standard Urdu Script Detection
  if (/[\u0600-\u06FF]/.test(text)) {
    return 'ur_script';
  }

  // 5. Roman Urdu / Hinglish Detection
  const romanUrduWords = [
    'kardo', 'kar do', 'kr do', 'kro', 'karo', 'karna', 'kese', 'kesy', 'kaise', 'batao', 'bata', 'kitna', 'kitni',
    'kitnay', 'hai', 'hain', 'he', 'hin', 'mein', 'main', 'mai', 'me', 'ko', 'ka', 'ki', 'ke', 'aur', 'kuch', 'hoga', 'hogi',
    'chahiye', 'khatam', 'dalo', 'daal', 'bhai', 'shamil', 'rupay', 'rupe', 'qeemat', 'keemat',
    'maal', 'tadad', 'tedad', 'aaj', 'kal', 'konsa', 'konsi', 'kahan', 'kab', 'kyun', 'wala', 'wali',
    'wale', 'bhejo', 'dikhao', 'khol', 'kholo', 'udhar', 'kharcha', 'kharch', 'munafa',
    'kya', 'kia', 'kaya', 'kiya', 'lay', 'le', 'lein', 'lo', 'liye', 'leye', 'chez', 'cheez', 'chiz',
    'software', 'modules', 'features', 'taaruf'
  ];
  const hits = words.filter(w => romanUrduWords.includes(w)).length;
  if (
    hits >= 1 ||
    /kardo|krdo|kese|kesy|kaise|batao|kitna|kitnay|hoga|khatam|daal|bhai|hata|nikal|kya|kia|kaya|mai|mein|leye|liye/i.test(
      lower
    )
  ) {
    return 'roman_urdu';
  }

  return 'en';
}

// 2. Local Fallback Business Engine (Multi-Vertical & Multi-Language)
export function runLocalBusinessEngine(queryText, ctx) {
  const q = (queryText || '').toLowerCase().trim();
  const c = ctx.currency;
  const lang = detectTextLanguage(queryText);

  // -------------------------------------------------------------
  // Intent: Software Overview & Modules / سافٹ ویئر کے فیچرز اور تعارف
  // -------------------------------------------------------------
  const isOverview =
    q.includes('kya kya') ||
    q.includes('kia kia') ||
    q.includes('kya kaya') ||
    q.includes('kia kiya') ||
    q.includes('kya he') ||
    q.includes('kia he') ||
    q.includes('kya hai') ||
    q.includes('kia hai') ||
    q.includes('features') ||
    q.includes('feature') ||
    q.includes('modules') ||
    q.includes('overview') ||
    q.includes('taaruf') ||
    q.includes('خصوصیات') ||
    q.includes('تعارف') ||
    q.includes('کیا کیا') ||
    q.includes('کیا ہے');

  const mentionsSoftware =
    q.includes('software') ||
    q.includes('softwer') ||
    q.includes('system') ||
    q.includes('erp') ||
    q.includes('app') ||
    q.includes('shopigo') ||
    q.includes('سافٹ ویئر') ||
    q.includes('سسٹم');

  if (
    (mentionsSoftware && isOverview) ||
    q.includes('kya kya') ||
    q.includes('kia kia') ||
    q.includes('kya kaya') ||
    q.includes('features') ||
    q === 'software' ||
    q === 'help' ||
    q === 'مدد'
  ) {
    const textPs = `🏛️ **د Shoppigo کلاؤډ ERP بشپړ ماډیولونه او اسانتیاوې:**\n\n1. 🛒 **سوپر مارکیټ او چټک POS**: بارکوډ سکن، فوري بل، تخفیف، ہولډ کارټ۔\n2. 🚚 **FMCG ډسپیچ او وین سیلز**: آرډر بوکر دکان لائیو فوټو او GPS نښه، د موټرو اوډومیټر میٹر ریڈنگ لاګ، ډلیوري چالان۔\n3. 💊 **فارمیگو میڈیکل سټور**: FEFO ایکسپائري (30/60/90 ورځې)، د سالټ او فارمولې لټون، د نشه يي درملو راجستر۔\n4. 🍽️ **ریستورانت او کچن KDS**: لائیو کچن ټچ سکرین، د میزونو نقشه، د رایډر لائیو GPS ټریکینګ۔\n5. 🏫 **ښوونځی او جامعه اسلامیه**: د نویو زده کونکو داخله، 3-کاپی چالان، ورځنۍ حاضري، رزلټ کارډ، او د حفظ قرآن سبق ډائري۔\n6. 🌾 **اوړه او غنم چاکۍ**: د غنمو وصولي، پیسائی کټوتي، د بوجیو پیکینګ۔\n7. 💼 **مالي حسابونه او کھاتې**: د گاہکانو ادھار پورونه (1-کلک واټس ایپ)، د مصارفو واؤچر، او د ورځ پای (Day Close) بیلانس۔`;

    const textUr = `🏛️ **Shoppigo آل اِن ون بزنس کلاؤڈ ERP کے تمام ماڈیولز:**\n\n1. 🛒 **سوپر مارکیٹ و ریٹیل POS**: بارکوڈ اسکیننگ، 1-سیکنڈ بلنگ، ہولڈ کارٹ، اور تھرمل رسید۔\n2. 🚚 **FMCG ڈسٹری بیوشن و وین سیلز**: آرڈر بوکر دکان لائیو فوٹو و جی پی ایس، گاڑی میٹر ریڈنگ فوٹو لاگ، ڈیلیوری چالان، کیش وصولی۔\n3. 💊 **فارمیگو میڈیکل اسٹور و فارمیسی**: ادویات کی میعاد (FEFO Expiry)، جینرک سالٹ سرچ، نارکوٹکس رجسٹر۔\n4. 🍽️ **ہوٹل، ریسٹورنٹ و کچن KDS**: شیف ٹچ اسکرین KDS، ٹیبل فلور پلان، رائیڈر لائیو جی پی ایس ٹریکنگ۔\n5. 🏫 **اسکول و مدرسہ کیمپس ERP**: نیا داخلہ فارم، 3 کاپی بینک چالان، روزانہ حاضری، DMC رزلٹ کارڈز، سبق ڈائری۔\n6. 🌾 **آٹا چکی و فلور ملز**: گندم وصولی، پسائی کٹوتی فیصد، اور 5kg/10kg/20kg بوریوں کی پیکنگ۔\n7. 💼 **فنانشل اکاؤنٹس و کسٹمر کھاتہ**: ادھار نادہندگان کو 1-کلک واٹس ایپ، روزانہ اخراجات، ڈے کلوز Z-Report۔`;

    const textRu = `🏛️ **Shoppigo All-in-One Business ERP - Complete Modules:**\n\n1. 🛒 **Supermarket & Retail POS:** Barcode scanning, fast billing, hold cart, thermal receipts.\n2. 🚚 **FMCG Distribution & Van Sales:** Order booker shop front photos with real-time GPS watermark, van departure/return odometer meter reading photos, delivery challans, and cash handover.\n3. 💊 **Pharmigo Medical & Pharmacy:** FEFO expiry control (30/60/90 days), generic salt formula search, controlled narcotics register.\n4. 🍽️ **Restaurant, Cafe & Kitchen KDS:** Chef touchscreen KDS, dining tables layout, live rider Google Maps tracking.\n5. 🏫 **School, Campus & Madrasa ERP:** Student enrollments, 3-copy bank challans, daily attendance, luxury DMC cards, and Hifz sabaq diary.\n6. 🌾 **Flour Mill & Atta Chakki:** Raw wheat intake, peesai deduction %, bag packing.\n7. 💼 **Financial Accounts & Khata:** Customer ledger with 1-click WhatsApp balance reminders, expense vouchers, Day Close settlement.`;

    const textEn = `🏛️ **Shoppigo All-in-One Enterprise ERP - Modules Overview:**\n\n1. 🛒 **Retail & Supermarket POS:** High-speed barcode checkout, hold cart, thermal slips.\n2. 🚚 **FMCG Distribution & Fleet (DSR):** Tamper-proof GPS camera shop visits, van odometer meter photo logging, delivery challans.\n3. 💊 **Pharmigo Smart Pharmacy:** FEFO batch expiry radar, generic salt substitutions, narcotics ledger.\n4. 🍽️ **Restaurant & Kitchen KDS:** Chef display system, table management, live rider delivery maps.\n5. 🏫 **School & Madrasa ERP:** Admissions, 3-copy bank fee challans, daily attendance, DMC cards, Hifz diary.\n6. 🌾 **Flour Mill & Chakki:** Raw wheat intake, grinding deduction %, packaging.\n7. 💼 **Accounts & Ledgers:** Customer receivables, 1-click WhatsApp reminders, Day Close cash audit.`;

    let text = textUr;
    if (lang === 'pashto' || lang === 'roman_pashto') text = textPs;
    else if (lang === 'roman_urdu') text = textRu;
    else if (lang === 'en') text = textEn;

    return {
      text,
      actions: [
        { label: '⚡ Fast POS Counter', labelUr: 'پی او ایس کاؤنٹر', to: '/pos' },
        { label: '🚚 Van Trips & Dispatch', labelUr: 'گاڑی ٹرپس و میٹر', to: '/distribution' },
        { label: '📦 Products Catalog', labelUr: 'پروڈکٹس کیٹلاگ', to: '/products' },
        { label: '👥 Customers Khata', labelUr: 'کسٹمر کھاتہ', to: '/customers' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Distribution, Van Sales, Meter Reading & Shop Visits
  // -------------------------------------------------------------
  if (
    q.includes('distribution') || q.includes('van') || q.includes('meter') || q.includes('trip') ||
    q.includes('ڈسپیچ') || q.includes('گاڑی') || q.includes('ڈرائیور') || q.includes('میٹر') ||
    q.includes('روٹ') || q.includes('چالان') || q.includes('challan') || q.includes('برکر') ||
    q.includes('booker') || q.includes('ګاډی') || q.includes('ټرپ') || q.includes('وېش') ||
    q.includes('photo') || q.includes('visit') || q.includes('وزٹ') || q.includes('فوٹو')
  ) {
    const d = ctx.distribution || { orders: 0, delivered: 0, verified_visits: 0, closed_shops: 0, trips: 0, total_km: 0, cash_collected: 0 };
    
    const ansPs = `🚚 **د ګاډو ټرپونه، میٹر ریڈنگ او فیلډ ډسپیچ (Van Trips & DSR):**\n• ټول پیل شوي ټرپونه: **${d.trips}**\n• د ګاډو طے شوی واټن: **${d.total_km} KM**\n• لائیو شاپ فوټو تصدیق شوې دکانونه: **${d.verified_visits}**\n• د بندو دکانونو فوټو ثبوتونه: **${d.closed_shops}**\n• له ګاډو څخه نغده وصولي: **${formatMoney(d.cash_collected, c)}**\n• ډسپیچ شوي او رسیدلي آرډرز: **${d.delivered} / ${d.orders} Delivered**\n\n💡 مشوره: د ډسپیچ سکرین څخه نوی ټرپ پیل کړئ، سهارنی او ماښامنی میٹر درج کړئ او چالان پرنټ کړئ.`;
    const ansUr = `🚚 **ایف ایم سی جی ڈسٹری بیوشن، گاڑی میٹر ریڈنگ و فیلڈ آڈٹ (Van Trips & DSR):**\n• آج کے شروع شدہ گاڑی ٹرپس: **${d.trips}**\n• گاڑیوں کا کل طے شدہ فاصلہ: **${d.total_km} KM**\n• لائیو فوٹو تصدیق شدہ دکانیں: **${d.verified_visits}**\n• بند دکانوں کے ثبوت (Closed Proofs): **${d.closed_shops}**\n• گاڑیوں سے نقد وصولی: **${formatMoney(d.cash_collected, c)}**\n• ڈیلیور شدہ آرڈرز: **${d.delivered} / ${d.orders}**\n\n💡 آرڈر برکر دکان کی لائیو تصویر اور جی پی ایس واٹر مارک سے آرڈر بک کرتا ہے، اور سیلزمین صبح روانگی اور شام واپسی پر اوڈومیٹر میٹر کی تصویر اور کیش درج کرتا ہے۔`;
    const ansRu = `🚚 **Distribution & Van Trip Audit Summary:**\n• Started Trips: **${d.trips}**\n• Total Distance: **${d.total_km} KM**\n• Photo Verified Shop Visits: **${d.verified_visits}**\n• Closed Shop Proofs: **${d.closed_shops}**\n• Total Cash Handed Over: **${formatMoney(d.cash_collected, c)}**\n• Orders Delivered: **${d.delivered} / ${d.orders}**\n\n💡 Order bookers capture GPS shop photos, and drivers log start/return van odometer meter reading photos.`;
    const ansEn = `🚚 **FMCG Distribution & Van Sales Audit:**\n• Active Trips Today: **${d.trips}**\n• Kilometers Travelled: **${d.total_km} KM**\n• Photo-Verified Shop Visits: **${d.verified_visits}**\n• Closed Shops Audited: **${d.closed_shops}**\n• Cash Collected: **${formatMoney(d.cash_collected, c)}**\n• Delivered: **${d.delivered} / ${d.orders} orders**\n\n💡 Tamper-proof GPS camera ensures genuine store visits and eliminates fuel theft.`;

    let text = ansUr;
    if (lang === 'pashto' || lang === 'roman_pashto') text = ansPs;
    else if (lang === 'roman_urdu') text = ansRu;
    else if (lang === 'en') text = ansEn;

    return {
      text,
      metrics: [
        { label: 'Van Trips', value: d.trips, tone: 'neutral' },
        { label: 'Km Driven', value: `${d.total_km} km`, tone: 'positive' },
        { label: 'Photo Visits', value: d.verified_visits, tone: 'positive' }
      ],
      actions: [
        { label: '🚚 Van Trips & Meter Log', labelUr: 'گاڑی میٹر ریڈنگ لاگ', to: '/distribution' },
        { label: '📸 Order Booker Portal', labelUr: 'آرڈر برکر لائیو فوٹو پورٹل', to: '/field-booker' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Today's Sales / Revenue / Kharsoong (خرڅلاو / آمدن / سیل)
  // -------------------------------------------------------------
  if (
    q.includes('sale') || q.includes('سیل') || q.includes('آمدن') || q.includes('فروخت') ||
    q.includes('revenue') || q.includes('aaj ki') || q.includes('kamai') || q.includes('کمائی') ||
    q.includes('bikri') || q.includes('بکری') || q.includes('خرڅلاو') || q.includes('kharsoong') ||
    q.includes('kharso') || q.includes('ګټه') || q.includes('munafa') || q.includes('profit')
  ) {
    const s = ctx.sales;
    const ansPs = `د نن ورځې ټول خرڅلاو **${formatMoney(s.revenue, c)}** دی چې په **${s.count} آرډرونو** ویشل شوی دی. نغده وصولي **${formatMoney(s.cash_collected, c)}** او په پور (قرض) خرڅلاو **${formatMoney(s.credit_given, c)}** دی. د مصارفو منفي کولو وروسته خالصه ګټه تقریباً **${formatMoney(ctx.net_profit_estimate, c)}** ده.`;
    const ansUr = `آج کی کل سیل **${formatMoney(s.revenue, c)}** ہے جو کہ **${s.count} آرڈرز** پر مشتمل ہے۔ نقد وصولی **${formatMoney(s.cash_collected, c)}** ہوئی ہے اور ادھار سیل **${formatMoney(s.credit_given, c)}** ہے۔ آج کے اخراجات منہا کرنے کے بعد متوقع منافع **${formatMoney(ctx.net_profit_estimate, c)}** ہے۔`;
    const ansRu = `Aaj ki total sale **${formatMoney(s.revenue, c)}** hui hai jo ke **${s.count} orders** par mushtamil hai. Cash collection **${formatMoney(s.cash_collected, c)}** hui hai aur udhar sale **${formatMoney(s.credit_given, c)}** hai. Net profit andazan **${formatMoney(ctx.net_profit_estimate, c)}** hai.`;
    const ansEn = `Today's total sales revenue is **${formatMoney(s.revenue, c)}** across **${s.count} transactions**. Cash collected: **${formatMoney(s.cash_collected, c)}**, Credit sales: **${formatMoney(s.credit_given, c)}**. Estimated Net Profit: **${formatMoney(ctx.net_profit_estimate, c)}**.`;

    let text = ansUr;
    if (lang === 'pashto' || lang === 'roman_pashto') text = ansPs;
    else if (lang === 'roman_urdu') text = ansRu;
    else if (lang === 'en') text = ansEn;

    return {
      text,
      metrics: [
        { label: 'Today Sales', value: formatMoney(s.revenue, c), tone: 'positive' },
        { label: 'Orders', value: s.count, tone: 'neutral' },
        { label: 'Net Profit', value: formatMoney(ctx.net_profit_estimate, c), tone: ctx.net_profit_estimate >= 0 ? 'positive' : 'negative' }
      ],
      actions: [
        { label: '📊 View Sales History', labelUr: 'سیلز ہسٹری دیکھیں', to: '/sales' },
        { label: '⚡ Open POS Billing', labelUr: 'پی او ایس کاؤنٹر کھولیں', to: '/pos' },
        { label: '🔒 Day Close Settlement', labelUr: 'ڈے کلوز کاؤنٹر', to: '/day-close' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Low Stock / Inventory / Gudam (ګودام / اسٹاک / مال)
  // -------------------------------------------------------------
  if (
    q.includes('stock') || q.includes('اسٹاک') || q.includes('سامان') || q.includes('مال') ||
    q.includes('ختم') || q.includes('انوینٹری') || q.includes('mal') || q.includes('inventory') ||
    q.includes('khatam') || q.includes('kam') || q.includes('shortage') || q.includes('low') ||
    q.includes('ګودام') || q.includes('gudam')
  ) {
    const low = ctx.low_stock;
    if (low.length === 0) {
      const allOkPs = `ماشاءالله! په ګودام کې ټول مال مکمل دی او یو جنس هم له کمې اندازې ښکته نه دی. په کتالوګ کې ټول جنسونه **${ctx.total_catalog_items}** دي.`;
      const allOkUr = `ماشاءاللہ! آپ کے اسٹاک کی صورتحال بالکل تسلی بخش ہے اور کوئی بھی پروڈکٹ کم از کم حد (Min Stock) سے نیچے نہیں ہے۔ تمام پروڈکٹس کی کل تعداد **${ctx.total_catalog_items}** ہے۔`;
      const allOkRu = `MashAllah! Aap ke stock ki situation bilkul theek hai aur koi item shortage par nahi hai. Total items: **${ctx.total_catalog_items}**.`;
      const allOkEn = `All inventory levels are healthy! Zero low-stock alerts. Total catalog items: **${ctx.total_catalog_items}**.`;

      let text = allOkUr;
      if (lang === 'pashto' || lang === 'roman_pashto') text = allOkPs;
      else if (lang === 'roman_urdu') text = allOkRu;
      else if (lang === 'en') text = allOkEn;

      return {
        text,
        actions: [{ label: '📦 Open Products Catalog', labelUr: 'پروڈکٹس لسٹ کھولیں', to: '/products' }]
      };
    }

    const itemsListPs = low.map(i => `• **${i.name}**: یوازې ${i.stock} ${i.unit || 'pcs'} پاتې دي (حد: ${i.min})`).join('\n');
    const itemsListUr = low.map(i => `• **${i.name}**: صرف ${i.stock} ${i.unit || 'pcs'} باقی (وارننگ حد: ${i.min})`).join('\n');
    const itemsListRu = low.map(i => `• **${i.name}**: Sirf ${i.stock} ${i.unit || 'pcs'} baqi (Min: ${i.min})`).join('\n');
    const itemsListEn = low.map(i => `• **${i.name}**: Only ${i.stock} ${i.unit || 'pcs'} remaining (Min: ${i.min})`).join('\n');

    let text = `⚠️ **فوری توجہ درکار ہے!** درج ذیل **${low.length} پروڈکٹس** کا اسٹاک کم ہو چکا ہے:\n\n${itemsListUr}\n\n💡 مشورہ: سپلائرز کو فوری پرچیز آرڈر جاری کریں۔`;
    if (lang === 'pashto' || lang === 'roman_pashto') {
      text = `⚠️ **خبرداری: مال کم شوی!** لاندې **${low.length} جنسونه** په ګودام کې کم پاتې دي:\n\n${itemsListPs}\n\n💡 مشوره: زر تر زره له سپلائر څخه نوی مال راوغواړئ.`;
    } else if (lang === 'roman_urdu') {
      text = `⚠️ **Alert: Low Stock!** Ye **${low.length} products** khatam hone ke qareeb hain:\n\n${itemsListRu}\n\n💡 Mashwara: Suppliers ko naya stock order foran dein.`;
    } else if (lang === 'en') {
      text = `⚠️ **Low Stock Alert!** The following **${low.length} product(s)** are running low:\n\n${itemsListEn}\n\n💡 Tip: Restock via Purchase Orders to avoid lost sales.`;
    }

    return {
      text,
      metrics: [{ label: 'Low Stock Items', value: low.length, tone: 'negative' }],
      actions: [
        { label: '📦 View Low Stock Products', labelUr: 'اسٹاک لسٹ دیکھیں', to: '/products' },
        { label: '🚚 Create Purchase Order', labelUr: 'سپلائر پرچیز آرڈر بنائیں', to: '/purchase-orders' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Customer Khata / Debtors / Udhar / Por (پور / ادھار / کھاتہ)
  // -------------------------------------------------------------
  if (
    q.includes('udhar') || q.includes('ادھار') || q.includes('khata') || q.includes('کھاتہ') ||
    q.includes('debt') || q.includes('customer') || q.includes('reciev') || q.includes('پور') ||
    q.includes('por') || q.includes('قرض') || q.includes('پيسې') || q.includes('pise')
  ) {
    const debtors = ctx.customer_debtors;
    const totalDue = debtors.reduce((sum, d) => sum + d.due, 0);

    if (debtors.length === 0) {
      let text = `بہترین! کسی بھی گاہک کا کوئی واجب الادا ادھار باقی نہیں ہے۔\n\nGreat news! Zero pending customer receivables found.`;
      if (lang === 'pashto' || lang === 'roman_pashto') text = `ښه خبر! په هیچا باندې پور نشته، د ټولو کستمرانو حسابونه بالکل پاک او صفا دي.`;
      else if (lang === 'roman_urdu') text = `Zabardast! Kisi customer ka koi udhar baqi nahi hai. Tamam accounts clear hain.`;
      return {
        text,
        actions: [{ label: '👥 Customers Khata', labelUr: 'کسٹمرز کھاتہ', to: '/customers' }]
      };
    }

    const dListPs = debtors.map(d => `• **${d.name}** (${d.phone || 'No phone'}): **${formatMoney(d.due, c)}**`).join('\n');
    const dListUr = debtors.map(d => `• **${d.name}** (${d.phone || 'No phone'}): **${formatMoney(d.due, c)}**`).join('\n');
    const dListRu = debtors.map(d => `• **${d.name}** (${d.phone || 'No phone'}): **${formatMoney(d.due, c)}**`).join('\n');

    let text = `💰 **گاہکوں کا زیرِ التواء ادھار کھاتہ:**\nنمایاں گاہک جن سے رقم وصول کرنی ہے:\n\n${dListUr}\n\n💡 مشورہ: آپ کسٹمر کھاتہ اسکرین سے 1-کلک میں واٹس ایپ پر ادائیگی کی یاد دہانی بھیج سکتے ہیں۔`;
    if (lang === 'pashto' || lang === 'roman_pashto') {
      text = `💰 **د ګاهکانو پاتې پورونه (قرض کھاتہ):**\nهغه ګاهکان چې پيسې ترې پاتې دي:\n\n${dListPs}\n\n💡 مشوره: د کستمر کهاتې له پاڼې څخه په واټس اپ د پیسو غوښتلو مېسج ولېږئ.`;
    } else if (lang === 'roman_urdu') {
      text = `💰 **Customers Ka Pending Udhar Khata:**\nJin customers se wasooli baqi hai:\n\n${dListRu}\n\n💡 Mashwara: Customers page se WhatsApp par reminder bhej sakte hain.`;
    } else if (lang === 'en') {
      text = `💰 **Outstanding Customer Receivables:**\n\n${dListUr}\n\n💡 Tip: Send 1-click WhatsApp payment reminders from the Customers page.`;
    }

    return {
      text,
      metrics: [{ label: 'Top Receivables', value: formatMoney(totalDue, c), tone: 'negative' }],
      actions: [
        { label: '👥 Open Customers Ledger', labelUr: 'کسٹمر کھاتہ رجسٹر کھولیں', to: '/customers' },
        { label: '💳 Add Payment Voucher', labelUr: 'وصولی واؤچر درج کریں', to: '/customers' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Expenses / Kharcha / Masarif (مصارف / اخراجات / لګښتونه)
  // -------------------------------------------------------------
  if (q.includes('kharch') || q.includes('خرچ') || q.includes('expense') || q.includes('مصرف') || q.includes('لګښت')) {
    const e = ctx.expenses;
    let text = `آج کے کل اخراجات **${formatMoney(e.total, c)}** ہیں (${e.count} اندراجات)۔`;
    if (lang === 'pashto' || lang === 'roman_pashto') {
      text = `د نن ورځې ټول مصارف او لګښتونه **${formatMoney(e.total, c)}** ثبت شوي دي (${e.count} ځله).`;
    } else if (lang === 'roman_urdu') {
      text = `Aaj ke total akhrajaat **${formatMoney(e.total, c)}** record huay hain (${e.count} entries).`;
    } else if (lang === 'en') {
      text = `Today's total logged expenses are **${formatMoney(e.total, c)}** across ${e.count} entries.`;
    }
    return {
      text,
      metrics: [{ label: 'Today Expenses', value: formatMoney(e.total, c), tone: 'neutral' }],
      actions: [{ label: '💸 Expenses Ledger', labelUr: 'اخراجات رجسٹر کھولیں', to: '/expenses' }]
    };
  }

  // -------------------------------------------------------------
  // Intent: Pharmacy / Pharmigo (درملتون / ادویات / فارمیسی)
  // -------------------------------------------------------------
  if (q.includes('pharm') || q.includes('دوا') || q.includes('medicine') || q.includes('درمل') || q.includes('expiry') || q.includes('batch')) {
    const textPs = `💊 **د درملتون اسمارټ سیسټم (Pharmigo System):**\n1. د درملو بیچ او د ختمیدو نېټه (FEFO Expiry) پخپله تعقیبیږي.\n2. د سالټ او فارمولې پر بنسټ بدیل درمل پیدا کیږي.\n3. نشه یي او کنټرول شوي درمل په جلا نارکوټک راجستر کې ثبت کیږي.`;
    const textUr = `💊 **فارمیگو میڈیکل اسٹور و فارمیسی گائیڈ:**\n1. ادویات کی میعاد (FEFO Expiry) اور بیچ نمبر کی بنیاد پر وارننگ الرٹس۔\n2. جینرک سالٹ و فارمولا کے ذریعے متبادل سستی میڈیسن تلاش کرنا۔\n3. نارکوٹک و کنٹرولڈ ڈرگز کا باقاعدہ قانونی رجسٹر۔`;
    return {
      text: (lang === 'pashto' || lang === 'roman_pashto') ? textPs : textUr,
      actions: [
        { label: '💊 Medicines Catalog', labelUr: 'ادویات لسٹ', to: '/products' },
        { label: '⚡ Pharmacy POS', labelUr: 'فارمیسی کاؤنٹر', to: '/pos' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Intent: Delivery, KDS, Riders, Food Menu (خوراک / کچن / رائیڈر)
  // -------------------------------------------------------------
  if (q.includes('rider') || q.includes('رائیڈر') || q.includes('delivery') || q.includes('ڈلیوری') || q.includes('kds') || q.includes('kitchen') || q.includes('کچن') || q.includes('خوراک')) {
    const textPs = `🛵 **د انلاین خوراک او رائیډر لائیو ټریکینګ:**\n1. ګاهکان په \`/food-menu\` انلاین خوراک خوښوي.\n2. کچن KDS ته سمدستي بیل رسیږي.\n3. رائیډر \`/rider\` لخوا روانېږي او پیرودونکی موټرسایکل په نقشه ویني!`;
    const textUr = `🛵 **فوڈ پانڈا لائیو آرڈرنگ و رائیڈر ٹریکنگ گائیڈ:**\n1. **آن لائن مینو**: گاہک \`/food-menu\` سے کھانا آرڈر کرتے ہیں۔\n2. **کچن KDS**: شیف کو لائیو ٹچ سکرین پر گھنٹی کے ساتھ آرڈر ملتا ہے۔\n3. **رائیڈر لائیو میپ**: رائیڈر \`/rider\` سے نکلتا ہے اور کسٹمر لائیو رائیڈر دیکھتا ہے۔`;
    return {
      text: (lang === 'pashto' || lang === 'roman_pashto') ? textPs : textUr,
      actions: [
        { label: '🍳 Kitchen Display (KDS)', labelUr: 'کچن ڈسپلے کھولیں', to: '/kds' },
        { label: '🛵 Rider Mobile Console', labelUr: 'رائیڈر کنسول کھولیں', to: '/rider' },
        { label: '📋 Online Food Menu', labelUr: 'آن لائن مینو پورٹل', to: '/food-menu' }
      ]
    };
  }

  // -------------------------------------------------------------
  // Default Intelligent Assistant Response
  // -------------------------------------------------------------
  const generalHelpPs = `سلامونه او نېکې هیلې! زه ستاسو د **"${ctx.business_name}"** هر اړخیز هوښیار AI کوپائلټ یم.\nتاسو کولی شئ په **پښتو، اردو یا انګلیسي** ژبه وپوښتئ یا غږیز امر وکړئ:\n• *"نننۍ خرڅلاو او ګټه څومره ده؟"*\n• *"په ګودام کې کوم مال کم شوی دی؟"*\n• *"د چا چا پورونه او قرض پاتې دی؟"*\n• *"نوی شی ورزیات کړه: پیناډول نرخ 45 ګودام 100"*\n• *"د موټر میٹر ریڈنگ او ډسپیچ ټرپ لاګ وښایه"*`;
  const generalHelpUr = `السلام علیکم! میں آپ کا **اسمارٹ بزنس AI کوپائلٹ** ہوں۔ میں آپ کے بزنس **"${ctx.business_name}"** کا لائیو ڈیٹا دیکھ سکتا ہوں۔\n\nآپ مجھ سے اردو، پشتو یا انگریزی میں بول کر یا لکھ کر کچھ بھی پوچھ یا کروا سکتے ہیں:\n• *"آج کی کل سیل اور منافع کتنا ہے؟"*\n• *"گاڑیوں کے میٹر ریڈنگ، کلومیٹر اور وزٹ فوٹو لاگ دکھاؤ"*\n• *"کون سا اسٹاک ختم ہونے والا ہے؟"*\n• *"کس کس کا ادھار کھاتہ باقی ہے؟"*\n• *"نیا پروڈکٹ ایڈ: چاول ریٹ 380 اسٹاک 50"*\n• *"خرچہ 500 روپے چائے ایڈ کرو"*`;

  return {
    text: (lang === 'pashto' || lang === 'roman_pashto') ? generalHelpPs : generalHelpUr,
    metrics: [
      { label: 'Today Sales', value: formatMoney(ctx.sales.revenue, c), tone: 'positive' },
      { label: 'Low Stock', value: `${ctx.low_stock.length} items`, tone: ctx.low_stock.length > 0 ? 'negative' : 'positive' },
      { label: 'Active Orders', value: ctx.active_kot_orders, tone: 'neutral' }
    ],
    actions: [
      { label: '⚡ Fast POS Counter', labelUr: 'پی او ایس کاؤنٹر', to: '/pos' },
      { label: '🚚 Van Trips & Dispatch', labelUr: 'گاڑی ٹرپس و میٹر', to: '/distribution' },
      { label: '📦 Products Stock', labelUr: 'اسٹاک پروڈکٹس', to: '/products' },
      { label: '👥 Customers Khata', labelUr: 'کسٹمر کھاتہ', to: '/customers' }
    ]
  };
}

// Build unified ERP system instructions for Cloud LLMs (Gemini, Groq Llama 3)
export function buildCopilotSystemInstruction(context, opts = {}) {
  const dist = context.distribution || { orders: 0, delivered: 0, verified_visits: 0, closed_shops: 0, trips: 0, total_km: 0, cash_collected: 0 };
  const lm = String(opts.languageMode || 'auto').toLowerCase();
  const langOverride =
    lm === 'en'
      ? '\nSTRICT LANGUAGE OVERRIDE: User selected ENGLISH MODE. Answer 100% in natural English ONLY (zero Urdu script, zero Roman Urdu).'
      : lm === 'roman_urdu'
        ? '\nSTRICT LANGUAGE OVERRIDE: User selected ROMAN URDU MODE. Answer 100% in natural Roman Urdu using Latin letters ONLY (NEVER output Urdu Arabic script).'
        : lm === 'urdu'
          ? '\nSTRICT LANGUAGE OVERRIDE: Reply in clear Urdu Arabic script.'
          : '';
  return `
You are Shopigo AI Copilot — the world's most advanced, friendly, fluent, and omniscient bilingual/multilingual AI Assistant & Autonomous Business Agent for Shoppigo SaaS.${langOverride}

YOU HAVE EXPERT DOMAIN KNOWLEDGE OF EVERY SINGLE BUSINESS VERTICAL IN SHOPPIGO:
1. 🛒 Retail & Wholesale Supermarket: Fast POS billing, Barcode printing, F2/F4/F6 shortcuts, Hold Cart, Multiple Tabs, Day Close settlement.
2. 🚚 FMCG Distribution & Van Sales (DSR): Order Booker mobile visits, Tamper-proof Live Shop Front Photo with real-time GPS & timestamp watermarking, Closed shop verification proofs, Van sales departure & return odometer meter reading photos, Total kilometers travelled vs route, Driver delivery challans, and Cash handover reconciliation.
3. 💊 Pharmigo (Pharmacy & Hospital): Batch numbers, FEFO expiry tracking (30/60/90 days), Salt & generic formula search, Narcotics & controlled substance registers, Strip vs box conversions.
4. 🍽️ Restaurant, Cafe & Fast Food: Kitchen Display System (KDS), Table layout & occupancy, online customer ordering portal (/food-menu), turn-by-turn rider Google Maps tracking (/rider and /track/:token).
5. 🏫 School, Madrasa & Campus ERP: Student admissions, Monthly fee challans, Daily attendance, Annual promotion, Royal Certificates (SLC & Character), Board-grade DMCs, Gate Barcode/RFID scanner, Fee Defaulters Hub, Hifz-e-Quran daily sabaq/sabqi/manzil evaluation.
6. 🌾 Chakki & Flour Mill: Gandum (raw wheat) intake, peesai katoti (grinding deduction %), bag packaging (5kg, 10kg, 20kg, 50kg).
7. 💼 Financial Accounting: Day Close cash settlement, Customer Khata (1-click WhatsApp balance reminders), Supplier Payables, Daily Expense Vouchers, Balance Sheet, Profit & Loss reports.

REAL-TIME TENANT DATA:
- Business: ${context.business_name} | Pack: ${context.business_pack} | Currency: ${context.currency}
- Today's Sales: ${formatMoney(context.sales.revenue, context.currency)} (${context.sales.count} invoices)
- Cash Collected: ${formatMoney(context.sales.cash_collected, context.currency)} | Credit Given: ${formatMoney(context.sales.credit_given, context.currency)}
- Today's Expenses: ${formatMoney(context.expenses.total, context.currency)}
- Net Profit: ${formatMoney(context.net_profit_estimate, context.currency)}
- Low Stock Items: ${context.low_stock.length} (${context.low_stock.map(i => `${i.name}: ${i.stock} ${i.unit}`).join(', ') || 'All healthy'})
- Distribution Van Trips: ${dist.trips} trips, ${dist.total_km} km driven, ${dist.verified_visits} verified shop photo visits, ${dist.cash_collected} cash collected.
- Active Kitchen / Delivery Orders: ${context.active_kot_orders}
- Top Debtors: ${context.customer_debtors.map(d => `${d.name} (${formatMoney(d.due, context.currency)})`).join(', ') || 'None'}

CRITICAL MULTI-LANGUAGE & SPEAKING FLUENCY RULES:
1. PASHTO (پښتو) MASTERY:
   - If the user writes or speaks in Pashto script (پښتو) or Roman Pashto (e.g. "څنګه یاست", "خرڅلاو څومره دی؟", "ګودام چیک کړه", "سودا", "پور", "sangay", "por", "kharsoong"), YOU MUST RESPOND IN FLUENT, POLITE, AND NATURAL PASHTO!
   - Use correct Pashto terminology: خرڅلاو (sales), ګټه (profit), تاوان (loss), پور / قرض (debt/credit), ګودام (inventory), لګښتونه / مصارف (expenses), پیرودونکی (customer), رسېد (receipt), ګاډی (van/vehicle), میټر (odometer).
2. URDU (اردو) & ROMAN URDU MASTERY:
   - If the user communicates in Urdu script or Roman Urdu / Hinglish (e.g. "aaj ki sale kitni hui?", "maal kitna baqi hai?", "kese bill banayein?"), respond in warm, professional, respectful Urdu or Roman Urdu matching the user's dialect.
3. ENGLISH & ARABIC MASTERY:
   - Respond in concise, crisp English or Arabic when addressed in those languages.
4. ACTION EXECUTION & GUIDANCE:
   - When the user asks you to perform an action (e.g., add product, change rate, add expense, create customer, start van trip), clearly confirm what action to take and specify exact steps or direct routes:
     * /pos (POS Counter)
     * /distribution (Van Trips, Odometer Audits & Challans)
     * /field-booker (Order Booker Shop Visit Photos & GPS)
     * /products (Stock & Catalog)
     * /customers (Customer Khata)
     * /kds (Kitchen Display)
     * /rider (Rider Live GPS Tracking)
     * /reports (Financial & Analytics)
     * /day-close (Shift & Cash Close)
     * /expenses (Expense Vouchers)
5. Format your response cleanly with bold highlights, emoji bullet points, and high readability for both mobile screen and voice reading.
`.trim();
}

// 3. Groq Cloud LPU AI Caller (Free Tier, Ultra-Fast Llama 3.3 70B)
export async function askGroq(apiKey, prompt, context, history = [], opts = {}) {
  const url = 'https://api.groq.com/openai/v1/chat/completions';
  const systemInstruction = buildCopilotSystemInstruction(context, opts);

  const messages = [
    { role: 'system', content: systemInstruction }
  ];
  if (Array.isArray(history)) {
    for (const h of history.slice(-4)) {
      if (h.role && h.text) {
        messages.push({
          role: h.role === 'user' ? 'user' : 'assistant',
          content: h.text
        });
      }
    }
  }
  messages.push({ role: 'user', content: prompt });

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages,
      temperature: 0.4,
      max_tokens: 900
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq API error (${response.status}): ${errText}`);
  }

  const json = await response.json();
  const text = json?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('Empty response from Groq API');
  }

  return text;
}

// 4. Google Gemini 2.0 Flash Cloud AI Caller
export async function askGemini(apiKey, prompt, context, history = [], opts = {}) {
  const model = 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const systemInstruction = buildCopilotSystemInstruction(context, opts);

  const contents = [];
  if (Array.isArray(history)) {
    for (const h of history.slice(-4)) {
      if (h.role && h.text) {
        contents.push({
          role: h.role === 'user' ? 'user' : 'model',
          parts: [{ text: h.text }]
        });
      }
    }
  }
  contents.push({
    role: 'user',
    parts: [{ text: prompt }]
  });

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 900,
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errText}`);
  }

  const json = await response.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Empty response from Gemini API');
  }

  return text;
}

// 5. Main Entry Point: Ask AI Copilot (Groq Llama 3 -> Gemini 2.0 -> Offline Native Engine)
export async function askAICopilot(tenantId, queryText, history = [], opts = {}) {
  const ctx = await gatherTenantContext(tenantId);
  const localResult = runLocalBusinessEngine(queryText, ctx);

  // 1. If Groq API Key is configured, attempt free ultra-fast Llama 3.3 70B call
  if (ctx.groq_api_key && ctx.groq_api_key.trim().length > 10) {
    try {
      const llmAnswer = await askGroq(ctx.groq_api_key.trim(), queryText, ctx, history, opts);
      return {
        ok: true,
        answer: llmAnswer,
        mode: 'groq_cloud',
        metrics: localResult.metrics || [],
        actions: localResult.actions || [
          { label: '⚡ Open POS', labelUr: 'پی او ایس کاؤنٹر', to: '/pos' },
          { label: '📊 View Reports', labelUr: 'رپورٹس دیکھیں', to: '/reports' }
        ]
      };
    } catch (err) {
      console.warn('[AI Assistant] Groq API failed, checking Gemini or fallback:', err.message);
    }
  }

  // 2. If Gemini API Key is configured, attempt Gemini 2.0 Flash call
  if (ctx.gemini_api_key && ctx.gemini_api_key.trim().length > 10) {
    try {
      const llmAnswer = await askGemini(ctx.gemini_api_key.trim(), queryText, ctx, history, opts);
      return {
        ok: true,
        answer: llmAnswer,
        mode: 'gemini_cloud',
        metrics: localResult.metrics || [],
        actions: localResult.actions || [
          { label: '⚡ Open POS', labelUr: 'پی او ایس کاؤنٹر', to: '/pos' },
          { label: '📊 View Reports', labelUr: 'رپورٹس دیکھیں', to: '/reports' }
        ]
      };
    } catch (err) {
      console.warn('[AI Assistant] Gemini API failed, using native engine fallback:', err.message);
    }
  }

  // 3. Native Local Business Engine (0 setup required, instant response)
  return {
    ok: true,
    answer: localResult.text,
    mode: 'native_business_engine',
    metrics: localResult.metrics || [],
    actions: localResult.actions || []
  };
}
