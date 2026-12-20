// Retest regression tests (2026-12-20 live retest defects):
//  1. POS sale recorded but UI toasted "item is not defined" — the
//     fallback sale handler referenced loop-scoped `item`/`pid` AFTER
//     the stock-deduction loop closed.
//  2. Sales return rejected valid quantities — the refund matcher
//     required request `name` equality, but the submit payload never
//     carried `name` (nor line_index), so no line ever matched.
//  3. Renewal queued while Online with "back online" wording — queue
//     reasons now drive honest outcomes (auth/server/offline).
//  4. Loyalty settings had no UI — Settings Business tab now exposes
//     the loyalty_* keys the engines consume.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { computeRefund } from './saleMath.mjs';
import { renewOutcome } from './subscriptionRenew.js';

const here = dirname(fileURLToPath(import.meta.url));
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');
const salesSrc = readFileSync(join(here, '../pages/Sales.jsx'), 'utf8');
const settingsSrc = readFileSync(join(here, '../pages/Settings.jsx'), 'utf8');
const i18nSrc = readFileSync(join(here, '../i18n.js'), 'utf8');
const saasSvcSrc = readFileSync(join(here, '../services/saasSubscriptionService.js'), 'utf8');

// ---------- Defect 1: serial block inside the deduction loop ----------
test('fallback sale: serial registry block is inside the per-item loop', () => {
  const start = fallbackSrc.indexOf('// All validations passed — now persist the sale, then deduct stock.');
  const end = fallbackSrc.indexOf('// Persist FEFO batch stamps onto the saved sale items');
  assert.ok(start > 0 && end > start, 'sale persist segment found');
  const seg = fallbackSrc.slice(start, end);
  const loopAt = seg.indexOf('for (const item of body.items)');
  const serialAt = seg.indexOf('if (item.serial_no)');
  assert.ok(loopAt >= 0, 'deduction loop present');
  assert.ok(serialAt > loopAt, 'serial block after loop opens');
  // The loop must close AFTER the serial block: between loop open and
  // the segment end there is exactly one `for (const item` and the
  // serial block precedes the final loop-closing braces.
  const afterSerial = seg.slice(serialAt);
  assert.match(afterSerial, /\}\s*\}\s*$/s, 'segment ends with loop + if-array closes after serial block');
  // Regression shape: loop closed immediately before the serial block.
  assert.doesNotMatch(seg, /\}\s*\n\s*if \(item\.serial_no\) \{[^}]*where\('serial_no'\)/s, 'old out-of-loop serial shape absent');
  assert.match(seg, /MUST stay inside the per-item loop/, 'guard comment present');
});

// ---------- Defect 2: return matcher accepts the real submit payload ----------
// Retest vectors: INV-20261220-0001 Daal 0.5kg variant Rs 130 paid;
// INV-20261220-0003 Sugar 1 x Rs 145 paid. Refund must equal paid.
const DAAL_SALE = {
  total: 130,
  due_amount: 0,
  returned_total: 0,
  items: [
    { product_id: 'p_daal', variant_id: 'v_daal_500g', name: 'Pulses & Daal Collection', qty: 0.5, rate: 260, line_discount: 0, returned_qty: 0, unit_multiplier: 1 },
  ],
};
const SUGAR_SALE = {
  total: 145,
  due_amount: 0,
  returned_total: 0,
  items: [
    { product_id: 'p_sugar', variant_id: null, name: 'Sugar', qty: 1, rate: 145, line_discount: 0, returned_qty: 0, unit_multiplier: 1 },
  ],
};

test('return: submit payload WITHOUT line_index/name matches (retest Daal 0.5kg)', () => {
  // Exact shape Sales.jsx submitted before the fix.
  const r = computeRefund({
    sale: DAAL_SALE,
    requests: [{ product_id: 'p_daal', variant_id: 'v_daal_500g', variant_name: '500g', qty: 0.5, rate: 260, condition: 'good', serial_no: '' }],
  });
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].qty, 0.5);
  assert.equal(r.lines[0].variant_id, 'v_daal_500g');
  assert.equal(r.refundTotal, 130);
  assert.equal(r.cashPart, 130);
});

test('return: submit payload WITHOUT line_index/name matches (retest Sugar)', () => {
  const r = computeRefund({
    sale: SUGAR_SALE,
    requests: [{ product_id: 'p_sugar', variant_id: null, variant_name: '', qty: 1, rate: 145, condition: 'good', serial_no: '' }],
  });
  assert.equal(r.lines.length, 1);
  assert.equal(r.refundTotal, 145);
});

test('return: line_index payload (post-fix modal) matches exactly', () => {
  const r = computeRefund({
    sale: DAAL_SALE,
    requests: [{ line_index: 0, name: 'Pulses & Daal Collection', product_id: 'p_daal', variant_id: 'v_daal_500g', qty: 0.5, condition: 'good' }],
  });
  assert.equal(r.refundTotal, 130);
});

