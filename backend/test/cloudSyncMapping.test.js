import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEC_BY_SYNC_KEY, toSyncRow, fromSyncRow, childFromSync,
  mergePassthrough, mergeSaleRows, mergeStockQty, rowHash,
  isSyncableSettingKey,
} from '../src/cloudSyncMapping.js';
import { pinHashV2, verifyPinV2, makePasswordHashV2, verifyPasswordV2 } from '../src/pinUtil.js';

const idMaps = {
  products: new Map([[7, 'inst_p7'], [8, 'prd_gro_1']]),
  product_variants: new Map([[11, 'var_a']]),
  customers: new Map([[3, 'cust_3']]),
  users: new Map([[1, 'usr_1']]),
  sales: new Map([[42, 'sl_42']]),
};
const revMaps = {
  products: new Map([['inst_p7', 7], ['prd_gro_1', 8]]),
  product_variants: new Map([['var_a', 11]]),
  customers: new Map([['cust_3', 3]]),
  users: new Map([['usr_1', 1]]),
  sales: new Map([['sl_42', 42]]),
};

test('product round-trip preserves key fields and embeds variants', () => {
  const spec = SPEC_BY_SYNC_KEY.products;
  const row = {
    id: 7, sync_id: 'inst_p7', name: 'Daal Chana', sku: 'GRO-1', barcode: '8901',
    category: 'Pulses', unit: 'kg', purchase_rate: 240, sale_rate: 290, mrp: 300,
    stock_qty: 120, min_stock: 10, is_active: true, pack: 'grocery',
    created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-02T00:00:00.000Z',
  };
  const kids = { variants: [{ id: 11, sync_id: 'var_a', product_id: 7, variant_name: '1kg', price: 290, wholesale_price: 270, stock_qty: 120, barcode: '89011' }] };
  const sync = toSyncRow(spec, row, idMaps, kids);
  assert.equal(sync.id, 'inst_p7');
  assert.equal(sync.sale_rate, 290);
  assert.equal(sync.variants[0].id, 'var_a');
  assert.equal(sync.variants[0].price, 290);
  const back = fromSyncRow(spec, sync, revMaps);
  assert.equal(back.name, 'Daal Chana');
  assert.equal(back.stock_qty, 120);
  const kidBack = childFromSync(spec.children.variants, sync.variants[0], revMaps);
  assert.equal(kidBack.variant_name, '1kg');
  assert.equal(kidBack.stock_qty, 120);
});

test('sale round-trip: items/payments embedded, FKs translated', () => {
  const spec = SPEC_BY_SYNC_KEY.sales_cache;
  const row = {
    id: 42, sync_id: 'sl_42', client_uuid: 'uuid-42', invoice_no: 'INV-20261220-0001',
    customer_id: 3, customer_name: 'Bismillah Store', cashier_id: 1,
    subtotal: 580, discount: 0, tax: 0, total: 580, payment_method: 'cash',
    tendered: 600, change: 20, paid_amount: 580, due_amount: 0,
    returned_total: 0, return_status: null, voided: false,
    created_at: '2026-12-20T05:00:00.000Z', updated_at: '2026-12-20T05:00:00.000Z',
  };
  const kids = {
    items: [{ id: 99, sync_id: 'it_99', sale_id: 42, product_id: 7, variant_id: 11, qty: 2, rate: 290, total: 580, unit_multiplier: 1, serial_no: null, returned_qty: 0 }],
    payments: [{ id: 5, sync_id: 'pay_5', sale_id: 42, method: 'cash', amount: 580, created_at: '2026-12-20T05:00:00.000Z' }],
  };
  const sync = toSyncRow(spec, row, idMaps, kids);
  assert.equal(sync.customer_id, 'cust_3');
  assert.equal(sync.items[0].product_id, 'inst_p7');
  assert.equal(sync.items[0].variant_id, 'var_a');
  assert.equal(sync.payments[0].amount, 580);
  const back = fromSyncRow(spec, sync, revMaps);
  assert.equal(back.customer_id, 3);
  assert.equal(back.total, 580);
  const itemBack = childFromSync(spec.children.items, sync.items[0], revMaps);
  assert.equal(itemBack.product_id, 7);
  assert.equal(itemBack.variant_id, 11);
  assert.equal(itemBack.qty, 2);
});

