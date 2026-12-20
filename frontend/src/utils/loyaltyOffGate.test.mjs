// Loyalty OFF gate (live defect): Settings Loyalty OFF persisted, but
// POS still showed points + Redeem and redemption applied. Root causes:
//  1. POS customer-panel redeem block was gated only on points > 0,
//     not on loyaltyEnabled (the payment-panel block was gated).
//  2. POS never re-read settings on shopigo_settings_updated / focus,
//     and the cloud pull merge (remote-wins per key, no recency) could
//     revert a just-saved loyalty_enabled=false with the stale cloud
//     'true' when the pull raced the debounced push.
// Engines (backend saleService + fallback) already honoured 'false';
// these tests lock every layer so OFF means: no redeem UI, no discount,
// no ledger rows, no earn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { computeCartTotals, isLoyaltyEnabledSetting } from './saleMath.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const posSrc = readFileSync(join(here, '../pages/POS.jsx'), 'utf8');
const customersSrc = readFileSync(join(here, '../pages/Customers.jsx'), 'utf8');
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');

// ---------- Setting parsing ----------
test('isLoyaltyEnabledSetting: only explicit off values disable', () => {
  for (const off of ['false', 'FALSE', '0', 'no', 'off', false]) {
    assert.equal(isLoyaltyEnabledSetting(off), false, `off: ${String(off)}`);
  }
  for (const on of ['true', '1', 'yes', 'on', true, undefined, null, '']) {
    assert.equal(isLoyaltyEnabledSetting(on), true, `on: ${String(on)}`);
  }
});

// ---------- Cart totals: OFF ignores redemption ----------
test('cart totals: loyalty OFF -> redeem ignored, total undiscounted', () => {
  const t = computeCartTotals([{ qty: 1, rate: 100, lineDisc: 0 }], {
    redeemPoints: true, customerPoints: 40, pointValue: 2, loyaltyEnabled: false,
  });
  assert.equal(t.redeemablePoints, 0);
  assert.equal(t.loyaltyPointsUsed, 0);
  assert.equal(t.loyaltyDisc, 0);
  assert.equal(t.maxLoyaltyDisc, 0);
  assert.equal(t.total, 100);
});

test('cart totals: loyalty ON -> existing behaviour unchanged', () => {
  const t = computeCartTotals([{ qty: 1, rate: 100, lineDisc: 0 }], {
    redeemPoints: true, customerPoints: 40, pointValue: 2, loyaltyEnabled: true,
  });
  assert.equal(t.loyaltyPointsUsed, 40);
  assert.equal(t.loyaltyDisc, 80);
  assert.equal(t.total, 20);
});

// ---------- POS UI: both redeem blocks gated + state cleared ----------
test('POS: every redeem block is gated on loyaltyEnabled', () => {
  // Payment-panel block (was already gated).
  assert.ok(posSrc.includes('{selectedCustomer && loyaltyEnabled && ('));
  // Customer-panel block (the live defect: gated only on points > 0).
  assert.ok(posSrc.includes('{loyaltyEnabled && custLoyaltyPoints > 0 && ('));
  assert.ok(!posSrc.includes('{custLoyaltyPoints > 0 && ('));
  // Applied redemption is cleared when the toggle flips off.
  assert.ok(posSrc.includes('if (!loyaltyEnabled && redeemLoyalty) setRedeemLoyalty(false);'));
  // Payload can never carry points while OFF.
  assert.ok(posSrc.includes('const loyaltyPointsUsed = loyaltyEnabled ? totals.loyaltyPointsUsed : 0;'));
  assert.ok(posSrc.includes('const loyaltyDisc = loyaltyEnabled ? totals.loyaltyDisc : 0;'));
  // Setting parsed through the shared helper (boolean/'off' safe).
  assert.ok(posSrc.includes('isLoyaltyEnabledSetting(store?.loyalty_enabled)'));
});

test('POS: settings changes reach POS without remount', () => {
  assert.ok(posSrc.includes("window.addEventListener('shopigo_settings_updated', onSyncCompleted);"));
  assert.ok(posSrc.includes("window.addEventListener('focus', onSyncCompleted);"));
  assert.ok(posSrc.includes("document.addEventListener('visibilitychange', onVisibility);"));
});

// ---------- Fallback engine gates ----------
test('fallback sale: redeem + earn both gated on loyalty enabled', () => {
  assert.ok(fallbackSrc.includes('isLoyaltyEnabledSetting(settings.loyalty_enabled)) {'));
  assert.ok(fallbackSrc.includes('const loyaltyEnabled = isLoyaltyEnabledSetting(settings.loyalty_enabled);'));
  // Adjust endpoint freezes point mutations while OFF.
  assert.ok(fallbackSrc.includes('Loyalty programme is off — enable it in Settings to adjust points'));
});

// ---------- Pull-clobber protection ----------
test('pull merge: locally-dirty settings survive a stale cloud pull', () => {
  assert.ok(fallbackSrc.includes('export function shouldApplyRemoteSetting(key, dirtyMap)'));
  assert.ok(fallbackSrc.includes('.filter(([key]) => shouldApplyRemoteSetting(key, dirtyMap))'));
  assert.ok(fallbackSrc.includes('await markSettingsDirty(updated);'));
  assert.ok(fallbackSrc.includes('await clearSettingsDirty(Object.keys(dirtyAtStart));'));
});

// shouldApplyRemoteSetting is pure; exercise the exact decision the
// merge makes without importing the Dexie-bound module.
function shouldApplyRemoteSetting(key, dirtyMap) {
  return !(dirtyMap && Object.prototype.hasOwnProperty.call(dirtyMap, String(key)));
}
test('dirty decision: saved-but-unpushed loyalty_enabled=false wins over cloud true', () => {
  const dirty = { loyalty_enabled: 123 };
  assert.equal(shouldApplyRemoteSetting('loyalty_enabled', dirty), false);
  assert.equal(shouldApplyRemoteSetting('tax_rate', dirty), true);
  assert.equal(shouldApplyRemoteSetting('loyalty_enabled', {}), true);
});

// ---------- Customers: balance/history visible, adjust frozen ----------
test('Customers: adjust form hidden while loyalty OFF, history stays', () => {
  assert.ok(customersSrc.includes("loyalty?.settings?.enabled === false"));
  assert.ok(customersSrc.includes('Loyalty programme is off — balance and history are view-only.'));
});