test('return: legacy line without variant_id + picked variant matches', () => {
  const sale = { total: 950, due_amount: 0, returned_total: 0, items: [
    { product_id: 'p_kurta', variant_id: null, name: 'Kurta', qty: 1, rate: 950, line_discount: 0, returned_qty: 0 },
  ] };
  const r = computeRefund({ sale, requests: [{ product_id: 'p_kurta', variant_id: 'v_m_black', qty: 1 }] });
  assert.equal(r.lines.length, 1);
  assert.equal(r.refundTotal, 950);
});

test('return: duplicate product lines consume distinct requests', () => {
  const sale = { total: 300, due_amount: 0, returned_total: 0, items: [
    { product_id: 'p_tea', variant_id: null, name: 'Tea', qty: 1, rate: 100, line_discount: 0, returned_qty: 0 },
    { product_id: 'p_tea', variant_id: null, name: 'Tea', qty: 1, rate: 200, line_discount: 0, returned_qty: 0 },
  ] };
  const one = computeRefund({ sale, requests: [{ product_id: 'p_tea', qty: 1 }] });
  assert.equal(one.lines.length, 1);
  assert.equal(one.lines[0].index, 0);
  const both = computeRefund({ sale, requests: [{ product_id: 'p_tea', qty: 1 }, { product_id: 'p_tea', qty: 1 }] });
  assert.equal(both.lines.length, 2);
  assert.equal(both.refundTotal, 300);
});

test('return: wrong product still yields no lines (validation stays honest)', () => {
  const r = computeRefund({ sale: SUGAR_SALE, requests: [{ product_id: 'p_other', qty: 1 }] });
  assert.equal(r.lines.length, 0);
  assert.equal(r.refundTotal, 0);
});

test('return: serial request only matches its own line', () => {
  const sale = { total: 2000, due_amount: 0, returned_total: 0, items: [
    { product_id: 'p_phone', variant_id: null, name: 'Phone', qty: 1, rate: 1000, line_discount: 0, returned_qty: 0, serial_no: 'IMEI-1' },
    { product_id: 'p_phone', variant_id: null, name: 'Phone', qty: 1, rate: 1000, line_discount: 0, returned_qty: 0, serial_no: 'IMEI-2' },
  ] };
  const r = computeRefund({ sale, requests: [{ product_id: 'p_phone', qty: 1, serial_no: 'IMEI-2' }] });
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].index, 1);
  assert.equal(r.lines[0].serial_no, 'IMEI-2');
});

test('Sales submit payload carries line_index + name', () => {
  assert.match(salesSrc, /line_index: l\.line_index/);
  assert.match(salesSrc, /name: l\.name/);
});

// ---------- Defect 3: renew queue reasons drive honest wording ----------
test('renew outcome: queued reasons map to honest kinds', () => {
  assert.equal(renewOutcome({ delivered: 'queued', queueReason: 'offline' }), 'queued');
  assert.equal(renewOutcome({ delivered: 'queued', queueReason: 'network' }), 'queued');
  assert.equal(renewOutcome({ delivered: 'queued', queueReason: 'auth' }), 'queued-auth');
  assert.equal(renewOutcome({ delivered: 'queued', queueReason: 'server' }), 'queued-retry');
  assert.equal(renewOutcome({ delivered: 'queued', queueReason: 'local' }), 'queued-retry');
  assert.equal(renewOutcome({ delivered: 'queued' }), 'queued');
  assert.equal(renewOutcome({ delivered: 'sent' }), 'request-sent');
  assert.equal(renewOutcome({ delivered: 'already-pending' }), 'already-pending');
});

test('renew delivery: auth queue + network catch + reason propagation wired', () => {
  assert.match(fallbackSrc, /queueReason: 'auth'/);
  assert.match(fallbackSrc, /queueReason: 'network'/);
  assert.match(fallbackSrc, /queueReason: 'server'/);
  assert.match(fallbackSrc, /queueReason: 'offline'/);
  assert.match(fallbackSrc, /delivered, queueReason, requestId, alreadyPending/);
  assert.match(settingsSrc, /'sub\.requestQueuedAuth'/);
  assert.match(settingsSrc, /'sub\.requestQueuedRetry'/);
  assert.match(i18nSrc, /'sub\.requestQueuedAuth': 'Renewal request saved — please sign out and sign in again/);
  assert.match(i18nSrc, /'sub\.requestQueuedRetry': 'Renewal request saved — it will be sent automatically shortly/);
});

test('saas status sync never clobbers a stored license key', () => {
  assert.match(saasSvcSrc, /licenseKey: data\.licenseKey \|\| prev\?\.licenseKey \|\| ''/);
});

// ---------- Defect 4: loyalty settings UI wired to engine keys ----------
test('Settings exposes loyalty controls wired to loyalty_* keys', () => {
  for (const key of ['loyalty_enabled', 'loyalty_rate', 'loyalty_point_value', 'loyalty_min_redeem', 'loyalty_expiry_days']) {
    assert.match(settingsSrc, new RegExp(`${key}:`), `save payload carries ${key}`);
    assert.match(settingsSrc, new RegExp(`s\\?\\.${key}`), `load reads ${key}`);
  }
  assert.match(settingsSrc, /Enable loyalty points/);
  assert.match(settingsSrc, /Loyalty Points Settings/);
});