test('khata ledger round-trip keeps debit/credit and customer link', () => {
  const spec = SPEC_BY_SYNC_KEY.customer_ledger;
  const row = { id: 9, sync_id: 'led_9', customer_id: 3, date: '2026-12-20', ref: 'INV-1', debit: 580, credit: 0, note: 'Sale', method: 'credit', created_at: '2026-12-20T05:00:00.000Z', updated_at: '2026-12-20T05:00:00.000Z' };
  const sync = toSyncRow(spec, row, idMaps);
  assert.equal(sync.customer_id, 'cust_3');
  assert.equal(sync.debit, 580);
  const back = fromSyncRow(spec, sync, revMaps);
  assert.equal(back.customer_id, 3);
  assert.equal(back.credit, 0);
});

test('passthrough preserves fields the backend does not model', () => {
  const spec = SPEC_BY_SYNC_KEY.products;
  const base = { id: 'p1', name: 'Old', sale_rate: 100, warehouse_stocks: { wh_shop: 5 }, secondary_unit: '25kg Bag', variants: [{ id: 'v1', size: 'L', stock_qty: 3 }] };
  const mapped = { id: 'p1', name: 'New', sale_rate: 120, variants: [{ id: 'v1', stock_qty: 2 }] };
  const merged = mergePassthrough(spec, mapped, base);
  assert.equal(merged.name, 'New');
  assert.deepEqual(merged.warehouse_stocks, { wh_shop: 5 });
  assert.equal(merged.secondary_unit, '25kg Bag');
  assert.equal(merged.variants[0].size, 'L');
  assert.equal(merged.variants[0].stock_qty, 2);
});

test('sale merge: void is terminal, returns never decrease, payments union', () => {
  const base = { id: 's1', total: 1000, paid_amount: 400, due_amount: 600, returned_total: 0, voided: false, updated_at: '2026-12-20T01:00:00Z', items: [{ product_id: 'p1', qty: 2, returned_qty: 0 }], payments: [{ method: 'cash', amount: 400, created_at: '2026-12-20' }] };
  const local = { ...base, voided: true, updated_at: '2026-12-20T02:00:00Z' };
  const remote = { ...base, returned_total: 300, return_status: 'partial', paid_amount: 1000, due_amount: 0, updated_at: '2026-12-20T03:00:00Z', items: [{ product_id: 'p1', qty: 2, returned_qty: 1 }], payments: [...base.payments, { method: 'cash', amount: 600, created_at: '2026-12-20' }] };
  const merged = mergeSaleRows(local, remote, base);
  assert.equal(merged.voided, true);
  assert.equal(merged.returned_total, 300);
  assert.equal(merged.items[0].returned_qty, 1);
  assert.equal(merged.paid_amount, 1000);
  assert.equal(merged.due_amount, 0);
});

test('stock delta merge applies both sides sales', () => {
  assert.equal(mergeStockQty({ stock_qty: 90 }, { stock_qty: 95 }, { stock_qty: 100 }), 85);
});

test('row hash is key-order independent', () => {
  assert.equal(rowHash({ a: 1, b: { c: 2 } }), rowHash({ b: { c: 2 }, a: 1 }));
});

test('secret and cloud-sync settings never sync', () => {
  assert.equal(isSyncableSettingKey('store_name'), true);
  assert.equal(isSyncableSettingKey('whatsapp_token'), false);
  assert.equal(isSyncableSettingKey('cloud_sync_license_key'), false);
  assert.equal(isSyncableSettingKey('cloud_sync_domain'), false);
  assert.equal(isSyncableSettingKey('gemini_api_key'), false);
});

test('v2 credential hashes match the web format and verify', () => {
  const h = pinHashV2('Admin', '1234');
  assert.equal(h.length, 64);
  assert.equal(verifyPinV2('admin', '1234', h), true);
  assert.equal(verifyPinV2('admin', '9999', h), false);
  const pw = makePasswordHashV2('secret-password');
  assert.equal(verifyPasswordV2('secret-password', pw), true);
  assert.equal(verifyPasswordV2('wrong-password', pw), false);
});
