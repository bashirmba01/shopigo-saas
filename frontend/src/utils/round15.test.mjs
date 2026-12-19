import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  buildRenewRequest,
  submitRenewRequest,
  subscriptionCardState,
} from './subscriptionRenew.js';
import { contrastRatio, CONTRAST_PAIRS, WCAG_AA_NORMAL } from './contrast.js';

const here = dirname(fileURLToPath(import.meta.url));
const settingsSrc = readFileSync(join(here, '../pages/Settings.jsx'), 'utf8');
const receiptSrc = readFileSync(join(here, '../components/Receipt.jsx'), 'utf8');

// ---------- D1: renewal must never fake-succeed ----------

test('D1 buildRenewRequest validates months and trims ref', () => {
  assert.deepEqual(buildRenewRequest(3, '  TXN-9 '), { months: 3, ref: 'TXN-9' });
  assert.deepEqual(buildRenewRequest(1, ''), { months: 1, ref: undefined });
  assert.throws(() => buildRenewRequest(0), /months/);
  assert.throws(() => buildRenewRequest(2.5), /months/);
  assert.throws(() => buildRenewRequest(99), /months/);
});

test('D1 submitRenewRequest files a request and never reports renewed', async () => {
  const calls = [];
  const fakeApi = async (months, ref) => {
    calls.push({ months, ref });
    return { id: 7, status: 'pending' };
  };
  const outcome = await submitRenewRequest(fakeApi, 6, 'JC-123');
  assert.deepEqual(calls, [{ months: 6, ref: 'JC-123' }]);
  assert.equal(outcome.kind, 'request-sent');
  assert.notEqual(outcome.kind, 'renewed');
  assert.equal(outcome.request.status, 'pending');
});

test('D1 Settings source has no fake-renew path left', () => {
  assert.ok(!settingsSrc.includes("subscription_status: 'active'"), 'must not flip subscription_status locally');
  assert.ok(!settingsSrc.includes("t('cfg.renewed')"), 'must not toast "Subscription renewed"');
  assert.ok(settingsSrc.includes('submitRenewRequest'), 'must file a billing renewal request');
});

test('D1 subscription card state comes from billing status first', () => {
  const fromBilling = subscriptionCardState(
    { plan_name: 'Monthly SaaS', status: 'trial', expires_at: '2027-01-18' },
    { subscription_status: 'active', subscription_expiry: '1999-01-01' }
  );
  assert.equal(fromBilling.source, 'billing');
  assert.equal(fromBilling.expiry, '2027-01-18');
  assert.equal(fromBilling.isActive, true);
  const fallback = subscriptionCardState(null, { subscription_status: 'expired' });
  assert.equal(fallback.source, 'settings');
  assert.equal(fallback.isActive, false);
});

// ---------- D2: contrast token pairs meet WCAG AA ----------

test('D2 every UI token pair meets WCAG AA (4.5:1)', () => {
  for (const pair of CONTRAST_PAIRS) {
    const ratio = contrastRatio(pair.fg, pair.bg);
    assert.ok(
      ratio >= WCAG_AA_NORMAL,
      `${pair.name}: ${pair.fg} on ${pair.bg} = ${ratio.toFixed(2)}:1 (< ${WCAG_AA_NORMAL})`
    );
  }
});

test('D2 contrastRatio sanity: black/white is 21:1, white/white is 1:1', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.1);
  assert.ok(Math.abs(contrastRatio('#ffffff', '#ffffff') - 1) < 0.001);
});

// ---------- D4: receipt preview follows the paper-size toggle ----------

test('D4 Receipt switches format from the format prop both ways', () => {
  assert.ok(receiptSrc.includes("activeFormat === 'A4'"), 'A4 branch exists');
  assert.ok(receiptSrc.includes('format ||'), 'explicit format prop wins over stored paper size');
});

test('D4 Settings preview renders Receipt with the live paperSize', () => {
  assert.ok(settingsSrc.includes('format={paperSize}'), 'preview must pass paperSize as format');
  assert.ok(
    !settingsSrc.includes('<CashMemoInvoice\n                  sale={{'),
    'preview must not hard-render the A4 cash memo regardless of toggle'
  );
});

// ---------- D3/D5/D7 source guards ----------

test('D3 users table reads has_pin (API field), not u.pin', () => {
  assert.ok(settingsSrc.includes('u.has_pin'), 'table must use has_pin');
  assert.ok(!settingsSrc.includes("u.pin ? '••••'"), 'old u.pin check must be gone');
});

test('D5 Settings store name falls back to the tenant name in localStorage', () => {
  assert.ok(
    settingsSrc.includes("s?.store_name || localStorage.getItem('shopigo_store_name')"),
    'store name must fall back when the setting is blank'
  );
});

test('D7 role labels resolve for order_booker/distributor with fallback', () => {
  assert.ok(settingsSrc.includes('ROLE_LABELS'), 'role label fallback map exists');
  const i18n = readFileSync(join(here, '../i18n.js'), 'utf8');
  assert.ok(i18n.includes("'cfg.role.order_booker'"), 'i18n en order_booker label');
  assert.ok(i18n.includes("'cfg.role.distributor'"), 'i18n en distributor label');
});
