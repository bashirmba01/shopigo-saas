// Bulk Excel/CSV import: products, customers, suppliers.
// Upload an .xlsx/.csv file, get a dry_run preview, then confirm the import.
// All writes for one request happen inside a single transaction, always
// scoped to req.user.tenantId.
import multer from 'multer';
import XLSX from 'xlsx';
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const MAX_BYTES = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    if (name.endsWith('.xlsx') || name.endsWith('.csv')) return cb(null, true);
    cb(new Error('Only .xlsx and .csv files are accepted'));
  },
});

// Column spec per import type. required => blank is an error.
// type number => must parse to a finite number >= 0.
// type date   => must be a parseable date, normalized to YYYY-MM-DD.
const SPECS = {
  products: [
    { key: 'name', required: true },
    { key: 'generic_name' },
    { key: 'company' },
    { key: 'brand' },
    { key: 'category' },
    { key: 'rack_location' },
    { key: 'sku' },
    { key: 'barcode' },
    { key: 'batch_no' },
    { key: 'expiry_date', type: 'date' },
    { key: 'carton_qty', type: 'number' },
    { key: 'cost_price', type: 'number' },
    { key: 'trade_price', type: 'number' },
    { key: 'sale_price', required: true, type: 'number' },
    { key: 'mrp', type: 'number' },
    { key: 'tax_rate', type: 'number' },
    { key: 'stock_qty', type: 'number' },
    { key: 'low_stock_alert', type: 'number' },
    { key: 'pack' },
    { key: 'variant_name' },
    { key: 'size' },
    { key: 'color' },
    { key: 'shade' },
    { key: 'track_serial' },
    { key: 'warranty_months', type: 'number' },
  ],
  customers: [
    { key: 'name', required: true },
    { key: 'phone' },
    { key: 'address' },
    { key: 'opening_balance', type: 'number' },
    { key: 'credit_limit', type: 'number' },
  ],
  suppliers: [
    { key: 'name', required: true },
    { key: 'phone' },
    { key: 'address' },
    { key: 'opening_balance', type: 'number' },
  ],
  students: [
    { key: 'full_name', required: true },
    { key: 'father_name', required: true },
    { key: 'guardian_phone', required: true },
    { key: 'admission_no' },
    { key: 'roll_no' },
    { key: 'class_name' },
    { key: 'section' },
    { key: 'dob', type: 'date' },
    { key: 'gender' },
    { key: 'b_form' },
    { key: 'address' },
    { key: 'discount_category' },
    { key: 'discount_pct', type: 'number' },
    { key: 'monthly_tuition_override', type: 'number' },
  ],
};

// Human-friendly header aliases -> canonical column key.
const ALIASES = {
  cost: 'cost_price',
  price: 'sale_price',
  rate: 'sale_price',
  stock: 'stock_qty',
  qty: 'stock_qty',
  quantity: 'stock_qty',
  min_stock: 'low_stock_alert',
  reorder_level: 'low_stock_alert',
  expiry: 'expiry_date',
  expirydate: 'expiry_date',
  'expiry date': 'expiry_date',
  opening: 'opening_balance',
  'opening balance': 'opening_balance',
  openingbalance: 'opening_balance',
  'credit limit': 'credit_limit',
  creditlimit: 'credit_limit',
  'cost price': 'cost_price',
  'sale price': 'sale_price',
  'sale rate': 'sale_price',
  'stock qty': 'stock_qty',
  'low stock': 'low_stock_alert',
  'low stock alert': 'low_stock_alert',
  tax: 'tax_rate',
  'tax rate': 'tax_rate',
  variant: 'variant_name',
  'variant name': 'variant_name',
  colour: 'color',
  business_type: 'pack',
  'business type': 'pack',
  imei: 'track_serial',
  serial: 'track_serial',
  warranty: 'warranty_months',
  'warranty months': 'warranty_months',

  // Medicine & Pharmacy aliases
  medicine: 'name',
  medicine_name: 'name',
  'medicine name': 'name',
  product: 'name',
  product_name: 'name',
  'product name': 'name',
  item: 'name',
  item_name: 'name',
  'item name': 'name',
  title: 'name',
  formula: 'generic_name',
  salt: 'generic_name',
  generic: 'generic_name',
  generic_name: 'generic_name',
  'generic name': 'generic_name',
  'generic salt': 'generic_name',
  genericsalt: 'generic_name',
  manufacturer: 'company',
  company: 'company',
  company_name: 'company',
  'company name': 'company',
  brand: 'brand',
  brand_name: 'brand',
  rack: 'rack_location',
  shelf: 'rack_location',
  location: 'rack_location',
  rack_location: 'rack_location',
  'rack location': 'rack_location',
  batch: 'batch_no',
  batch_no: 'batch_no',
  'batch no': 'batch_no',
  batch_number: 'batch_no',
  'batch number': 'batch_no',
  lot: 'batch_no',
  lot_no: 'batch_no',
  pack: 'carton_qty',
  pack_size: 'carton_qty',
  'pack size': 'carton_qty',
  packing: 'carton_qty',
  carton_qty: 'carton_qty',
  tp: 'trade_price',
  trade_price: 'trade_price',
  'trade price': 'trade_price',
  trade_rate: 'trade_price',
  'trade rate': 'trade_price',
  retail: 'sale_price',
  retail_price: 'sale_price',
  'retail price': 'sale_price',
  mrp: 'mrp',
  maximum_retail_price: 'mrp',
  purchase: 'cost_price',
  purchase_rate: 'cost_price',
  'purchase rate': 'cost_price',
  purchase_price: 'cost_price',
  'purchase price': 'cost_price',

  // Student & School Aliases
  student: 'full_name',
  student_name: 'full_name',
  'student name': 'full_name',
  studentname: 'full_name',
  full_name: 'full_name',
  'full name': 'full_name',
  father: 'father_name',
  father_name: 'father_name',
  'father name': 'father_name',
  fathername: 'father_name',
  guardian: 'guardian_phone',
  guardian_phone: 'guardian_phone',
  'guardian phone': 'guardian_phone',
  guardianphone: 'guardian_phone',
  parent_phone: 'guardian_phone',
  'parent phone': 'guardian_phone',
  parentphone: 'guardian_phone',
  adm: 'admission_no',
  admission_no: 'admission_no',
  'admission no': 'admission_no',
  admission_number: 'admission_no',
  'admission number': 'admission_no',
  admissionno: 'admission_no',
  roll: 'roll_no',
  roll_no: 'roll_no',
  'roll no': 'roll_no',
  roll_number: 'roll_no',
  'roll number': 'roll_no',
  rollno: 'roll_no',
  class: 'class_name',
  classroom: 'class_name',
  class_name: 'class_name',
  'class name': 'class_name',
  classname: 'class_name',
  section: 'section',
  bform: 'b_form',
  'b form': 'b_form',
  b_form: 'b_form',
  cnic: 'b_form',
  fee: 'monthly_tuition_override',
  monthly_fee: 'monthly_tuition_override',
  'monthly fee': 'monthly_tuition_override',
  tuition: 'monthly_tuition_override',
  tuition_fee: 'monthly_tuition_override',
  concession: 'discount_category',
  discount: 'discount_category',
  discount_category: 'discount_category',
};

