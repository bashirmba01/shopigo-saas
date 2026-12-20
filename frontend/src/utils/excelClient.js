// Client-Side Excel (.xlsx / .csv) Template, Sample Preview, Import & Export Engine for Shopigo Commercial ERP
import * as XLSX from 'xlsx';
import { db } from '../offline/db';
import { ensureDexieSeeded, scheduleCloudSync } from '../offline/cloudFallback';

const PRODUCT_HEADERS = [
  'name', 'name_ur', 'sku', 'barcode', 'category', 'pack', 'unit',
  'secondary_unit', 'unit_conversion', 'purchase_rate', 'wholesale_rate',
  'distributor_rate', 'sale_rate', 'mrp', 'stock_qty', 'min_stock',
  'batch_no', 'expiry_date', 'rack_location', 'track_serial', 'warranty_months',
];

const CUSTOMER_HEADERS = [
  'name', 'phone', 'address', 'route_area', 'price_tier', 'credit_limit', 'balance',
];

const SUPPLIER_HEADERS = [
  'name', 'contact_person', 'phone', 'address', 'opening_balance',
];

export const SHOPIGO_TEMPLATE_SAMPLES = {
  grocery: {
    label: 'Grocery & Superstore Template',
    icon: '🛒',
    headers: ['name', 'sku', 'barcode', 'category', 'pack', 'unit', 'secondary_unit', 'unit_conversion', 'purchase_rate', 'wholesale_rate', 'sale_rate', 'stock_qty', 'min_stock'],
    rows: [
      {
        name: 'Basmati Rice Super 5kg', sku: 'GRO-101', barcode: '896100100101', category: 'Rice & Flour',
        pack: 'grocery', unit: 'bag', secondary_unit: 'Bale (10x)', unit_conversion: 10,
        purchase_rate: 1620, wholesale_rate: 1780, sale_rate: 1890, stock_qty: 40, min_stock: 10,
      },
      {
        name: 'Cooking Oil Pouch 1L', sku: 'GRO-102', barcode: '896100100102', category: 'Pulses & Oil',
        pack: 'grocery', unit: 'ltr', secondary_unit: 'Carton (12x)', unit_conversion: 12,
        purchase_rate: 515, wholesale_rate: 555, sale_rate: 585, stock_qty: 120, min_stock: 24,
      },
    ],
  },
  wholesale: {
    label: 'Wholesale & Distribution Template',
    icon: '📦',
    headers: ['name', 'sku', 'barcode', 'category', 'pack', 'unit', 'secondary_unit', 'unit_conversion', 'purchase_rate', 'wholesale_rate', 'distributor_rate', 'sale_rate', 'stock_qty'],
    rows: [
      {
        name: 'Washing Powder 1kg Pack', sku: 'DST-201', barcode: '896200200201', category: 'Household & Soaps',
        pack: 'distribution', unit: 'pcs', secondary_unit: 'Carton (24x)', unit_conversion: 24,
        purchase_rate: 420, wholesale_rate: 465, distributor_rate: 445, sale_rate: 495, stock_qty: 240,
      },
      {
        name: 'Danedar Tea Jar 450g', sku: 'DST-202', barcode: '896200200202', category: 'Beverages & Snacks',
        pack: 'distribution', unit: 'jar', secondary_unit: 'Carton (12x)', unit_conversion: 12,
        purchase_rate: 790, wholesale_rate: 845, distributor_rate: 820, sale_rate: 890, stock_qty: 96,
      },
    ],
  },
  commercial: {
    label: 'Hardware / Garments / Electronics Template',
    icon: '🔧',
    headers: ['name', 'sku', 'barcode', 'category', 'pack', 'unit', 'purchase_rate', 'wholesale_rate', 'sale_rate', 'stock_qty', 'track_serial', 'warranty_months'],
    rows: [
      {
        name: 'Copper Water Valve 1-Inch', sku: 'HRD-301', barcode: '896300300301', category: 'Sanitary & Pipes',
        pack: 'hardware', unit: 'pcs', purchase_rate: 650, wholesale_rate: 760, sale_rate: 850, stock_qty: 60, track_serial: 'no', warranty_months: 0,
      },
      {
        name: 'Men Cotton Kurta Medium', sku: 'GAR-302', barcode: '896300300302', category: 'Suits & Shirts',
        pack: 'garments', unit: 'suit', purchase_rate: 1850, wholesale_rate: 2350, sale_rate: 2790, stock_qty: 25, track_serial: 'no', warranty_months: 0,
      },
      {
        name: 'Smart LED TV 43-Inch 4K', sku: 'ELC-303', barcode: '896300300303', category: 'Electronics & Mobiles',
        pack: 'electronics', unit: 'unit', purchase_rate: 62000, wholesale_rate: 68000, sale_rate: 72500, stock_qty: 8, track_serial: 'yes', warranty_months: 12,
      },
    ],
  },
  garments: {
    label: 'Garments Size/Color Template',
    icon: '👗',
    headers: ['name', 'sku', 'barcode', 'category', 'pack', 'unit', 'size', 'color', 'purchase_rate', 'wholesale_rate', 'sale_rate', 'stock_qty'],
    rows: [
      {
        name: 'Men Cotton Kurta', sku: 'GAR-401', barcode: '896300400401', category: 'Suits & Shirts',
        pack: 'garments', unit: 'suit', size: 'M', color: 'White', purchase_rate: 1850, wholesale_rate: 2350, sale_rate: 2790, stock_qty: 12,
      },
      {
        name: 'Men Cotton Kurta', sku: 'GAR-401', barcode: '896300400402', category: 'Suits & Shirts',
        pack: 'garments', unit: 'suit', size: 'L', color: 'White', purchase_rate: 1850, wholesale_rate: 2350, sale_rate: 2790, stock_qty: 9,
      },
      {
        name: 'Ladies Lawn Suit', sku: 'GAR-402', barcode: '896300400403', category: 'Ladies Collection',
        pack: 'garments', unit: 'suit', size: 'M', color: 'Pink', purchase_rate: 2400, wholesale_rate: 3100, sale_rate: 3650, stock_qty: 7,
      },
    ],
  },
  cosmetics: {
    label: 'Cosmetics Shade Template',
    icon: '💄',
    headers: ['name', 'sku', 'barcode', 'category', 'pack', 'unit', 'shade', 'purchase_rate', 'wholesale_rate', 'sale_rate', 'stock_qty', 'expiry_date'],
    rows: [
      {
        name: 'Matte Lipstick', sku: 'COS-501', barcode: '896300500501', category: 'Makeup',
        pack: 'cosmetics', unit: 'pcs', shade: 'Ruby Red', purchase_rate: 420, wholesale_rate: 560, sale_rate: 690, stock_qty: 24, expiry_date: '2027-06-30',
      },
      {
        name: 'Matte Lipstick', sku: 'COS-501', barcode: '896300500502', category: 'Makeup',
        pack: 'cosmetics', unit: 'pcs', shade: 'Nude Pink', purchase_rate: 420, wholesale_rate: 560, sale_rate: 690, stock_qty: 18, expiry_date: '2027-06-30',
      },
      {
        name: 'Vitamin C Serum 30ml', sku: 'COS-502', barcode: '896300500503', category: 'Skincare',
        pack: 'cosmetics', unit: 'pcs', shade: '', purchase_rate: 950, wholesale_rate: 1250, sale_rate: 1490, stock_qty: 15, expiry_date: '2027-03-31',
      },
    ],
  },
  customers: {
    label: 'Customers & Khata Template',
    icon: '👥',
    headers: CUSTOMER_HEADERS,
    rows: [
      { name: 'Madina Super Store', phone: '0300-1122334', address: 'Main Bazar Shop #5', route_area: 'Main City Route', price_tier: 'wholesale', credit_limit: 50000, balance: 12500 },
      { name: 'Bilal Hardware & Paint', phone: '0321-9988776', address: 'GT Road Chowk', route_area: 'Circular Road Route', price_tier: 'distributor', credit_limit: 100000, balance: 0 },
    ],
  },
  suppliers: {
    label: 'Suppliers & Vendors Template',
    icon: '🏭',
    headers: SUPPLIER_HEADERS,
    rows: [
      { name: 'Metro Wholesale Depot', contact_person: 'Usman Tariq', phone: '0301-5556677', address: 'Industrial Estate', opening_balance: 35000 },
      { name: 'National Foods Agency', contact_person: 'Imran Ali', phone: '0302-4445566', address: 'Sargodha Road', opening_balance: 0 },
    ],
  },
};

