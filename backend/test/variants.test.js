// Variant-handling tests: per-variant stock deduction + product stock
// invariant, variant oversell rejection, variant/tier pricing, per-variant
// low-stock alerts, and return-restore re-sync.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSale, insertSaleTx, resolveCatalogPrice, syncProductStockFromVariants } from '../src/saleService.js';

// Stateful pg-client mock: one variant product (Kurta) with two variants.
// Product stock 30 = variant M (8) + variant L (22); min_stock 5.
function variantStore({ customer = null } = {}) {
  const state = {
    product: {
      id: 1, name: 'Kurta', stock_qty: 30, sale_rate: 1000,
      wholesale_rate: 850, distributor_rate: 800, wholesale_min_qty: 10,
      min_stock: 5, is_active: true,
    },
    variants: new Map([
      [11, { id: 11, product_id: 1, variant_name: 'M / Black', price: 1200, wholesale_price: 950, stock_qty: 8 }],
      [12, { id: 12, product_id: 1, variant_name: 'L / Black', price: 1300, wholesale_price: 1050, stock_qty: 22 }],
    ]),
    notifications: [],
    saleItems: [],
  };
  const client = {
    async query(sql, params = []) {
      const s = String(sql);
      if (s.includes('FROM settings')) return { rows: [] };
      if (s.includes('COUNT(*) AS c FROM product_variants')) return { rows: [{ c: state.variants.size }] };
      if (s.includes('UPDATE product_variants SET stock_qty = stock_qty -')) {
        const v = state.variants.get(Number(params[2]));
        if (!v || v.stock_qty < Number(params[0])) return { rows: [], rowCount: 0 };
        v.stock_qty -= Number(params[0]);
        return { rows: [], rowCount: 1 };
      }
      if (s.includes('UPDATE product_variants SET stock_qty = stock_qty +')) {
        const v = state.variants.get(Number(params[2]));
        if (v) v.stock_qty += Number(params[0]);
        return { rows: [], rowCount: 1 };
      }
      if (s.includes('UPDATE products SET stock_qty = (')) {
        state.product.stock_qty = [...state.variants.values()].reduce((sum, v) => sum + v.stock_qty, 0);
        return { rows: [], rowCount: 1 };
      }
      if (s.includes('FROM product_variants')) {
        const v = state.variants.get(Number(params[1]));
        return { rows: v ? [{ ...v }] : [] };
      }
      if (s.includes('SELECT min_stock, name FROM products')) {
        return { rows: [{ min_stock: state.product.min_stock, name: state.product.name }] };
      }
      if (s.includes('FROM products')) return { rows: [{ ...state.product }] };
      if (s.includes('FROM product_batches')) return { rows: [{ c: 0 }] };
      if (s.includes('FROM customers')) return { rows: customer ? [customer] : [] };
      if (s.includes('FROM sale_items')) return { rows: [] };
      if (s.includes('pg_advisory_xact_lock')) return { rows: [] };
      if (s.includes('INSERT INTO sales')) return { rows: [{ id: 42 }] };
      if (s.includes('INSERT INTO sale_items')) { state.saleItems.push(params); return { rows: [], rowCount: 1 }; }
      if (s.includes('INSERT INTO notifications')) { state.notifications.push(params); return { rows: [], rowCount: 1 }; }
      if (s.includes('FROM sales')) return { rows: [] };
      return { rows: [], rowCount: 1 };
    },
  };
  return { client, state };
}

test('variant price prices the line when no rate is sent (overrides sale_rate)', async () => {
  const { client } = variantStore();
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 2 }],
    payment_method: 'cash',
    tendered: 2400,
    actor_role: 'cashier',
  });
  assert.equal(prep.validated[0].rate, 1200); // variant M price, not sale_rate 1000
  assert.equal(prep.validated[0].total, 2400);
  assert.equal(prep.total, 2400);
});

test('selling a variant at the lower product sale_rate needs discount permission', async () => {
  const { client } = variantStore();
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, variant_id: 11, qty: 1, rate: 1000 }],
      payment_method: 'cash',
      tendered: 1000,
      actor_role: 'cashier',
    }),
    /Rate below variant price.*Kurta \(M \/ Black\)/
  );
  // With manager approval the discounted rate is used.
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 1, rate: 1000 }],
    payment_method: 'cash',
    tendered: 1000,
    actor_role: 'cashier',
    manager_approved: true,
  });
  assert.equal(prep.total, 1000);
});

test('wholesale tier uses variant wholesale_price (no discount gate)', async () => {
  const { client } = variantStore();
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 2 }],
    price_tier: 'wholesale',
    payment_method: 'cash',
    tendered: 1900,
    actor_role: 'cashier',
  });
  assert.equal(prep.validated[0].rate, 950);
  assert.equal(prep.total, 1900);
  // Explicit wholesale rate from the POS is accepted for a plain cashier.
  const prep2 = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 2, rate: 950 }],
    price_tier: 'wholesale',
    payment_method: 'cash',
    tendered: 1900,
    actor_role: 'cashier',
  });
  assert.equal(prep2.total, 1900);
});

test("customer price_tier drives pricing when the sale carries no tier", async () => {
  const { client } = variantStore({
    customer: { id: 7, name: 'Madina Store', credit_limit: 100000, balance: 0, loyalty_points: 0, is_active: true, price_tier: 'wholesale' },
  });
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 12, qty: 2 }],
    payment_method: 'cash',
    tendered: 2100,
    customer_id: 7,
    actor_role: 'cashier',
  });
  assert.equal(prep.priceTier, 'wholesale');
  assert.equal(prep.validated[0].rate, 1050);
  assert.equal(prep.total, 2100);
});