export function canonHeader(h) {
  const t = String(h || '').trim().toLowerCase().replace(/[\s_-]+/g, '_').replace(/_+/g, '_');
  const compact = t.replace(/_/g, '');
  return ALIASES[t] || ALIASES[compact] || t;
}

export function parseNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

// Excel serial (days since 1899-12-30) or a date string -> 'YYYY-MM-DD'.
// Returns null when unparseable. Component rollover (31/02, month 13)
// is an error, never a silent shift to a different real date.
export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v < 20000 || v > 80000) return null; // sanity: ~1954..2119
    const d = new Date(Math.round((v - 25569) * 86400000));
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  const exact = (y, mo, da) => {
    const d = new Date(Date.UTC(y, mo - 1, da));
    const ok =
      !Number.isNaN(d.getTime()) &&
      d.getUTCFullYear() === y &&
      d.getUTCMonth() === mo - 1 &&
      d.getUTCDate() === da;
    return ok ? d.toISOString().slice(0, 10) : null;
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return exact(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/);
  if (m) return exact(+m[3], +m[2], +m[1]); // DD/MM/YYYY
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function workbookFromUpload(file) {
  const buf = file.buffer;
  const name = String(file.originalname || '').toLowerCase();
  // Content sniff: a renamed .exe (or any non-spreadsheet) must be rejected.
  if (name.endsWith('.xlsx')) {
    if (!(buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) {
      const e = new Error('File content is not a valid .xlsx workbook');
      e.status = 400;
      throw e;
    }
  } else {
    if (buf.includes(0)) {
      const e = new Error('File content is not a valid .csv file');
      e.status = 400;
      throw e;
    }
  }
  try {
    return XLSX.read(buf, { type: 'buffer' });
  } catch {
    const e = new Error('Could not parse the uploaded file');
    e.status = 400;
    throw e;
  }
}

// Sheet -> [{rowNum, cells}] where rowNum is the 1-based Excel row number.
function rowsFromSheet(ws) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
  if (!aoa.length) return { headers: [], rows: [] };
  const headers = aoa[0].map(canonHeader);
  const rows = [];
  for (let i = 1; i < aoa.length; i++) {
    const cells = aoa[i];
    const allBlank = cells.every((c) => c === null || c === undefined || String(c).trim() === '');
    if (allBlank) continue;
    rows.push({ rowNum: i + 1, cells });
  }
  return { headers, rows };
}

// Validate all rows. Returns {valid: [...], errors: [...]}.
// valid entries: {rowNum, data} with canonical keys; errors: {row, field, message}.
export function validateRows(type, headers, rows) {
  const spec = SPECS[type];
  const valid = [];
  const errors = [];
  for (const { rowNum, cells } of rows) {
    const data = {};
    const rowErrors = [];
    for (let ci = 0; ci < spec.length; ci++) {
      const col = spec[ci];
      const idx = headers.indexOf(col.key);
      const raw = idx === -1 ? null : cells[idx];
      const blank = raw === null || raw === undefined || String(raw).trim() === '';
      if (col.required && blank) {
        rowErrors.push({ row: rowNum, field: col.key, message: `${col.key} is required` });
        continue;
      }
      if (col.type === 'number') {
        const n = parseNumber(raw);
        if (Number.isNaN(n)) {
          rowErrors.push({ row: rowNum, field: col.key, message: `${col.key} must be a number` });
        } else if (n !== null && n < 0) {
          rowErrors.push({ row: rowNum, field: col.key, message: `${col.key} must be >= 0` });
        } else {
          data[col.key] = n;
        }
      } else if (col.type === 'date') {
        const d = parseDate(raw);
        if (raw !== null && raw !== undefined && String(raw).trim() !== '' && !d) {
          rowErrors.push({ row: rowNum, field: col.key, message: `${col.key} is not a valid date` });
        } else {
          data[col.key] = d;
        }
      } else {
        data[col.key] = blank ? null : String(raw).trim();
      }
    }
    if (rowErrors.length) errors.push(...rowErrors);
    else valid.push({ rowNum, data });
  }
  // In-file duplicate detection: a second row reusing the same match key is
  // an error (DB-side duplicates are handled by the mode at confirm time).
  // Students match on admission_no (their spec has no `phone` column).
  const dupFields =
    type === 'products' ? ['sku', 'barcode'] : type === 'students' ? ['admission_no'] : ['phone'];
  const seen = new Map();
  const stillValid = [];
  for (const v of valid) {
    let dupOf = null;
    let dupField = null;
    for (const f of dupFields) {
      const k = str(v.data[f]);
      if (!k) continue;
      const key = `${f}:${k.toLowerCase()}`;
      if (seen.has(key)) { dupOf = seen.get(key); dupField = f; break; }
      seen.set(key, v.rowNum);
    }
    if (dupOf) {
      errors.push({
        row: v.rowNum,
        field: dupField,
        message: `Duplicate ${dupField} in file (first seen at row ${dupOf})`,
      });
    } else {
      stillValid.push(v);
    }
  }
  return { valid: stillValid, errors };
}

const str = (v) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v, dflt = 0) => (v === null || v === undefined ? dflt : Number(v));