function canonHeader(h) {
  const s = String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const aliases = {
    product_name: 'name',
    item_name: 'name',
    title: 'name',
    urdu_name: 'name_ur',
    cost: 'purchase_rate',
    cost_price: 'purchase_rate',
    buy_price: 'purchase_rate',
    price: 'sale_rate',
    sale_price: 'sale_rate',
    retail_price: 'sale_rate',
    ws_rate: 'wholesale_rate',
    wholesale_price: 'wholesale_rate',
    stock: 'stock_qty',
    qty: 'stock_qty',
    quantity: 'stock_qty',
    min: 'min_stock',
    low_stock: 'min_stock',
    bulk_unit: 'secondary_unit',
    carton_unit: 'secondary_unit',
    pcs_per_carton: 'unit_conversion',
    opening_balance: 'opening_balance',
    payable: 'opening_balance',
    due: 'balance',
    receivable: 'balance',
  };
  return aliases[s] || s;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadShopigoTemplate(type, opts = {}) {
  const templateKey = type === 'customers' || type === 'suppliers'
    ? type
    : (opts.template && SHOPIGO_TEMPLATE_SAMPLES[opts.template] ? opts.template : 'grocery');
  const spec = SHOPIGO_TEMPLATE_SAMPLES[templateKey] || SHOPIGO_TEMPLATE_SAMPLES.grocery;
  const ws = XLSX.utils.json_to_sheet(spec.rows, { header: spec.headers });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  triggerDownload(blob, `shopigo-${type}-${templateKey}-template.xlsx`);
}

export async function exportShopigoData(type, opts = {}) {
  await ensureDexieSeeded();
  const format = String(opts.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
  let rows = [];
  let headers = [];

  if (type === 'products') {
    headers = PRODUCT_HEADERS;
    const all = await db.products.toArray();
    rows = all.map((p) => ({
      name: p.name || '',
      name_ur: p.name_ur || '',
      sku: p.sku || '',
      barcode: p.barcode || '',
      category: p.category || '',
      pack: p.pack || 'all',
      unit: p.unit || 'pcs',
      secondary_unit: p.secondary_unit || '',
      unit_conversion: Number(p.unit_conversion || 1),
      purchase_rate: Number(p.purchase_rate || 0),
      wholesale_rate: Number(p.wholesale_rate || 0),
      distributor_rate: Number(p.distributor_rate || 0),
      sale_rate: Number(p.sale_rate || 0),
      mrp: Number(p.mrp || 0),
      stock_qty: Number(p.stock_qty || 0),
      min_stock: Number(p.min_stock || 0),
      batch_no: p.batch_no || '',
      expiry_date: p.expiry_date || '',
      rack_location: p.rack_location || '',
      track_serial: p.track_serial ? 'yes' : 'no',
      warranty_months: Number(p.warranty_months || 0),
    }));
  } else if (type === 'customers') {
    headers = CUSTOMER_HEADERS;
    const all = await db.customers.toArray();
    rows = all.map((c) => ({
      name: c.name || '',
      phone: c.phone || '',
      address: c.address || '',
      route_area: c.route_area || '',
      price_tier: c.price_tier || 'retail',
      credit_limit: Number(c.credit_limit || 0),
      balance: Number(c.balance ?? c.current_balance ?? 0),
    }));
  } else if (type === 'suppliers') {
    headers = SUPPLIER_HEADERS;
    const all = await db.suppliers.toArray();
    rows = all.map((s) => ({
      name: s.name || '',
      contact_person: s.contact_person || '',
      phone: s.phone || '',
      address: s.address || '',
      opening_balance: Number(s.balance ?? s.payable ?? s.opening_balance ?? 0),
    }));
  }

  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), `shopigo-${type}-export.csv`);
    return;
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, type.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `shopigo-${type}-export.xlsx`
  );
}

