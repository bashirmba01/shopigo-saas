// Database layer: PostgreSQL via `pg` Pool.
//
// Exports:
//   query(text, params) -> Promise<{rows, rowCount}>   (pooled query)
//   getClient()         -> Promise<pg Client>          (for transactions;
//                            caller does BEGIN/COMMIT/ROLLBACK + release())
//   initSchema()        -> Promise<void>               (idempotent DDL)
//   nowIso()            -> string                      (UTC ISO timestamp)
import pg from 'pg';

const { Pool, types } = pg;

// node-postgres returns NUMERIC as string by default; the old SQLite layer
// returned JS numbers, so parse NUMERIC -> float to keep the API contract.
types.setTypeParser(types.builtins.NUMERIC, (v) => (v === null ? null : parseFloat(v)));

const DATABASE_URL = process.env.DATABASE_URL;

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX) || 10,
});

pool.on('error', (err) => {
  console.error('Unexpected pg pool error:', err && err.message ? err.message : err);
});

export async function query(text, params) {
  if (!DATABASE_URL) {
    throw new Error('DATABASE_URL is not set — cannot query PostgreSQL');
  }
  return pool.query(text, params);
}

export async function getClient() {
  if (!DATABASE_URL) {
    throw new Error('DATABASE_URL is not set — cannot connect to PostgreSQL');
  }
  return pool.connect();
}

export function nowIso() {
  return new Date().toISOString();
}

// Convert a pg BOOLEAN (true/false) to the 1/0 the old API returned.
export function b01(v) {
  return v ? 1 : 0;
}

