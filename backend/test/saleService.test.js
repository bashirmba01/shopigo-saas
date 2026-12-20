import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSale, insertSaleTx, resolveCatalogPrice, syncProductStockFromVariants } from '../src/saleService.js';

// Minimal pg-client mock: dispatches on SQL text.
function mockClient({ settings = {}, product, customer } = {}) {
  return {
    async query(sql, params = []) {
      const s = String(sql);
      if (s.includes('FROM settings')) {
        const key = params[1];
        return { rows: settings[key] !== undefined ? [{ value: settings[key] }] : [] };
      }
      if (s.includes('FROM products')) {
        return { rows: product ? [product] : [] };
      }
      if (s.includes('FROM product_batches')) return { rows: [{ c: 0 }] };
      if (s.includes('FROM customers')) return { rows: customer ? [customer] : [] };
      if (s.includes('FROM sale_items')) return { rows: [] };
      return { rows: [] };
    },
  };
}

const PRODUCT = { id: 1, name: 'Test Item', stock_qty: 100, sale_rate: 100, is_active: true };
const CUSTOMER = { id: 7, name: 'Khata Customer', credit_limit: 500, balance: 400, loyalty_points: 0, is_active: true };

test('C6 regression: customer sale with block_over_credit ON does not crash', async () => {
  const client = mockClient({
    settings: { block_over_credit: '1' },
    product: PRODUCT,
    customer: CUSTOMER,
  });
  // Due 50 -> balance 400 + 50 <= limit 500 -> allowed.
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 100 }],
    payment_method: 'cash',
    paid_amount: 50,
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.dueAmount, 50);
  assert.equal(prep.paidAmount, 50);
  assert.deepEqual(prep.payments, [
    { method: 'cash', amount: 50 },
    { method: 'credit', amount: 50 },
  ]);
});

test('credit limit blocks when due exceeds the limit', async () => {
  const client = mockClient({
    settings: { block_over_credit: '1' },
    product: PRODUCT,
    customer: CUSTOMER,
  });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 2, rate: 100 }],
      payment_method: 'credit',
      customer_id: 7,
      actor_role: 'admin',
    }),
    /Credit limit exceeded/
  );
});

test("'credit' payment method is accepted for khata sales", async () => {
  const client = mockClient({ settings: {}, product: PRODUCT, customer: CUSTOMER });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 100 }],
    payment_method: 'credit',
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.dueAmount, 100);
  assert.equal(prep.paidAmount, 0);
});

test('unit_multiplier: stock is checked in base units (cartons)', async () => {
  const client = mockClient({
    settings: {},
    product: { ...PRODUCT, stock_qty: 20 }, // 20 pcs
  });
  // 2 cartons x 12 = 24 pcs > 20 -> insufficient.
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 2, rate: 100, unit_multiplier: 12 }],
      payment_method: 'cash',
      tendered: 200,
      actor_role: 'admin',
    }),
    /Insufficient stock.*requested 24/
  );
  // 1 carton x 12 = 12 pcs <= 20 -> ok, base_qty recorded.
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 100, unit_multiplier: 12 }],
    payment_method: 'cash',
    tendered: 100,
    actor_role: 'admin',
  });
  assert.equal(prep.validated[0].base_qty, 12);
  assert.equal(prep.validated[0].unit_multiplier, 12);
});

test('split payments are carried through prepareSale', async () => {
  const client = mockClient({ settings: {}, product: PRODUCT, customer: CUSTOMER });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 2, rate: 100 }],
    payment_method: 'split',
    split: [
      { method: 'cash', amount: 150 },
      { method: 'credit', amount: 50 },
    ],
    customer_id: 7,
    actor_role: 'admin',
  });
  assert.equal(prep.paidAmount, 150);
  assert.equal(prep.dueAmount, 50);
  assert.equal(prep.payments.length, 2);
});