test("auto tier switches to wholesale at wholesale_min_qty", async () => {
  const { client } = variantStore();
  const bulk = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 12, qty: 10 }],
    payment_method: 'cash',
    tendered: 10500,
    actor_role: 'cashier',
  });
  assert.equal(bulk.validated[0].rate, 1050);
  assert.equal(bulk.total, 10500);
  const small = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 12, qty: 9 }],
    payment_method: 'cash',
    tendered: 11700,
    actor_role: 'cashier',
  });
  assert.equal(small.validated[0].rate, 1300);
  assert.equal(small.total, 11700);
});

test('overselling a variant is rejected even when product stock covers it', async () => {
  const { client } = variantStore();
  // Variant M has 8; product total is 30. qty 9 must fail on the variant.
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, variant_id: 11, qty: 9 }],
      payment_method: 'cash',
      tendered: 10800,
      actor_role: 'admin',
    }),
    /Insufficient stock for "Kurta \(M \/ Black\)": requested 9, available 8/
  );
});

test('two lines of the same variant cannot oversell cumulatively', async () => {
  const { client } = variantStore();
  await assert.rejects(
    prepareSale(client, 1, {
      items: [
        { product_id: 1, variant_id: 11, qty: 5 },
        { product_id: 1, variant_id: 11, qty: 5 },
      ],
      payment_method: 'cash',
      tendered: 12000,
      actor_role: 'admin',
    }),
    /requested 10, available 8/
  );
});

test('a variant product cannot be sold without selecting a variant', async () => {
  const { client } = variantStore();
  await assert.rejects(
    prepareSale(client, 1, {
      items: [{ product_id: 1, qty: 1, rate: 1000 }],
      payment_method: 'cash',
      tendered: 1000,
      actor_role: 'admin',
    }),
    /has variants — select a variant/
  );
});

test('variant sale deducts that variant, keeps product stock = sum, fires per-variant low-stock alert', async () => {
  const { client, state } = variantStore();
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 3 }],
    payment_method: 'cash',
    tendered: 3600,
    actor_role: 'cashier',
  });
  const sale = await insertSaleTx(client, prep, {});
  assert.equal(sale.total, 3600);
  assert.equal(state.variants.get(11).stock_qty, 5); // 8 - 3
  assert.equal(state.variants.get(12).stock_qty, 22); // untouched
  assert.equal(state.product.stock_qty, 27); // 5 + 22
  // sale_items rate stored is the variant price (params: tenant, sale, product, variant, qty, rate, ...)
  assert.equal(state.saleItems[0][5], 1200);
  // Variant M crossed min_stock 5 (8 -> 5): one alert naming the variant.
  assert.equal(state.notifications.length, 1);
  assert.match(state.notifications[0][2], /Low stock: Kurta \(M \/ Black\)/);

  // Next sale of M (5 -> 4) stays below the threshold: no repeat alert.
  const prep2 = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 11, qty: 1 }],
    payment_method: 'cash',
    tendered: 1200,
    actor_role: 'cashier',
  });
  await insertSaleTx(client, prep2, {});
  assert.equal(state.variants.get(11).stock_qty, 4);
  assert.equal(state.product.stock_qty, 26);
  assert.equal(state.notifications.length, 1);
});

test('return/void restore: variant stock back up, product stock re-synced to sum', async () => {
  const { client, state } = variantStore();
  const prep = await prepareSale(client, 1, {
    items: [{ product_id: 1, variant_id: 12, qty: 4 }],
    payment_method: 'cash',
    tendered: 5200,
    actor_role: 'cashier',
  });
  await insertSaleTx(client, prep, {});
  assert.equal(state.variants.get(12).stock_qty, 18);
  assert.equal(state.product.stock_qty, 26);
  // Void path SQL: variant += baseQty, then syncProductStockFromVariants.
  await client.query('UPDATE product_variants SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [4, 1, 12]);
  await syncProductStockFromVariants(client, 1, 1);
  assert.equal(state.variants.get(12).stock_qty, 22);
  assert.equal(state.product.stock_qty, 30);
});

test('resolveCatalogPrice: tier fallbacks', () => {
  const product = { sale_rate: 1000, wholesale_rate: 850, distributor_rate: 800, wholesale_min_qty: 10 };
  const variant = { price: 1200, wholesale_price: 950 };
  assert.equal(resolveCatalogPrice(product, variant, 'retail', 1), 1200);
  assert.equal(resolveCatalogPrice(product, variant, 'wholesale', 1), 950);
  assert.equal(resolveCatalogPrice(product, variant, 'distributor', 1), 800);
  assert.equal(resolveCatalogPrice(product, variant, 'auto', 9), 1200);
  assert.equal(resolveCatalogPrice(product, variant, 'auto', 10), 950);
  // Variant without wholesale_price falls back to product wholesale_rate.
  assert.equal(resolveCatalogPrice(product, { price: 1200, wholesale_price: null }, 'wholesale', 1), 850);
  // Variant without its own price falls back to product sale_rate.
  assert.equal(resolveCatalogPrice(product, { price: null, wholesale_price: null }, 'retail', 1), 1000);
  // No tier prices configured at all -> retail.
  assert.equal(resolveCatalogPrice({ sale_rate: 500 }, { price: 600 }, 'wholesale', 1), 600);
});