// Shallow: convert every boolean value in a row object to 1/0 so the JSON
// API contract matches the old SQLite backend.
export function flags01(row) {
  if (!row || typeof row !== 'object') return row;
  const out = Array.isArray(row) ? [] : {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  return out;
}

export async function initSchema() {
  if (!DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env and set DATABASE_URL, e.g.\n' +
      '  DATABASE_URL=postgres://postgres:postgres@localhost:5432/shopigo'
    );
  }

  await query(`
    -- ===== Platform / tenancy tables =====
    CREATE TABLE IF NOT EXISTS tenants (
      id SERIAL PRIMARY KEY,
      business_name TEXT NOT NULL,
      business_type TEXT,
      pack TEXT,
      contact TEXT,
      status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','suspended')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS branches (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT,
      phone TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_branches_tenant ON branches(tenant_id);

    CREATE TABLE IF NOT EXISTS plans (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      price_monthly NUMERIC(12,2) NOT NULL DEFAULT 0,
      max_branches INTEGER,
      max_users INTEGER,
      features JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER UNIQUE NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      plan_id INTEGER REFERENCES plans(id),
      starts_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'trial',
      trial_ends_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS platform_users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS billing_requests (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
      months INTEGER,
      ref TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_billing_requests_tenant ON billing_requests(tenant_id);

    -- ===== Business tables (all tenant-scoped) =====
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id),
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'cashier',
      pin_hash TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_ur TEXT,
      sku TEXT,
      barcode TEXT,
      category TEXT,
      unit TEXT DEFAULT 'pcs',
      purchase_rate NUMERIC(12,2) DEFAULT 0,
      sale_rate NUMERIC(12,2) NOT NULL,
      mrp NUMERIC(12,2),
      stock_qty NUMERIC(12,2) DEFAULT 0,
      min_stock NUMERIC(12,2) DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, sku),
      UNIQUE(tenant_id, barcode)
    );
    CREATE INDEX IF NOT EXISTS idx_products_tenant ON products(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    -- Schema evolution: tables created by older builds may miss columns that
    -- later CREATE TABLE IF NOT EXISTS blocks declare. Backfill idempotently.
    ALTER TABLE products ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS generic_name TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS batch_no TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS expiry_date TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS rack_location TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS pack TEXT DEFAULT 'all';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS attributes JSONB;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS track_serial BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS warranty_months INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS is_service BOOLEAN NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS imei_serials (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
      serial_no TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_stock',
      warranty_months INTEGER NOT NULL DEFAULT 0,
      warehouse_id TEXT,
      invoice_no TEXT,
      customer_name TEXT,
      sold_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, serial_no)
    );
    CREATE INDEX IF NOT EXISTS idx_imei_serials_tenant ON imei_serials(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_imei_serials_product ON imei_serials(product_id);

    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_ur TEXT,
      icon TEXT DEFAULT '📦',
      pack TEXT NOT NULL DEFAULT 'all',
      sort_order INTEGER DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_categories_tenant ON categories(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_categories_pack ON categories(pack);

    CREATE TABLE IF NOT EXISTS product_variants (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_name TEXT NOT NULL,
      price NUMERIC(12,2),
      stock_qty NUMERIC(12,2) DEFAULT 0
    );
    ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS barcode TEXT;
    -- Per-variant wholesale price (wholesale/distributor tiers price variants
    -- from this, falling back to products.wholesale_rate).
    ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS wholesale_price NUMERIC(12,2);
    -- Product-level tier pricing (mirrors the POS tier model): wholesale and
    -- distributor rates, plus the qty at which the 'auto' tier switches to
    -- wholesale. products.stock_qty for variant products is maintained as
    -- SUM(product_variants.stock_qty) by the sale/void/product flows.
    ALTER TABLE products ADD COLUMN IF NOT EXISTS wholesale_rate NUMERIC(12,2);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS distributor_rate NUMERIC(12,2);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS wholesale_min_qty NUMERIC(12,2) DEFAULT 0;
    CREATE INDEX IF NOT EXISTS idx_product_variants_tenant ON product_variants(tenant_id);

    CREATE TABLE IF NOT EXISTS sales (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id),
      invoice_no TEXT NOT NULL,
      cashier_id INTEGER REFERENCES users(id),
      customer_id INTEGER,
      customer_name TEXT DEFAULT 'Walk-in',
      table_id INTEGER,
      room_id INTEGER,
      subtotal NUMERIC(12,2),
      discount NUMERIC(12,2) DEFAULT 0,
      tax NUMERIC(12,2) DEFAULT 0,
      total NUMERIC(12,2),
      payment_method TEXT,
      tendered NUMERIC(12,2),
      change NUMERIC(12,2),
      voided BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, invoice_no)
    );
    CREATE INDEX IF NOT EXISTS idx_sales_tenant ON sales(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_amount NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS due_date TEXT;
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS loyalty_discount NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS loyalty_points_redeemed NUMERIC(12,2) DEFAULT 0;


    CREATE TABLE IF NOT EXISTS sale_items (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      variant_id INTEGER REFERENCES product_variants(id),
      qty NUMERIC(12,2) NOT NULL,
      rate NUMERIC(12,2) NOT NULL,
      total NUMERIC(12,2) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sale_items_tenant ON sale_items(tenant_id);

    -- Round-7 money fixes: tender breakdown per sale (split payments),
    -- unit multipliers + serial numbers on sale lines, khata payment method.
    CREATE TABLE IF NOT EXISTS sale_payments (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      method TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_sale_payments_tenant ON sale_payments(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON sale_payments(sale_id);
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS unit_multiplier NUMERIC(12,2) NOT NULL DEFAULT 1;
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS serial_no TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_sale_items_tenant_serial
      ON sale_items(tenant_id, serial_no) WHERE serial_no IS NOT NULL AND serial_no <> '';
    -- Backfill tender rows for pre-existing sales (idempotent).
    INSERT INTO sale_payments (tenant_id, sale_id, method, amount, created_at)
    SELECT s.tenant_id, s.id,
           CASE WHEN s.payment_method = 'credit' THEN 'credit' ELSE COALESCE(s.payment_method, 'cash') END,
           CASE WHEN s.payment_method = 'credit' THEN COALESCE(s.total, 0) ELSE COALESCE(s.paid_amount, s.total, 0) END,
           s.created_at
    FROM sales s
    WHERE NOT EXISTS (SELECT 1 FROM sale_payments sp WHERE sp.sale_id = s.id)
      AND COALESCE(s.paid_amount, s.total, 0) > 0;

    -- Sales returns (backend parity with the SaaS fallback): sales.total
    -- stays gross; refunds accumulate in sales.returned_total and each
    -- return is a credit-note row in sales_returns. sale_items tracks
    -- per-line returned_qty so partial returns can never over-return.
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned_total NUMERIC(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS return_status TEXT;
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS returned_qty NUMERIC(12,2) NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS sales_returns (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      return_no TEXT NOT NULL,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      invoice_no TEXT,
      customer_id INTEGER,
      customer_name TEXT,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      refund_total NUMERIC(12,2) NOT NULL DEFAULT 0,
      khata_part NUMERIC(12,2) NOT NULL DEFAULT 0,
      cash_part NUMERIC(12,2) NOT NULL DEFAULT 0,
      loyalty_deducted NUMERIC(12,2) NOT NULL DEFAULT 0,
      loyalty_restored NUMERIC(12,2) NOT NULL DEFAULT 0,
      refund_method TEXT NOT NULL DEFAULT 'cash',
      reason TEXT,
      return_uuid TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_sales_returns_tenant ON sales_returns(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_sales_returns_sale ON sales_returns(sale_id);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_returns_tenant_uuid
      ON sales_returns(tenant_id, return_uuid) WHERE return_uuid IS NOT NULL AND return_uuid <> '';

    CREATE TABLE IF NOT EXISTS settings (
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value TEXT,
      PRIMARY KEY (tenant_id, key)
    );
    CREATE INDEX IF NOT EXISTS idx_settings_tenant ON settings(tenant_id);

    CREATE TABLE IF NOT EXISTS suppliers (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      balance NUMERIC(12,2) DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_suppliers_tenant ON suppliers(tenant_id);

    CREATE TABLE IF NOT EXISTS supplier_payments (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
      amount NUMERIC(12,2) NOT NULL,
      date TEXT,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_payments_tenant ON supplier_payments(tenant_id);

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      po_no TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','partial','received')),
      expected_date TEXT,
      subtotal NUMERIC(12,2) DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, po_no)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_orders_tenant ON purchase_orders(tenant_id);

    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id),
      qty NUMERIC(12,2) NOT NULL,
      rate NUMERIC(12,2) NOT NULL,
      received_qty NUMERIC(12,2) DEFAULT 0,
      total NUMERIC(12,2)
    );
    CREATE INDEX IF NOT EXISTS idx_purchase_order_items_tenant ON purchase_order_items(tenant_id);

    CREATE TABLE IF NOT EXISTS grn (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
      grn_no TEXT NOT NULL,
      received_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, grn_no)
    );
    CREATE INDEX IF NOT EXISTS idx_grn_tenant ON grn(tenant_id);

    CREATE TABLE IF NOT EXISTS grn_items (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      grn_id INTEGER NOT NULL REFERENCES grn(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id),
      qty NUMERIC(12,2) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_grn_items_tenant ON grn_items(tenant_id);

    CREATE TABLE IF NOT EXISTS customers (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      credit_limit NUMERIC(12,2) DEFAULT 0,
      balance NUMERIC(12,2) DEFAULT 0,
      loyalty_points NUMERIC(12,2) DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_customers_tenant ON customers(tenant_id);
    -- Customer price tier: retail | wholesale | distributor (drives tier
    -- pricing when a sale does not carry an explicit price_tier).
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS price_tier TEXT DEFAULT 'retail';

    CREATE TABLE IF NOT EXISTS customer_ledger (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      date TEXT,
      ref TEXT,
      debit NUMERIC(12,2) DEFAULT 0,
      credit NUMERIC(12,2) DEFAULT 0,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_customer_ledger_tenant ON customer_ledger(tenant_id);
    ALTER TABLE customer_ledger ADD COLUMN IF NOT EXISTS method TEXT;
    ALTER TABLE customer_ledger ADD COLUMN IF NOT EXISTS proof_url TEXT;
    ALTER TABLE customer_ledger ADD COLUMN IF NOT EXISTS proof_type TEXT;

    CREATE TABLE IF NOT EXISTS employees (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id),
      name TEXT NOT NULL,
      role TEXT,
      branch TEXT,
      phone TEXT,
      salary NUMERIC(12,2) DEFAULT 0,
      pin_hash TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_employees_tenant ON employees(tenant_id);

    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT,
      UNIQUE(tenant_id, employee_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_attendance_tenant ON attendance(tenant_id);

    CREATE TABLE IF NOT EXISTS payroll (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      month TEXT NOT NULL,
      basic NUMERIC(12,2),
      deductions NUMERIC(12,2) DEFAULT 0,
      net NUMERIC(12,2),
      paid BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_payroll_tenant ON payroll(tenant_id);

    CREATE TABLE IF NOT EXISTS expenses (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      date TEXT,
      category TEXT,
      amount NUMERIC(12,2),
      note TEXT,
      by_user INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_expenses_tenant ON expenses(tenant_id);

    CREATE TABLE IF NOT EXISTS tables_r (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      zone TEXT,
      status TEXT NOT NULL DEFAULT 'free' CHECK(status IN ('free','occupied','dirty'))
    );
    CREATE INDEX IF NOT EXISTS idx_tables_r_tenant ON tables_r(tenant_id);

    CREATE TABLE IF NOT EXISTS kot_orders (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      table_id INTEGER REFERENCES tables_r(id),
      items TEXT,
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','preparing','ready')),
      order_type TEXT DEFAULT 'dinein',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_kot_orders_tenant ON kot_orders(tenant_id);

    CREATE TABLE IF NOT EXISTS rooms (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      number TEXT NOT NULL,
      type TEXT,
      status TEXT NOT NULL DEFAULT 'vacant' CHECK(status IN ('vacant','occupied','dirty')),
      rate NUMERIC(12,2),
      UNIQUE(tenant_id, number)
    );
    CREATE INDEX IF NOT EXISTS idx_rooms_tenant ON rooms(tenant_id);

    CREATE TABLE IF NOT EXISTS room_folios (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES rooms(id),
      customer_name TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      closed_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_room_folios_tenant ON room_folios(tenant_id);

    CREATE TABLE IF NOT EXISTS room_folio_charges (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      folio_id INTEGER NOT NULL REFERENCES room_folios(id) ON DELETE CASCADE,
      kind TEXT,
      ref_id INTEGER,
      amount NUMERIC(12,2),
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_room_folio_charges_tenant ON room_folio_charges(tenant_id);

    CREATE TABLE IF NOT EXISTS appointments (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      date TEXT,
      time TEXT,
      service TEXT,
      staff_id INTEGER REFERENCES employees(id),
      customer_name TEXT,
      phone TEXT,
      status TEXT DEFAULT 'booked',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_appointments_tenant ON appointments(tenant_id);
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS price NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS duration_min INTEGER DEFAULT 30;
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS commission_pct NUMERIC(6,2) DEFAULT 0;
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS walkin BOOLEAN DEFAULT false;
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS product_batches (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      batch_no TEXT,
      expiry_date TEXT,
      qty NUMERIC(12,2) DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_product_batches_tenant ON product_batches(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_batches_product ON product_batches(product_id);
    CREATE INDEX IF NOT EXISTS idx_batches_expiry ON product_batches(expiry_date);

    -- NOTE: audit_log.user_id intentionally has NO foreign key: employee PIN
    -- logins mint tokens whose id lives in employees, not users. Audit is
    -- best-effort and must never fail on a FK violation.
    CREATE TABLE IF NOT EXISTS audit_log (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
      ts TIMESTAMPTZ NOT NULL DEFAULT now(),
      user_id INTEGER,
      action TEXT,
      entity TEXT,
      entity_id INTEGER,
      details TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_audit_log_tenant ON audit_log(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_log(ts);

    CREATE TABLE IF NOT EXISTS day_closes (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      expected_cash NUMERIC(12,2),
      counted_cash NUMERIC(12,2),
      difference NUMERIC(12,2),
      closed_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_day_closes_tenant ON day_closes(tenant_id);

    -- ===== Advanced retail (Master 2/3): loyalty ledger, supplier payment
    -- schedules, counter shifts, price-change history =====
    CREATE TABLE IF NOT EXISTS loyalty_transactions (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('earn','redeem','adjust','expire')),
      points NUMERIC(12,2) NOT NULL DEFAULT 0,
      balance_after NUMERIC(12,2) NOT NULL DEFAULT 0,
      sale_id INTEGER REFERENCES sales(id) ON DELETE SET NULL,
      invoice_no TEXT,
      note TEXT,
      expires_at TIMESTAMPTZ,
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_loyalty_tx_tenant ON loyalty_transactions(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_loyalty_tx_customer ON loyalty_transactions(customer_id);
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS loyalty_points_earned NUMERIC(12,2) DEFAULT 0;

    CREATE TABLE IF NOT EXISTS supplier_schedules (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      due_date TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled')),
      paid_at TIMESTAMPTZ,
      supplier_payment_id INTEGER REFERENCES supplier_payments(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_schedules_tenant ON supplier_schedules(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_schedules_due ON supplier_schedules(due_date);

    CREATE TABLE IF NOT EXISTS shifts (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      counter_name TEXT NOT NULL DEFAULT 'Counter 1',
      cashier_id INTEGER REFERENCES users(id),
      cashier_name TEXT,
      started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at TIMESTAMPTZ,
      opening_cash NUMERIC(12,2) NOT NULL DEFAULT 0,
      closing_cash NUMERIC(12,2),
      expected_cash NUMERIC(12,2),
      difference NUMERIC(12,2),
      sales_count INTEGER NOT NULL DEFAULT 0,
      total_sales NUMERIC(12,2) NOT NULL DEFAULT 0,
      cash_sales NUMERIC(12,2) NOT NULL DEFAULT 0,
      handover_to TEXT,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_shifts_tenant ON shifts(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_shifts_status ON shifts(status);

    CREATE TABLE IF NOT EXISTS price_history (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      field TEXT NOT NULL,
      old_value NUMERIC(12,2),
      new_value NUMERIC(12,2) NOT NULL DEFAULT 0,
      changed_by INTEGER REFERENCES users(id),
      changed_by_name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_price_history_tenant ON price_history(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_price_history_product ON price_history(product_id);

    -- ===== Discount engine + notifications (Shopigo A/B) =====
    CREATE TABLE IF NOT EXISTS promo_codes (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('percent','flat')),
      value NUMERIC(12,2) NOT NULL DEFAULT 0,
      min_bill NUMERIC(12,2) DEFAULT 0,
      max_discount NUMERIC(12,2),
      valid_from TEXT,
      valid_to TEXT,
      usage_limit INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, code)
    );
    CREATE INDEX IF NOT EXISTS idx_promo_codes_tenant ON promo_codes(tenant_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      type TEXT,
      title TEXT,
      body TEXT,
      link TEXT,
      is_read BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_tenant ON notifications(tenant_id);

    ALTER TABLE tables_r ADD COLUMN IF NOT EXISTS occupied_since TIMESTAMPTZ;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS room_id INTEGER REFERENCES rooms(id);
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS promo_code_id INTEGER REFERENCES promo_codes(id);
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS promo_discount NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS line_discount NUMERIC(12,2) DEFAULT 0;
  `);

  // ----- Idempotent additive migrations (Shopigo print/voucher/ID-card work) -----
  // Uses ALTER TABLE ... ADD COLUMN IF NOT EXISTS so re-running is safe.
  await query(`
    -- Payment voucher columns on expenses + supplier payments
    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS voucher_no TEXT;
    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'cash';
    ALTER TABLE expenses ADD COLUMN IF NOT EXISTS paid_to TEXT;
    ALTER TABLE supplier_payments ADD COLUMN IF NOT EXISTS voucher_no TEXT;
    ALTER TABLE supplier_payments ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'cash';
    ALTER TABLE supplier_payments ADD COLUMN IF NOT EXISTS by_user INTEGER REFERENCES users(id);

    -- Unique voucher numbers per tenant (NULLs excluded; PG unique indexes ignore NULLs)
    CREATE UNIQUE INDEX IF NOT EXISTS uq_expenses_tenant_voucher ON expenses(tenant_id, voucher_no) WHERE voucher_no IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_payments_tenant_voucher ON supplier_payments(tenant_id, voucher_no) WHERE voucher_no IS NOT NULL;

    -- Per-tenant daily voucher sequence (race-safe PV-YYYYMMDD-#### numbering)
    CREATE TABLE IF NOT EXISTS voucher_sequences (
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      seq INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (tenant_id, day)
    );

    -- Employee columns for ID cards
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS employee_code TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS blood_group TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS emergency_contact TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS photo_url TEXT;
  `);
  await query('CREATE INDEX IF NOT EXISTS idx_expenses_voucher ON expenses(tenant_id, voucher_no)');
  await query('CREATE INDEX IF NOT EXISTS idx_supplier_payments_voucher ON supplier_payments(tenant_id, voucher_no)');

  // Product images (uploads worker): image_url for product photos.
  await query('ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT');

  // ===== Academic School, Madrasa, Timetable & Campus Store Tables =====
  await query(`
    -- 1. School Classrooms & Sections
    CREATE TABLE IF NOT EXISTS classrooms (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      section TEXT DEFAULT 'A',
      grade_level TEXT,
      room_no TEXT,
      capacity INTEGER NOT NULL DEFAULT 35,
      class_teacher_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      monthly_tuition_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, name, section)
    );
    CREATE INDEX IF NOT EXISTS idx_classrooms_tenant ON classrooms(tenant_id);

    -- 2. School Subjects
    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      name_ur TEXT,
      total_marks INTEGER NOT NULL DEFAULT 100,
      passing_marks INTEGER NOT NULL DEFAULT 40,
      is_elective BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, code)
    );
    CREATE INDEX IF NOT EXISTS idx_subjects_tenant ON subjects(tenant_id);

    -- 3. Class-Subject Mapping
    CREATE TABLE IF NOT EXISTS class_subjects (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      periods_per_week INTEGER DEFAULT 6,
      UNIQUE(tenant_id, classroom_id, subject_id)
    );
    CREATE INDEX IF NOT EXISTS idx_class_subjects_tenant ON class_subjects(tenant_id);

    -- 4. Timetable Period Slots (with Clash Detection)
    CREATE TABLE IF NOT EXISTS timetable_periods (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      day_of_week TEXT NOT NULL CHECK(day_of_week IN ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
      period_no INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room_no TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, classroom_id, day_of_week, period_no)
    );
    CREATE INDEX IF NOT EXISTS idx_timetable_tenant ON timetable_periods(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_timetable_teacher_slot ON timetable_periods(tenant_id, teacher_id, day_of_week, period_no);

    -- 5. Students Enrollment & Profiles
    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      admission_no TEXT NOT NULL,
      roll_no TEXT,
      gr_no TEXT,
      full_name TEXT NOT NULL,
      full_name_ur TEXT,
      father_name TEXT NOT NULL,
      father_name_ur TEXT,
      guardian_name TEXT,
      guardian_phone TEXT NOT NULL,
      whatsapp TEXT,
      b_form TEXT,
      dob TEXT,
      gender TEXT DEFAULT 'Male' CHECK(gender IN ('Male','Female','Other')),
      blood_group TEXT,
      address TEXT,
      photo_url TEXT,
      classroom_id INTEGER REFERENCES classrooms(id) ON DELETE SET NULL,
      admission_date TEXT NOT NULL,
      academic_year TEXT DEFAULT '2026-2027',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','StruckOff','PassedOut','Leave')),
      discount_category TEXT DEFAULT 'None',
      discount_pct NUMERIC(5,2) DEFAULT 0,
      monthly_tuition_override NUMERIC(12,2),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, admission_no)
    );
    CREATE INDEX IF NOT EXISTS idx_students_tenant ON students(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_students_classroom ON students(classroom_id);
    CREATE INDEX IF NOT EXISTS idx_students_admission ON students(admission_no);

    -- 6. Student Attendance (Daily / Period-wise)
    CREATE TABLE IF NOT EXISTS student_attendance (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      period_no INTEGER DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('Present','Absent','Late','Leave')),
      remarks TEXT,
      marked_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, student_id, date, period_no)
    );
    CREATE INDEX IF NOT EXISTS idx_std_att_tenant ON student_attendance(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_std_att_date ON student_attendance(date);
    CREATE INDEX IF NOT EXISTS idx_std_att_class ON student_attendance(classroom_id, date);

    -- 7. Examinations & Marks
    CREATE TABLE IF NOT EXISTS exam_terms (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      academic_year TEXT DEFAULT '2026-2027',
      start_date TEXT,
      end_date TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_exam_terms_tenant ON exam_terms(tenant_id);

    CREATE TABLE IF NOT EXISTS exam_marks (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      exam_term_id INTEGER NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      theory_marks NUMERIC(6,2) DEFAULT 0,
      practical_marks NUMERIC(6,2) DEFAULT 0,
      total_obtained NUMERIC(6,2) NOT NULL DEFAULT 0,
      total_max NUMERIC(6,2) NOT NULL DEFAULT 100,
      grade TEXT,
      remarks TEXT,
      entered_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, exam_term_id, student_id, subject_id)
    );
    CREATE INDEX IF NOT EXISTS idx_exam_marks_tenant ON exam_marks(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_exam_marks_student ON exam_marks(student_id);

    -- 8. 3-Part Fee Challan System
    CREATE TABLE IF NOT EXISTS fee_challans (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      challan_no TEXT NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      billing_month TEXT NOT NULL,
      due_date TEXT NOT NULL,
      tuition_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
      admission_fee NUMERIC(12,2) DEFAULT 0,
      exam_fee NUMERIC(12,2) DEFAULT 0,
      transport_fee NUMERIC(12,2) DEFAULT 0,
      hostel_fee NUMERIC(12,2) DEFAULT 0,
      store_charges NUMERIC(12,2) DEFAULT 0,
      arrears NUMERIC(12,2) DEFAULT 0,
      concession NUMERIC(12,2) DEFAULT 0,
      late_fine NUMERIC(12,2) DEFAULT 0,
      total_payable NUMERIC(12,2) NOT NULL,
      amount_paid NUMERIC(12,2) DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Unpaid' CHECK(status IN ('Unpaid','PartiallyPaid','Paid','Waived')),
      payment_date TEXT,
      payment_method TEXT,
      bank_ref TEXT,
      collected_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, challan_no)
    );
    CREATE INDEX IF NOT EXISTS idx_fee_challans_tenant ON fee_challans(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_fee_challans_student ON fee_challans(student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_challans_status ON fee_challans(status);

    -- 9. Islamic Madrasa Hifz Progress Diary
    CREATE TABLE IF NOT EXISTS hifz_progress (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      sabaq TEXT NOT NULL,
      sabqi TEXT,
      manzil TEXT,
      tajweed_rating INTEGER DEFAULT 5,
      mistakes_count INTEGER DEFAULT 0,
      teacher_remarks TEXT,
      teacher_id INTEGER REFERENCES employees(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_hifz_tenant ON hifz_progress(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_hifz_student ON hifz_progress(student_id, date);

    -- 9b. Student Daily Diary, Homework, Notes & Notices
    CREATE TABLE IF NOT EXISTS student_diary_notes (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      teacher_name TEXT,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
      subject_name TEXT,
      entry_type TEXT NOT NULL DEFAULT 'homework' CHECK(entry_type IN ('homework', 'diary', 'notice', 'note', 'behavior')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      due_date TEXT,
      date TEXT NOT NULL,
      is_urgent BOOLEAN NOT NULL DEFAULT false,
      send_whatsapp BOOLEAN NOT NULL DEFAULT true,
      alerts_queued INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_diary_notes_tenant ON student_diary_notes(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_diary_notes_class ON student_diary_notes(classroom_id, date);
    CREATE INDEX IF NOT EXISTS idx_diary_notes_student ON student_diary_notes(student_id);

    -- 10. Transport Fleet & Routes
    CREATE TABLE IF NOT EXISTS transport_routes (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      route_name TEXT NOT NULL,
      vehicle_no TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT,
      monthly_fare NUMERIC(12,2) NOT NULL DEFAULT 0,
      capacity INTEGER DEFAULT 20,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_routes_tenant ON transport_routes(tenant_id);

    -- 11. Hostel Rooms & Boarders
    CREATE TABLE IF NOT EXISTS hostel_rooms (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      room_no TEXT NOT NULL,
      floor_no TEXT DEFAULT 'Ground',
      total_beds INTEGER NOT NULL DEFAULT 4,
      monthly_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, room_no)
    );
    CREATE INDEX IF NOT EXISTS idx_hostel_rooms_tenant ON hostel_rooms(tenant_id);

    CREATE TABLE IF NOT EXISTS hostel_boarders (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      room_id INTEGER NOT NULL REFERENCES hostel_rooms(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      bed_no TEXT NOT NULL,
      admission_date TEXT NOT NULL,
      mess_active BOOLEAN NOT NULL DEFAULT true,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Vacated')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_boarders_tenant ON hostel_boarders(tenant_id);

    -- 12. Uniform Size x Color Matrix & Syllabus Book Bundles
    CREATE TABLE IF NOT EXISTS product_variant_matrix (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      size TEXT NOT NULL,
      color TEXT NOT NULL,
      sku TEXT,
      barcode TEXT,
      additional_price NUMERIC(12,2) DEFAULT 0,
      stock_qty NUMERIC(12,2) DEFAULT 0,
      UNIQUE(tenant_id, product_id, size, color)
    );
    CREATE INDEX IF NOT EXISTS idx_variant_matrix_tenant ON product_variant_matrix(tenant_id);

    CREATE TABLE IF NOT EXISTS syllabus_bundles (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      classroom_id INTEGER REFERENCES classrooms(id) ON DELETE SET NULL,
      bundle_name TEXT NOT NULL,
      bundle_price NUMERIC(12,2) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_bundles_tenant ON syllabus_bundles(tenant_id);

    CREATE TABLE IF NOT EXISTS syllabus_bundle_items (
      id SERIAL PRIMARY KEY,
      bundle_id INTEGER NOT NULL REFERENCES syllabus_bundles(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      qty NUMERIC(12,2) NOT NULL DEFAULT 1
    );

    -- 13. Atta Chakki & Flour Mill Operations
    CREATE TABLE IF NOT EXISTS chakki_milling_runs (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      run_date DATE NOT NULL,
      wheat_input_kg NUMERIC(12,2) NOT NULL,
      flour_output_kg NUMERIC(12,2) NOT NULL,
      chokar_output_kg NUMERIC(12,2) DEFAULT 0,
      loss_kg NUMERIC(12,2) DEFAULT 0,
      recovery_pct NUMERIC(6,2) DEFAULT 0,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_chakki_milling_tenant ON chakki_milling_runs(tenant_id);

    CREATE TABLE IF NOT EXISTS chakki_bagging_runs (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      bagging_date DATE NOT NULL,
      source_flour_kg NUMERIC(12,2) NOT NULL,
      bag_size_kg NUMERIC(12,2) NOT NULL,
      bags_produced NUMERIC(12,2) NOT NULL,
      target_product_id INTEGER REFERENCES products(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_chakki_bagging_tenant ON chakki_bagging_runs(tenant_id);

    CREATE TABLE IF NOT EXISTS chakki_peesai_orders (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      order_no TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT,
      wheat_received_kg NUMERIC(12,2) NOT NULL,
      peesai_rate_per_kg NUMERIC(12,2) NOT NULL,
      total_charges NUMERIC(12,2) NOT NULL,
      payment_type TEXT DEFAULT 'Cash' CHECK(payment_type IN ('Cash','Wheat_Katai','Khata')),
      wheat_katai_kg NUMERIC(12,2) DEFAULT 0,
      flour_delivered_kg NUMERIC(12,2) DEFAULT 0,
      status TEXT DEFAULT 'Delivered' CHECK(status IN ('Pending','Milling','Delivered')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_chakki_peesai_tenant ON chakki_peesai_orders(tenant_id);

    -- 14. FMCG Distribution, Reseller & Field Order Booker (DSR) Suite
    CREATE TABLE IF NOT EXISTS distribution_orders (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id),
      order_no TEXT NOT NULL,
      booker_id INTEGER REFERENCES employees(id),
      booker_name TEXT NOT NULL,
      booker_phone TEXT,
      customer_id INTEGER REFERENCES customers(id),
      shop_name TEXT NOT NULL,
      shopkeeper_name TEXT,
      phone TEXT,
      address TEXT NOT NULL,
      route_area TEXT,
      company_brand TEXT,
      subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
      discount NUMERIC(12,2) DEFAULT 0,
      scheme_discount NUMERIC(12,2) DEFAULT 0,
      tax NUMERIC(12,2) DEFAULT 0,
      total NUMERIC(12,2) NOT NULL DEFAULT 0,
      payment_type TEXT DEFAULT 'cash_on_delivery',
      credit_days INTEGER DEFAULT 0,
      delivery_date TEXT,
      status TEXT NOT NULL DEFAULT 'booked',
      delivery_van TEXT,
      driver_name TEXT,
      driver_phone TEXT,
      challan_no TEXT,
      booking_notes TEXT,
      delivered_at TIMESTAMPTZ,
      paid_amount NUMERIC(12,2) DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, order_no)
    );
    CREATE INDEX IF NOT EXISTS idx_dist_orders_tenant ON distribution_orders(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_dist_orders_status ON distribution_orders(status);
    CREATE INDEX IF NOT EXISTS idx_dist_orders_booker ON distribution_orders(booker_id);
    CREATE INDEX IF NOT EXISTS idx_dist_orders_route ON distribution_orders(route_area);

    CREATE TABLE IF NOT EXISTS distribution_order_items (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      order_id INTEGER NOT NULL REFERENCES distribution_orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id),
      product_name TEXT NOT NULL,
      product_name_ur TEXT,
      company_brand TEXT,
      pack_type TEXT DEFAULT 'carton',
      pack_size NUMERIC(12,2) DEFAULT 1,
      qty_cartons NUMERIC(12,2) DEFAULT 0,
      qty_pieces NUMERIC(12,2) DEFAULT 0,
      total_units NUMERIC(12,2) NOT NULL DEFAULT 1,
      unit_tp NUMERIC(12,2) NOT NULL DEFAULT 0,
      mrp NUMERIC(12,2),
      discount_percent NUMERIC(12,2) DEFAULT 0,
      scheme_free_units NUMERIC(12,2) DEFAULT 0,
      line_total NUMERIC(12,2) NOT NULL DEFAULT 0,
      notes TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_dist_order_items_tenant ON distribution_order_items(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_dist_order_items_order ON distribution_order_items(order_id);

    -- Additional columns for customers (retail shop details & route)
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS shop_name TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS shopkeeper_name TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS route_area TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS city TEXT;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS assigned_booker_id INTEGER;
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_type TEXT DEFAULT 'retail_shop';

    -- Additional columns for students (transport route linking)
    ALTER TABLE students ADD COLUMN IF NOT EXISTS transport_route_id INTEGER;

    -- Additional columns for employees (order booker credentials & target)
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS assigned_route TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS monthly_target NUMERIC(12,2) DEFAULT 0;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS login_pin TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS login_password TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS app_id TEXT;

    -- Additional columns for products (FMCG companies, trade price & schemes)
    ALTER TABLE products ADD COLUMN IF NOT EXISTS company TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS brand TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS carton_qty NUMERIC(12,2) DEFAULT 1;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12,2);
    ALTER TABLE products ADD COLUMN IF NOT EXISTS scheme TEXT;

    -- Drop legacy users_role_check to support order_booker, distributor, chef, teacher
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_route TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS vehicle_no TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS vehicle_type TEXT;

    -- Additional columns & relaxed constraints for distribution_orders
    ALTER TABLE distribution_orders DROP CONSTRAINT IF EXISTS distribution_orders_booker_id_fkey;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS distributor_id INTEGER;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS vehicle_no TEXT;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS vehicle_type TEXT;

    -- Additional columns for employees (distributor / vehicle info)
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS vehicle_no TEXT;
    ALTER TABLE employees ADD COLUMN IF NOT EXISTS vehicle_type TEXT;

    -- Foodpanda-style online food ordering & live delivery tracking columns for Restaurant & Hotel
    ALTER TABLE kot_orders DROP CONSTRAINT IF EXISTS kot_orders_status_check;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS order_no TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS customer_phone TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS delivery_lat NUMERIC(10, 7);
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS delivery_lng NUMERIC(10, 7);
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS delivery_charges NUMERIC(10, 2) DEFAULT 0;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(10, 2) DEFAULT 0;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS cooking_notes TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cod';
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS paid_status BOOLEAN DEFAULT false;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS tracking_token TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_id INTEGER;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_name TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_phone TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_vehicle TEXT;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_lat NUMERIC(10, 7);
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_lng NUMERIC(10, 7);
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS rider_location_updated_at TIMESTAMPTZ;
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS sale_id INTEGER;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_kot_orders_tracking_token ON kot_orders(tracking_token) WHERE tracking_token IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_kot_orders_order_no ON kot_orders(tenant_id, order_no);

    -- Distribution Proof of Visit & Delivery Geo-Tagged Photos
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS shop_photo_url TEXT;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS shop_photo_lat NUMERIC(10, 7);
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS shop_photo_lng NUMERIC(10, 7);
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS shop_photo_time TIMESTAMPTZ;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS visit_type TEXT DEFAULT 'order';
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS delivery_photo_url TEXT;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS delivery_photo_lat NUMERIC(10, 7);
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS delivery_photo_lng NUMERIC(10, 7);
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS delivery_photo_time TIMESTAMPTZ;
    ALTER TABLE distribution_orders ADD COLUMN IF NOT EXISTS trip_id INTEGER;

    -- Distribution Van Trips & Vehicle Meter Log
    CREATE TABLE IF NOT EXISTS distribution_van_trips (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id INTEGER REFERENCES branches(id),
      trip_no TEXT NOT NULL,
      driver_id INTEGER,
      driver_name TEXT NOT NULL,
      driver_phone TEXT,
      vehicle_no TEXT NOT NULL,
      vehicle_type TEXT,
      assigned_route TEXT,
      trip_date TEXT NOT NULL,
      start_km NUMERIC(10, 1),
      start_meter_photo TEXT,
      start_time TIMESTAMPTZ,
      start_lat NUMERIC(10, 7),
      start_lng NUMERIC(10, 7),
      end_km NUMERIC(10, 1),
      end_meter_photo TEXT,
      end_time TIMESTAMPTZ,
      end_lat NUMERIC(10, 7),
      end_lng NUMERIC(10, 7),
      total_km NUMERIC(10, 1) DEFAULT 0,
      total_orders INTEGER DEFAULT 0,
      delivered_orders INTEGER DEFAULT 0,
      total_cash_collected NUMERIC(12, 2) DEFAULT 0,
      fuel_liters NUMERIC(8, 2),
      fuel_cost NUMERIC(10, 2),
      status TEXT NOT NULL DEFAULT 'started',
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(tenant_id, trip_no)
    );
    CREATE INDEX IF NOT EXISTS idx_van_trips_tenant ON distribution_van_trips(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_van_trips_status ON distribution_van_trips(status);
    CREATE INDEX IF NOT EXISTS idx_van_trips_date ON distribution_van_trips(trip_date);
    CREATE INDEX IF NOT EXISTS idx_van_trips_driver ON distribution_van_trips(driver_id);
  `);
}