test('rate below sale_rate needs discount permission or manager approval', async () => {
  const client = mockClient({ settings: {}, product: PRODUCT });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 80 }],
      payment_method: 'cash',
      tendered: 80,
      actor_role: 'cashier',
    }),
    /discount permission or manager approval/
  );
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, qty: 1, rate: 80 }],
    payment_method: 'cash',
    tendered: 80,
    actor_role: 'cashier',
    manager_approved: true,
  });
  assert.equal(prep.total, 80);
});

test('duplicate serial in one sale is rejected', async () => {
  const client = mockClient({ settings: {}, product: PRODUCT });
  await assert.rejects(
    prepareSale(client, 1, {
      items: [
        { product_id: 1, qty: 1, rate: 100, serial_no: 'IMEI-1' },
        { product_id: 1, qty: 1, rate: 100, serial_no: 'IMEI-1' },
      ],
      payment_method: 'cash',
      tendered: 200,
      actor_role: 'admin',
    }),
    /Duplicate serial/
  );
});

// --- Group B: electronics serial enforcement ---
function serialClient({ product, registry = [] } = {}) {
  return {
    async query(sql, params = []) {
      const s = String(sql);
      if (s.includes('FROM settings')) return { rows: [] };
      if (s.includes('FROM imei_serials')) {
        const row = registry.find((r) => r.serial_no === params[1]);
        return { rows: row ? [row] : [] };
      }
      if (s.includes('FROM products')) return { rows: product ? [product] : [] };
      if (s.includes('FROM product_batches')) return { rows: [{ c: 0 }] };
      if (s.includes('FROM sale_items')) return { rows: [] };
      return { rows: [] };
    },
  };
}

const PHONE = { id: 9, name: 'Galaxy A15', stock_qty: 3, sale_rate: 48500, is_active: true, track_serial: true, warranty_months: 12 };

test('serial-tracked product without serial is rejected', async () => {
  await assert.rejects(
    prepareSale(serialClient({ product: PHONE }), 1, {
      items: [{ product_id: 9, qty: 1, rate: 48500 }],
      payment_method: 'cash', paid_amount: 48500, actor_role: 'admin',
    }),
    /Serial \/ IMEI required/
  );
});

test('serial-tracked product with qty 2 on one line is rejected', async () => {
  await assert.rejects(
    prepareSale(serialClient({ product: PHONE }), 1, {
      items: [{ product_id: 9, qty: 2, rate: 48500, serial_no: 'IMEI-1' }],
      payment_method: 'cash', paid_amount: 97000, actor_role: 'admin',
    }),
    /one unit per line/
  );
});

test('sold registry serial is rejected; in-stock serial passes', async () => {
  const registry = [
    { id: 1, product_id: 9, serial_no: 'IMEI-OLD', status: 'sold' },
    { id: 2, product_id: 9, serial_no: 'IMEI-NEW', status: 'in_stock' },
  ];
  await assert.rejects(
    prepareSale(serialClient({ product: PHONE, registry }), 1, {
      items: [{ product_id: 9, qty: 1, rate: 48500, serial_no: 'IMEI-OLD' }],
      payment_method: 'cash', paid_amount: 48500, actor_role: 'admin',
    }),
    /already sold/
  );
  const prep = await prepareSale(serialClient({ product: PHONE, registry }), 1, {
    items: [{ product_id: 9, qty: 1, rate: 48500, serial_no: 'IMEI-NEW' }],
    payment_method: 'cash', paid_amount: 48500, actor_role: 'admin',
  });
  assert.equal(prep.total, 48500);
});

test('serial registered to another product is rejected', async () => {
  const registry = [{ id: 3, product_id: 77, serial_no: 'IMEI-X', status: 'in_stock' }];
  await assert.rejects(
    prepareSale(serialClient({ product: PHONE, registry }), 1, {
      items: [{ product_id: 9, qty: 1, rate: 48500, serial_no: 'IMEI-X' }],
      payment_method: 'cash', paid_amount: 48500, actor_role: 'admin',
    }),
    /different product/
  );
});