async function runImport(tid, type, validRows, mode, client) {
  let imported = 0;
  let skipped = 0;
  let updated = 0;
  // Per-row isolation: each row runs under a savepoint so one bad row
  // (constraint clash, bad FK) becomes a row error instead of rolling
  // back the whole import.
  const rowErrors = [];
  const beginRow = async () => { await client.query('SAVEPOINT import_row'); };
  const endRow = async (rowNum, err) => {
    if (err) {
      await client.query('ROLLBACK TO SAVEPOINT import_row').catch(() => {});
      await client.query('RELEASE SAVEPOINT import_row').catch(() => {});
      rowErrors.push({ row: rowNum, field: '', message: err.message || 'Row failed to import' });
    } else {
      await client.query('RELEASE SAVEPOINT import_row').catch(() => {});
    }
  };

  if (type === 'products') {
    const ex = await client.query('SELECT id, sku, barcode FROM products WHERE tenant_id = $1', [tid]);
    const bySku = new Map();
    const byBarcode = new Map();
    for (const r of ex.rows) {
      if (r.sku) bySku.set(String(r.sku), r.id);
      if (r.barcode) byBarcode.set(String(r.barcode), r.id);
    }
    const matchId = (d) => {
      const s = str(d.sku);
      if (s && bySku.has(s)) return bySku.get(s);
      const b = str(d.barcode);
      if (b && byBarcode.has(b)) return byBarcode.get(b);
      return null;
    };
    const variantTouched = new Set();
    const upsertVariant = async (pid, data) => {
      const vName = str(data.variant_name)
        || [str(data.size), str(data.color) || str(data.shade)].filter(Boolean).join(' / ');
      if (!vName) return;
      const vStock = num(data.stock_qty, 0);
      const ex = await client.query(
        'SELECT id FROM product_variants WHERE tenant_id = $1 AND product_id = $2 AND variant_name = $3',
        [tid, pid, vName]
      );
      if (ex.rows[0]) {
        await client.query(
          'UPDATE product_variants SET stock_qty = $1, price = $2, barcode = COALESCE($3, barcode) WHERE tenant_id = $4 AND id = $5',
          [vStock, num(data.sale_price) || null, str(data.barcode), tid, ex.rows[0].id]
        );
      } else {
        await client.query(
          'INSERT INTO product_variants (tenant_id, product_id, variant_name, price, stock_qty, barcode) VALUES ($1, $2, $3, $4, $5, $6)',
          [tid, pid, vName, num(data.sale_price) || null, vStock, str(data.barcode)]
        );
      }
      variantTouched.add(pid);
    };
    const byName = new Map();
    for (const { rowNum, data } of validRows) {
      await beginRow();
      let rowErr = null;
      try {
      const hasVariant = !!(str(data.variant_name) || str(data.size) || str(data.color) || str(data.shade));
      let existing = matchId(data);
      if (!existing && hasVariant) {
        const nk = str(data.name).toLowerCase();
        if (byName.has(nk)) existing = byName.get(nk);
        else {
          const nr = await client.query('SELECT id FROM products WHERE tenant_id = $1 AND lower(name) = $2 LIMIT 1', [tid, nk]);
          if (nr.rows[0]) { existing = nr.rows[0].id; byName.set(nk, existing); }
        }
      }
      if (existing) {
        if (hasVariant) {
          await upsertVariant(existing, data);
          updated++;
          continue;
        }
        if (mode === 'skip') { skipped++; continue; }
        // mode=update: prices/stock/category only; never blank the name.
        const sets = [];
        const vals = [];
        const set = (col, v) => { sets.push(`${col} = $${vals.length + 1}`); vals.push(v); };
        if (data.cost_price !== null) set('purchase_rate', data.cost_price);
        if (data.sale_price !== null) set('sale_rate', data.sale_price);
        if (data.tax_rate !== null) set('tax_rate', data.tax_rate);
        if (data.stock_qty !== null) set('stock_qty', data.stock_qty);
        if (data.low_stock_alert !== null) set('min_stock', data.low_stock_alert);
        if (data.category !== null) set('category', data.category);
        if (data.generic_name !== null) set('generic_name', data.generic_name);
        if (data.company !== null) set('company', data.company);
        if (data.brand !== null) set('brand', data.brand);
        if (data.rack_location !== null) set('rack_location', data.rack_location);
        if (data.carton_qty !== null) set('carton_qty', data.carton_qty);
        if (data.trade_price !== null) set('trade_price', data.trade_price);
        if (data.mrp !== null) set('mrp', data.mrp);
        if (data.batch_no !== null) set('batch_no', data.batch_no);
        if (data.expiry_date !== null) set('expiry_date', data.expiry_date);
        if (sets.length) {
          vals.push(tid, existing);
          await client.query(
            `UPDATE products SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`,
            vals
          );
        }
        if (data.expiry_date || data.batch_no) await upsertImportBatch(client, tid, existing, data);
        updated++;
        continue;
      }
      const ir = await client.query(
        `INSERT INTO products (tenant_id, name, sku, barcode, category, purchase_rate, sale_rate, tax_rate,
                              stock_qty, min_stock, generic_name, company, brand, rack_location, carton_qty, trade_price, mrp, batch_no, expiry_date, pack, track_serial, warranty_months, is_active, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,true,$23) RETURNING id`,
        [
          tid, str(data.name), str(data.sku), str(data.barcode), str(data.category),
          num(data.cost_price), num(data.sale_price), num(data.tax_rate),
          num(data.stock_qty), num(data.low_stock_alert, 0),
          str(data.generic_name), str(data.company), str(data.brand), str(data.rack_location),
          num(data.carton_qty, 1), num(data.trade_price) || num(data.cost_price),
          num(data.mrp) || num(data.sale_price), str(data.batch_no), data.expiry_date || null,
          str(data.pack) || 'all', ['yes', 'true', '1'].includes(String(data.track_serial || '').trim().toLowerCase()), num(data.warranty_months, 0),
          nowIso(),
        ]
      );
      const pid = ir.rows[0].id;
      byName.set(str(data.name).toLowerCase(), pid);
      if (hasVariant) await upsertVariant(pid, data);
      if (str(data.sku)) bySku.set(str(data.sku), pid);
      if (str(data.barcode)) byBarcode.set(str(data.barcode), pid);
      if (data.expiry_date || data.batch_no) await upsertImportBatch(client, tid, pid, data);
      imported++;
      } catch (err) { rowErr = err; } finally { await endRow(rowNum, rowErr); }
    }
    for (const pid of variantTouched) {
      await client.query(
        `UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE tenant_id = $1 AND product_id = $2), 0)
         WHERE tenant_id = $1 AND id = $2`,
        [tid, pid]
      );
    }
  } else if (type === 'students') {
    const clsRes = await client.query('SELECT id, name, section FROM classrooms WHERE tenant_id = $1', [tid]);
    const classMap = new Map();
    for (const c of clsRes.rows) {
      const k1 = `${(c.name || '').trim().toLowerCase()}_${(c.section || '').trim().toLowerCase()}`;
      const k2 = (c.name || '').trim().toLowerCase();
      classMap.set(k1, c.id);
      if (!classMap.has(k2)) classMap.set(k2, c.id);
    }
    const defaultClassId = clsRes.rows[0]?.id || null;

    const exStds = await client.query('SELECT id, admission_no, guardian_phone, full_name FROM students WHERE tenant_id = $1', [tid]);
    const byAdm = new Map();
    const byNamePhone = new Map();
    for (const s of exStds.rows) {
      if (s.admission_no) byAdm.set(String(s.admission_no).trim().toLowerCase(), s.id);
      if (s.guardian_phone && s.full_name) {
        byNamePhone.set(`${s.full_name.trim().toLowerCase()}_${s.guardian_phone.trim()}`, s.id);
      }
    }

    for (const { rowNum, data } of validRows) {
      await beginRow();
      let rowErr = null;
      try {
      const adm = str(data.admission_no);
      const name = str(data.full_name);
      const phone = str(data.guardian_phone);
      const keyAdm = adm ? adm.toLowerCase() : null;
      const keyNP = (name && phone) ? `${name.toLowerCase()}_${phone}` : null;
      const existing = (keyAdm && byAdm.get(keyAdm)) || (keyNP && byNamePhone.get(keyNP)) || null;

      if (existing) {
        if (mode === 'skip') {
          skipped++;
          continue;
        }
        await client.query(
          `UPDATE students
           SET father_name = COALESCE($1, father_name),
               guardian_phone = COALESCE($2, guardian_phone),
               roll_no = COALESCE($3, roll_no),
               dob = COALESCE($4, dob),
               gender = COALESCE($5, gender),
               b_form = COALESCE($6, b_form),
               address = COALESCE($7, address),
               discount_category = COALESCE($8, discount_category),
               discount_pct = COALESCE($9, discount_pct),
               monthly_tuition_override = COALESCE($10, monthly_tuition_override)
           WHERE tenant_id = $11 AND id = $12`,
          [
            // Blank cells stay NULL so COALESCE keeps the stored value —
            // a blank gender/category/fee must never reset it to a default.
            str(data.father_name), phone, str(data.roll_no), data.dob || null,
            str(data.gender), str(data.b_form), str(data.address),
            str(data.discount_category),
            data.discount_pct === null || data.discount_pct === undefined ? null : Number(data.discount_pct),
            data.monthly_tuition_override === null || data.monthly_tuition_override === undefined
              ? null
              : Number(data.monthly_tuition_override),
            tid, existing
          ]
        );
        updated++;
        continue;
      }

      let targetClassId = defaultClassId;
      if (data.class_name) {
        const cName = str(data.class_name).toLowerCase();
        const cSec = str(data.section || 'A').toLowerCase();
        targetClassId = classMap.get(`${cName}_${cSec}`) || classMap.get(cName) || defaultClassId;
      }

      if (!targetClassId) {
        const newClass = await client.query(
          `INSERT INTO classrooms (tenant_id, name, section, grade_level, monthly_tuition_fee, capacity)
           VALUES ($1, $2, 'A', 'Primary', 2000, 40) RETURNING id`,
          [tid, str(data.class_name) || 'Class 1']
        );
        targetClassId = newClass.rows[0].id;
        classMap.set((str(data.class_name) || 'Class 1').toLowerCase(), targetClassId);
      }

      // Generated admission numbers must not collide with existing ones
      // (a clash would fail the row on the unique constraint).
      let finalAdm = adm;
      if (!finalAdm) {
        do {
          finalAdm = `ADM-${new Date().getFullYear()}-${String(Math.floor(100000 + Math.random() * 900000))}`;
        } while (byAdm.has(finalAdm.toLowerCase()));
      }

      const insRes = await client.query(
        `INSERT INTO students (
          tenant_id, classroom_id, admission_no, roll_no, full_name, full_name_ur,
          father_name, guardian_phone, whatsapp, b_form, dob, gender,
          address, admission_date, status, discount_category, discount_pct, monthly_tuition_override
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'Active', $15, $16, $17
        ) RETURNING id`,
        [
          tid, targetClassId, finalAdm, str(data.roll_no), name, str(data.full_name_ur) || null,
          str(data.father_name), phone, str(data.whatsapp) || phone, str(data.b_form),
          data.dob || null, str(data.gender) || 'Male', str(data.address),
          nowIso().slice(0, 10), str(data.discount_category) || 'None',
          num(data.discount_pct, 0), num(data.monthly_tuition_override)
        ]
      );
      const newStdId = insRes.rows[0].id;
      byAdm.set(finalAdm.toLowerCase(), newStdId);
      if (keyNP) byNamePhone.set(keyNP, newStdId);
      imported++;
      } catch (err) { rowErr = err; } finally { await endRow(rowNum, rowErr); }
    }
  } else {
    const table = type === 'customers' ? 'customers' : 'suppliers';
    const ex = await client.query(`SELECT id, phone FROM ${table} WHERE tenant_id = $1 AND phone IS NOT NULL`, [tid]);
    const byPhone = new Map();
    for (const r of ex.rows) if (r.phone) byPhone.set(String(r.phone), r.id);
    for (const { rowNum, data } of validRows) {
      await beginRow();
      let rowErr = null;
      try {
      const phone = str(data.phone);
      const existing = phone ? byPhone.get(phone) || null : null;
      if (existing) {
        if (mode === 'skip') { skipped++; continue; }
        if (type === 'customers') {
          const sets = [];
          const vals = [];
          if (data.credit_limit !== null) { sets.push(`credit_limit = $${vals.length + 1}`); vals.push(data.credit_limit); }
          if (data.address !== null) { sets.push(`address = $${vals.length + 1}`); vals.push(data.address); }
          if (sets.length) {
            vals.push(tid, existing);
            await client.query(
              `UPDATE customers SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`,
              vals
            );
          }
        } else {
          if (data.address !== null) {
            await client.query('UPDATE suppliers SET address = $1 WHERE tenant_id = $2 AND id = $3', [data.address, tid, existing]);
          }
        }
        updated++;
        continue;
      }
      const bal = num(data.opening_balance);
      let newId;
      if (type === 'customers') {
        const ir = await client.query(
          `INSERT INTO customers (tenant_id, name, phone, address, credit_limit, balance, loyalty_points, is_active, created_at)
           VALUES ($1,$2,$3,$4,$5,0,0,true,$6) RETURNING id`,
          [tid, str(data.name), phone, str(data.address), num(data.credit_limit), nowIso()]
        );
        newId = ir.rows[0].id;
        if (bal > 0) {
          await client.query(
            `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at)
             VALUES ($1,$2,$3,'OPENING',$4,0,'Opening balance (import)',$5)`,
            [tid, newId, todayKey(), bal, nowIso()]
          );
          await client.query('UPDATE customers SET balance = balance + $1 WHERE tenant_id = $2 AND id = $3', [bal, tid, newId]);
        }
      } else {
        const ir = await client.query(
          `INSERT INTO suppliers (tenant_id, name, phone, address, balance, is_active, created_at)
           VALUES ($1,$2,$3,$4,$5,true,$6) RETURNING id`,
          [tid, str(data.name), phone, str(data.address), bal, nowIso()]
        );
        newId = ir.rows[0].id;
        // No supplier_payments row for the opening balance: payments
        // record money PAID (they reduce balance), so an opening row
        // would read as paid while the balance is still owed. The
        // balance column carries the opening amount (import is audited).
      }
      if (phone) byPhone.set(phone, newId);
      imported++;
      } catch (err) { rowErr = err; } finally { await endRow(rowNum, rowErr); }
    }
  }
  return { imported, skipped, updated, rowErrors };
}