export async function importShopigoFile(type, file, { dryRun = false, mode = 'skip' } = {}) {
  await ensureDexieSeeded();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
  if (!aoa.length) {
    throw new Error('Spreadsheet is empty — download our sample template first.');
  }

  const headers = aoa[0].map(canonHeader);
  const preview = [];
  const validRows = [];
  const errors = [];
  let total = 0;

  for (let i = 1; i < aoa.length; i++) {
    const cells = aoa[i] || [];
    if (cells.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    total++;
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cells[idx] ?? '';
    });

    const rowErrors = [];
    if (!String(obj.name || '').trim()) {
      rowErrors.push({ row: i + 1, field: 'name', message: 'name is required' });
    }
    if (type === 'products') {
      const sr = Number(obj.sale_rate);
      if (obj.sale_rate === '' || !Number.isFinite(sr) || sr < 0) {
        rowErrors.push({ row: i + 1, field: 'sale_rate', message: 'sale_rate must be a non-negative number' });
      }
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      if (preview.length < 50) preview.push({ row: i + 1, ok: false, errors: rowErrors, data: obj });
    } else {
      validRows.push({ rowNum: i + 1, data: obj });
      if (preview.length < 50) preview.push({ row: i + 1, ok: true, errors: [], data: obj });
    }
  }

  if (dryRun) {
    return {
      total,
      ok: validRows.length,
      error_count: errors.length,
      preview,
      errors,
    };
  }

  let imported = 0;
  let updated = 0;
  let skipped = 0;

  if (type === 'products') {
    const existing = await db.products.toArray();
    for (const { data: d } of validRows) {
      const name = String(d.name).trim();
      const sku = String(d.sku || '').trim();
      const barcode = String(d.barcode || '').trim();
      const match = existing.find((p) =>
        (sku && p.sku && p.sku.toLowerCase() === sku.toLowerCase()) ||
        (barcode && p.barcode && p.barcode === barcode) ||
        p.name.toLowerCase() === name.toLowerCase()
      );
      const stockNum = Math.max(0, Number(d.stock_qty) || 0);
      const record = {
        name,
        name_ur: String(d.name_ur || '').trim(),
        sku: sku || `SKU-${Date.now().toString().slice(-4)}-${imported}`,
        barcode: barcode || '',
        category: String(d.category || 'General').trim(),
        pack: String(d.pack || 'all').trim().toLowerCase() === 'retail' ? 'hardware' : String(d.pack || 'all').trim().toLowerCase(),
        unit: String(d.unit || 'pcs').trim(),
        secondary_unit: String(d.secondary_unit || '').trim(),
        unit_conversion: Math.max(1, Number(d.unit_conversion) || 1),
        purchase_rate: Math.max(0, Number(d.purchase_rate) || 0),
        wholesale_rate: Math.max(0, Number(d.wholesale_rate) || 0),
        distributor_rate: Math.max(0, Number(d.distributor_rate) || 0),
        sale_rate: Math.max(0, Number(d.sale_rate) || 0),
        mrp: Math.max(0, Number(d.mrp) || 0),
        stock_qty: stockNum,
        min_stock: Math.max(0, Number(d.min_stock) || 5),
        batch_no: String(d.batch_no || '').trim(),
        expiry_date: String(d.expiry_date || '').trim(),
        rack_location: String(d.rack_location || '').trim(),
        track_serial: ['1', 'true', 'yes', 'y'].includes(String(d.track_serial || '').trim().toLowerCase()),
        warranty_months: Math.max(0, Number(d.warranty_months) || 0),
        is_active: true,
      };
      // Variant rows (garments size/color, cosmetics shade): one product,
      // one variant per row; product stock = sum of variant stock.
      const vName = String(d.variant_name || '').trim()
        || [String(d.size || '').trim(), String(d.color || d.shade || '').trim()].filter(Boolean).join(' / ');
      if (vName) {
        const variant = {
          variant_name: vName,
          size: String(d.size || '').trim(),
          color: String(d.color || d.shade || '').trim(),
          price: record.sale_rate,
          stock_qty: stockNum,
          barcode: barcode || '',
        };
        const mergeVariants = (list) => {
          const out = [...(Array.isArray(list) ? list : [])];
          const ix = out.findIndex((v) => String(v.variant_name || '').toLowerCase() === vName.toLowerCase());
          if (ix >= 0) out[ix] = { ...out[ix], ...variant };
          else out.push(variant);
          return out;
        };
        if (match) {
          const variants = mergeVariants(match.variants);
          const total = variants.reduce((sum, v) => sum + (Number(v.stock_qty) || 0), 0);
          await db.products.update(match.id, { variants, stock_qty: total, warehouse_stocks: { ...(match.warehouse_stocks || {}), wh_shop: total } });
          match.variants = variants;
          match.stock_qty = total;
          updated++;
        } else {
          const created = {
            ...record,
            id: `prd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            variants: [variant],
            warehouse_stocks: { wh_shop: stockNum, wh_godown: 0, wh_van: 0 },
            created_at: new Date().toISOString(),
          };
          await db.products.put(created);
          existing.push(created);
          imported++;
        }
        continue;
      }
      if (match) {
        if (mode === 'update') {
          await db.products.update(match.id, record);
          updated++;
        } else {
          skipped++;
        }
      } else {
        await db.products.put({
          ...record,
          id: `prd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          warehouse_stocks: { wh_shop: stockNum, wh_godown: 0, wh_van: 0 },
          created_at: new Date().toISOString(),
        });
        imported++;
      }
    }
  } else if (type === 'customers') {
    const existing = await db.customers.toArray();
    for (const { data: d } of validRows) {
      const name = String(d.name).trim();
      const phone = String(d.phone || '').trim();
      const match = existing.find((c) => (phone && c.phone === phone) || c.name.toLowerCase() === name.toLowerCase());
      const bal = Math.max(0, Number(d.balance) || 0);
      const record = {
        name,
        phone,
        address: String(d.address || '').trim(),
        route_area: String(d.route_area || '').trim(),
        price_tier: ['wholesale', 'distributor', 'retail'].includes(String(d.price_tier || '').toLowerCase())
          ? String(d.price_tier).toLowerCase()
          : 'retail',
        credit_limit: Math.max(0, Number(d.credit_limit) || 0),
        balance: bal,
        current_balance: bal,
      };
      if (match) {
        if (mode === 'update') {
          await db.customers.update(match.id, record);
          updated++;
        } else {
          skipped++;
        }
      } else {
        await db.customers.put({ ...record, id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, loyalty_points: 0 });
        imported++;
      }
    }
  } else if (type === 'suppliers') {
    const existing = await db.suppliers.toArray();
    for (const { data: d } of validRows) {
      const name = String(d.name).trim();
      const match = existing.find((s) => s.name.toLowerCase() === name.toLowerCase());
      const bal = Math.max(0, Number(d.opening_balance) || 0);
      const record = {
        name,
        contact_person: String(d.contact_person || '').trim(),
        phone: String(d.phone || '').trim(),
        address: String(d.address || '').trim(),
        balance: bal,
        opening_balance: bal,
        payable: bal,
      };
      if (match) {
        if (mode === 'update') {
          await db.suppliers.update(match.id, record);
          updated++;
        } else {
          skipped++;
        }
      } else {
        await db.suppliers.put({ ...record, id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, created_at: new Date().toISOString() });
        imported++;
      }
    }
  }

  scheduleCloudSync();
  return { imported, updated, skipped, errors };
}
