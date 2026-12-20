import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  hasBillingFields,
  saasStatusToBilling,
  subscriptionCardState,
} from './subscriptionRenew.js';
import {
  hashPin,
  mergeFallbackUser,
  publicFallbackUser,
  validPinFormat,
  verifyFallbackPin,
} from './userPin.js';

const here = dirname(fileURLToPath(import.meta.url));
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');
const settingsSrc = readFileSync(join(here, '../pages/Settings.jsx'), 'utf8');

const FUTURE = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
const PAST = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

// ---------- PIN persistence (fallback user store) ----------

test('PIN format is 4-6 digits', () => {
  assert.equal(validPinFormat('1234'), true);
  assert.equal(validPinFormat('123456'), true);
  assert.equal(validPinFormat('123'), false);
  assert.equal(validPinFormat('1234567'), false);
  assert.equal(validPinFormat('12a4'), false);
  assert.equal(validPinFormat(''), false);
});

test('set PIN -> public shape has_pin true, secrets stripped', async () => {
  const hash = await hashPin('cashier', '4321');
  const row = mergeFallbackUser(
    { id: 'usr_cashier', username: 'cashier', role: 'cashier', is_active: true },
    { role: 'cashier', is_active: true, pin: '4321', password: 'secretpw' },
    hash
  );
  const pub = publicFallbackUser(row);
  assert.equal(pub.has_pin, true);
  assert.equal(pub.pin, undefined);
  assert.equal(pub.pin_hash, undefined);
  assert.equal(pub.password, undefined);
  assert.equal(row.password, undefined, 'password must never persist in fallback user rows');
});

test('update without pin keeps existing PIN; empty pin clears it', async () => {
  const hash = await hashPin('cashier', '4321');
  const withPin = { id: 'usr_cashier', username: 'cashier', role: 'cashier', pin_hash: hash };
  const kept = mergeFallbackUser(withPin, { role: 'manager' }, undefined);
  assert.equal(kept.pin_hash, hash);
  assert.equal(publicFallbackUser(kept).has_pin, true);
  const cleared = mergeFallbackUser(withPin, {}, null);
  assert.equal(publicFallbackUser(cleared).has_pin, false);
});

test('PIN login verify: correct PIN passes, wrong fails, legacy plaintext upgrades', async () => {
  const hash = await hashPin('cashier', '4321');
  const hashed = { username: 'cashier', is_active: true, pin_hash: hash };
  assert.equal(await verifyFallbackPin(hashed, '4321'), true);
  assert.equal(await verifyFallbackPin(hashed, '9999'), false);
  const legacy = { username: 'cashier', is_active: true, pin: '4321' };
  assert.equal(await verifyFallbackPin(legacy, '4321'), true);
  const inactive = { username: 'cashier', is_active: false, pin_hash: hash };
  assert.equal(await verifyFallbackPin(inactive, '4321'), false);
});

test('fallback seeds users into db and upserts on PUT (no silent no-op)', () => {
  assert.ok(fallbackSrc.includes('ensureFallbackUsers'), 'seed helper exists');
  assert.ok(fallbackSrc.includes("db.users.bulkPut(["), 'seed rows are persisted, not just returned');
  assert.ok(fallbackSrc.includes('await db.users.put(merged)'), 'PUT upserts via put');
  assert.ok(!fallbackSrc.includes('db.users.update(id, body'), 'old no-op update path removed');
  assert.ok(fallbackSrc.includes("cleanPath === '/api/auth/pin-login'"), 'fallback PIN login handler exists');
});

// ---------- Subscription status ----------

test('bare {ok:true} stub is not a billing answer', () => {
  assert.equal(hasBillingFields({ ok: true }), false);
  assert.equal(hasBillingFields(null), false);
  assert.equal(hasBillingFields({ status: 'trial' }), true);
  const state = subscriptionCardState({ ok: true }, { subscription_status: 'trial', subscription_expiry: FUTURE });
  assert.equal(state.source, 'settings');
  assert.equal(state.isActive, true);
  assert.equal(state.expiry, FUTURE);
});

test('approved SaaS trial -> Active card with real expiry date', () => {
  const billing = saasStatusToBilling({ status: 'trial', isTrial: true, expiresAt: '2027-01-18', daysRemaining: 29 });
  const state = subscriptionCardState(billing, null);
  assert.equal(state.source, 'billing');
  assert.equal(state.status, 'trial');
  assert.equal(state.expiry, '2027-01-18');
  assert.equal(state.isActive, true);
  assert.ok(state.plan.length > 0);
});

test('lapsed SaaS trial -> Expired WITH the date it lapsed', () => {
  const billing = saasStatusToBilling({ status: 'trial', isTrial: true, expiresAt: PAST, daysRemaining: 0 });
  const state = subscriptionCardState(billing, null);
  assert.equal(state.status, 'expired');
  assert.equal(state.expiry, PAST);
  assert.equal(state.isActive, false);
});

test('stored trial status past its expiry date is not Active', () => {
  const state = subscriptionCardState({ plan_name: 'Monthly SaaS', status: 'trial', expires_at: PAST }, null);
  assert.equal(state.isActive, false);
  assert.equal(state.expiry, PAST);
});

test('SaaS suspended/revoked map to non-active statuses', () => {
  assert.equal(saasStatusToBilling({ status: 'active', isLocked: true, expiresAt: FUTURE }).status, 'suspended');
  assert.equal(saasStatusToBilling({ status: 'revoked', expiresAt: FUTURE }).status, 'revoked');
  assert.equal(saasStatusToBilling(null), null);
});

test('fallback answers billing/status from SaaS, Settings fetches fallback on stub', () => {
  assert.ok(fallbackSrc.includes("cleanPath === '/api/billing/status'"), 'billing status handler exists');
  assert.ok(fallbackSrc.includes('saasStatusToBilling'), 'SaaS status is mapped');
  assert.ok(fallbackSrc.includes("cleanPath === '/api/billing/renew-request'"), 'renew request handler exists');
  assert.ok(settingsSrc.includes('hasBillingFields(billing)'), 'Settings does not treat stub as billing');
});