// Import batch row for perishable stock with a given expiry date and batch number.
async function upsertImportBatch(client, tid, productId, data) {
  const batchNo = str(data.batch_no) || 'IMPORT';
  const br = await client.query(
    `SELECT id, qty FROM product_batches WHERE tenant_id = $1 AND product_id = $2 AND batch_no = $3`,
    [tid, productId, batchNo]
  );
  const qty = num(data.stock_qty);
  if (br.rows[0]) {
    // The file's stock_qty is absolute (the product update sets it, not
    // adds), so the batch qty is set to match — accumulating would
    // double-count batch stock on every re-import.
    await client.query(
      'UPDATE product_batches SET expiry_date = COALESCE($1, expiry_date), qty = $2 WHERE id = $3',
      [data.expiry_date, qty, br.rows[0].id]
    );
  } else {
    await client.query(
      `INSERT INTO product_batches (tenant_id, product_id, batch_no, expiry_date, qty, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [tid, productId, batchNo, data.expiry_date, qty, nowIso()]
    );
  }
}

const TYPES = ['products', 'customers', 'suppliers', 'students'];

// GET /api/import/:type/template — real .xlsx with header + 2 example rows.
router.get('/:type/template', async (req, res) => {
  const type = req.params.type;
  if (!TYPES.includes(type)) return res.status(404).json({ error: 'Unknown import type' });
  const aoa = [SPECS[type].map((c) => c.key)];
  const isPharma = req.query.pack === 'pharmacy' || req.query.template === 'medicine';
  const examples = {
    products: isPharma ? [
      ['Panadol 500mg Tab', 'Paracetamol', 'GSK', 'GSK Consumer', 'Pain Relief', 'Rack A-1', 'SKU-MED-101', '89010001001', 'B7841', '2028-06-30', 20, 450, 480, 500, 500, 0, 50, 5],
      ['Augmentin 625mg Tab', 'Amoxicillin + Clavulanic Acid', 'GSK', 'GSK Pharma', 'Antibiotics', 'Rack B-2', 'SKU-MED-102', '89010001002', 'AG992', '2027-11-30', 10, 280, 310, 340, 340, 0, 30, 3],
      ['Brufen 400mg Tab', 'Ibuprofen', 'Abbott', 'Abbott Healthcare', 'Anti-inflammatory', 'Rack C-1', 'SKU-MED-103', '89010001003', 'BF512', '2028-01-31', 30, 180, 200, 220, 220, 0, 40, 5],
      ['Arinac Forte Tab', 'Ibuprofen + Pseudoephedrine', 'Abbott', 'Abbott Healthcare', 'Cold & Flu', 'Rack A-2', 'SKU-MED-104', '89010001004', 'AR301', '2027-08-31', 20, 220, 250, 275, 275, 0, 25, 4],
    ] : [
      ['Panadol 500mg Tab', 'Paracetamol', 'GSK', 'GSK Consumer', 'Pharmacy', 'Rack A-1', 'SKU-MED-101', '89010001001', 'B7841', '2028-06-30', 20, 450, 480, 500, 500, 0, 50, 5],
      ['Basmati Rice 5kg', '', 'Guard Rice', 'Guard', 'Grocery', 'Aisle 3', 'SKU-1001', '8900000001001', 'LOT-99', '2027-06-30', 1, 1450, 1500, 1600, 1600, 0, 50, 5],
      ['Cooking Oil 1L', '', 'Dalda Foods', 'Dalda', 'Grocery', 'Aisle 1', 'SKU-1002', '8900000001002', 'LOT-12', '', 12, 480, 520, 550, 550, 0, 100, 10],
    ],
    customers: [
      ['Ahmed Khan', '03001234567', 'Main Bazaar, Quetta', 5000, 20000],
      ['Sara Ahmed', '03007654321', 'Satellite Town', 0, 10000],
    ],
    suppliers: [
      ['Al-Noor Traders', '03009876543', 'Jinnah Road, Quetta', 25000],
      ['Fresh Dairy Co', '03001112233', 'Brewery Road', 0],
    ],
    students: [
      ['Muhammad Ali', 'Muhammad Aslam', '03001234567', 'ADM-2026-0001', '1', 'Class 1', 'A', '2016-04-15', 'Male', '54400-1234567-1', 'Satellite Town, Quetta', 'None', 0, 3000],
      ['Fatima Zahra', 'Tariq Mehmood', '03007654321', 'ADM-2026-0002', '2', 'Class 1', 'A', '2016-08-20', 'Female', '54400-7654321-2', 'Jinnah Town, Quetta', 'Sibling', 20, 2400],
    ],
  };
  for (const r of examples[type] || []) aoa.push(r);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = SPECS[type].map((c) => ({ wch: Math.max(c.key.length + 4, 18) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, type);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="shopigo-${type}-${isPharma ? 'pharmacy-' : ''}template.xlsx"`);
  res.send(buf);
});

// GET /api/import/:type/export — Export products/medicines, customers, suppliers, or students to .xlsx or .csv
// Bulk PII (customer/student phones, B-forms) leaves only for admin/manager.
router.get('/:type/export', requireRole('admin', 'manager'), async (req, res) => {
  const type = req.params.type;
  const tid = req.user.tenantId;
  const format = String(req.query.format || 'xlsx').toLowerCase();

  if (type === 'products') {
    const r = await query(
      `SELECT p.id, p.name, p.generic_name, p.company, p.brand, p.category, p.rack_location,
              p.sku, p.barcode, p.batch_no, p.expiry_date, p.carton_qty, p.purchase_rate,
              p.trade_price, p.sale_rate, p.mrp, p.tax_rate, p.stock_qty, p.min_stock
       FROM products p WHERE p.tenant_id = $1 AND p.is_active = true ORDER BY p.name`,
      [tid]
    );

    const headers = [
      'Product / Medicine Name', 'Generic Salt / Formula', 'Company / Manufacturer',
      'Brand', 'Category', 'Rack / Location', 'SKU', 'Barcode', 'Batch No',
      'Expiry Date', 'Pack Size (Carton Qty)', 'Cost Price', 'Trade Price (TP)',
      'Sale Price', 'MRP', 'Tax Rate %', 'Stock Qty', 'Low Stock Alert'
    ];

    const rows = [headers];
    for (const p of r.rows) {
      rows.push([
        p.name || '',
        p.generic_name || '',
        p.company || '',
        p.brand || '',
        p.category || '',
        p.rack_location || '',
        p.sku || '',
        p.barcode || '',
        p.batch_no || '',
        p.expiry_date ? String(p.expiry_date).slice(0, 10) : '',
        Number(p.carton_qty) || 1,
        Number(p.purchase_rate) || 0,
        Number(p.trade_price) || 0,
        Number(p.sale_rate) || 0,
        Number(p.mrp) || 0,
        Number(p.tax_rate) || 0,
        Number(p.stock_qty) || 0,
        Number(p.min_stock) || 0,
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 3, 16) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="shopigo-medicines-products-export.csv"');
      return res.send('\uFEFF' + csv);
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="shopigo-medicines-products-export.xlsx"');
    return res.send(buf);
  }

  if (type === 'customers') {
    const r = await query(
      `SELECT name, phone, address, balance, credit_limit, loyalty_points FROM customers WHERE tenant_id = $1 AND is_active = true ORDER BY name`,
      [tid]
    );
    const headers = ['Customer Name', 'Phone', 'Address', 'Balance', 'Credit Limit', 'Loyalty Points'];
    const rows = [headers];
    for (const c of r.rows) {
      rows.push([c.name || '', c.phone || '', c.address || '', Number(c.balance) || 0, Number(c.credit_limit) || 0, Number(c.loyalty_points) || 0]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="shopigo-customers-export.csv"');
      return res.send('\uFEFF' + csv);
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="shopigo-customers-export.xlsx"');
    return res.send(buf);
  }

  if (type === 'suppliers') {
    const r = await query(
      `SELECT name, phone, address, balance FROM suppliers WHERE tenant_id = $1 AND is_active = true ORDER BY name`,
      [tid]
    );
    const headers = ['Supplier Name', 'Phone', 'Address', 'Balance'];
    const rows = [headers];
    for (const s of r.rows) {
      rows.push([s.name || '', s.phone || '', s.address || '', Number(s.balance) || 0]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Suppliers');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="shopigo-suppliers-export.csv"');
      return res.send('\uFEFF' + csv);
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="shopigo-suppliers-export.xlsx"');
    return res.send(buf);
  }

  if (type === 'students') {
    const r = await query(
      `SELECT s.*, c.name as class_name, c.section as class_section
       FROM students s
       LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = s.tenant_id
       WHERE s.tenant_id = $1
       ORDER BY s.classroom_id, s.roll_no, s.admission_no`,
      [tid]
    );
    const headers = [
      'Admission No', 'Roll No', 'Full Name', 'Father Name', 'Class Name', 'Section',
      'Phone', 'WhatsApp', 'B-Form / CNIC', 'Date of Birth', 'Gender', 'Status',
      'Fee Category', 'Monthly Tuition Fee', 'Address'
    ];
    const rows = [headers];
    for (const s of r.rows) {
      rows.push([
        s.admission_no || '',
        s.roll_no || '',
        s.full_name || '',
        s.father_name || '',
        s.class_name || 'Unassigned',
        s.class_section || '',
        s.guardian_phone || '',
        s.whatsapp || '',
        s.b_form || '',
        s.dob ? String(s.dob).slice(0, 10) : '',
        s.gender || 'Male',
        s.status || 'Active',
        s.discount_category || 'None',
        Number(s.monthly_tuition_override || s.monthly_tuition_fee || 0),
        s.address || '',
      ]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 3, 16) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');

    if (format === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="school-students-directory.csv"');
      return res.send('\uFEFF' + csv);
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="school-students-directory.xlsx"');
    return res.send(buf);
  }

  res.status(404).json({ error: 'Unknown export type' });
});

// POST /api/import/:type — multipart file + ?mode=skip|update&dry_run=1.
// dry_run=1 -> validate only, no writes (powers the preview).
// The real import additionally requires the admin role.
router.post('/:type', async (req, res) => {
  const type = req.params.type;
  if (!TYPES.includes(type)) return res.status(404).json({ error: 'Unknown import type' });
  const mode = req.query.mode === 'update' ? 'update' : 'skip';
  const dryRun = req.query.dry_run === '1' || req.query.dry_run === 'true';
  const tid = req.user.tenantId;

  if (!dryRun) {
    const role = String(req.user.role || '').toLowerCase();
    if (role !== 'admin' && role !== 'owner') {
      return res.status(403).json({ error: 'Only an admin can confirm an import' });
    }
  }

  try {
    await uploadOne(req, res);
  } catch (err) {
    return res.status(400).json({ error: uploadErrorMessage(err) });
  }
  if (!req.file) return res.status(400).json({ error: 'No file uploaded (field: file)' });

  let wb;
  try {
    wb = workbookFromUpload(req.file);
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return res.status(400).json({ error: 'The file has no sheets' });
  const { headers, rows } = rowsFromSheet(wb.Sheets[sheetName]);
  if (!rows.length) {
    return res.status(400).json({ error: 'The file has no data rows' });
  }
  // Required columns must be present (aliases accepted).
  const missing = SPECS[type].filter((c) => c.required && !headers.includes(c.key)).map((c) => c.key);
  if (missing.length) {
    return res.status(400).json({ error: `Missing required column(s): ${missing.join(', ')}` });
  }

  const { valid, errors } = validateRows(type, headers, rows);
  const total = rows.length;

  if (dryRun) {
    // Group errors per row so the UI can badge rows in the preview table.
    const errorsByRow = new Map();
    for (const e of errors) {
      if (!errorsByRow.has(e.row)) errorsByRow.set(e.row, []);
      errorsByRow.get(e.row).push({ field: e.field, message: e.message });
    }
    const validByRow = new Map(valid.map((v) => [v.rowNum, v.data]));
    const preview = rows.slice(0, 20).map(({ rowNum, cells }) => {
      const rowErrors = errorsByRow.get(rowNum) || [];
      const raw = {};
      headers.forEach((h, i) => { raw[h] = cells[i] === null || cells[i] === undefined ? '' : cells[i]; });
      return { row: rowNum, ok: rowErrors.length === 0, errors: rowErrors, data: validByRow.get(rowNum) || raw };
    });
    return res.json({
      dry_run: true,
      total,
      ok: valid.length,
      error_count: errors.length,
      errors: errors.slice(0, 200),
      preview,
    });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { imported, skipped, updated, rowErrors } = await runImport(tid, type, valid, mode, client);
    await client.query('COMMIT');
    const allErrors = [...errors, ...(rowErrors || [])];
    try {
      await logAudit(req.user.id, 'import.confirm', type, null, { mode, imported, skipped, updated, errors: allErrors.length }, tid);
    } catch {}
    res.json({ imported, skipped, updated, errors: allErrors, total });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
  }
});

// Awaitable multer wrapper so size/type rejections surface as clean 400s
// inside the route instead of hitting the central 500 handler.
function uploadOne(req, res) {
  return new Promise((resolve, reject) => {
    upload.single('file')(req, res, (err) => (err ? reject(err) : resolve()));
  });
}

function uploadErrorMessage(err) {
  if (err && err.code === 'LIMIT_FILE_SIZE') return 'File too large — maximum 5 MB';
  if (err && /only \.xlsx and \.csv/i.test(err.message || '')) return err.message;
  return 'File upload failed';
}

export default router;
