import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  SUBSCRIPTION_GRACE_DAYS,
  saasStatusToBilling,
  subscriptionCardState,
  subscriptionGateState,
} from './subscriptionRenew.js';

const here = dirname(fileURLToPath(import.meta.url));
const appSrc = readFileSync(join(here, '../App.jsx'), 'utf8');
const apiSrc = readFileSync(join(here, '../api.js'), 'utf8');
const expiredSrc = readFileSync(join(here, '../pages/SubscriptionExpired.jsx'), 'utf8');
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0); // 2026-12-19, the live incident date
const FUTURE = '2027-01-18'; // qa-test-shop-dec2026 trial expiry from live evidence
const PAST_BEYOND_GRACE = new Date(NOW - (SUBSCRIPTION_GRACE_DAYS + 3) * DAY).toISOString().slice(0, 10);
const PAST_WITHIN_GRACE = new Date(NOW - 2 * DAY).toISOString().slice(0, 10);

// ---------- the live bug: future-expiry trial was gated ----------

test('future-expiry trial tenant is NOT gated (live regression)', () => {
  const billing = saasStatusToBilling({
    status: 'trial',
    isTrial: true,
    expiresAt: FUTURE,
    daysRemaining: 30,
  });
  assert.equal(billing.status, 'trial');
  const card = subscriptionCardState(billing, null);
  const gate = subscriptionGateState(card, NOW);
  assert.equal(gate.gated, false);
  assert.equal(gate.reason, 'trial');
});

test('settings mirror "trial" + future expiry is NOT gated', () => {
  const card = subscriptionCardState(null, {
    subscription_status: 'trial',
    subscription_expiry: FUTURE,
    subscription_plan: '1-Month Free Trial',
  });
  assert.equal(subscriptionGateState(card, NOW).gated, false);
});

test('future-expiry active tenant is NOT gated', () => {
  const card = subscriptionCardState(null, {
    subscription_status: 'active',
    subscription_expiry: FUTURE,
  });
  const gate = subscriptionGateState(card, NOW);
  assert.equal(gate.gated, false);
  assert.equal(gate.reason, 'active');
});

// ---------- truly expired still gates ----------

test('past expiry beyond grace gates, whatever the status string says', () => {
  for (const status of ['trial', 'active', 'expired']) {
    const card = subscriptionCardState(null, {
      subscription_status: status,
      subscription_expiry: PAST_BEYOND_GRACE,
    });
    const gate = subscriptionGateState(card, NOW);
    assert.equal(gate.gated, true, `status ${status} past grace must gate`);
    assert.equal(gate.reason, 'expired');
  }
});

test('within the 7-day grace window the app stays open', () => {
  const card = subscriptionCardState(null, {
    subscription_status: 'trial',
    subscription_expiry: PAST_WITHIN_GRACE,
  });
  const gate = subscriptionGateState(card, NOW);
  assert.equal(gate.gated, false);
  assert.equal(gate.reason, 'grace');
});

test('revoked/suspended gate immediately, even with a future expiry', () => {
  for (const status of ['revoked', 'suspended']) {
    const card = subscriptionCardState(null, {
      subscription_status: status,
      subscription_expiry: FUTURE,
    });
    const gate = subscriptionGateState(card, NOW);
    assert.equal(gate.gated, true, `${status} must gate`);
    assert.equal(gate.reason, status);
  }
});

// ---------- stale mirror self-heal ----------

test('stale "expired" mirror with a future expiry does not gate (date wins)', () => {
  const card = subscriptionCardState(null, {
    subscription_status: 'expired',
    subscription_expiry: FUTURE,
  });
  assert.equal(subscriptionGateState(card, NOW).gated, false);
});

test('SaaS billing overrides a stale expired settings mirror', () => {
  const staleSettings = {
    subscription_status: 'expired',
    subscription_expiry: PAST_BEYOND_GRACE,
    subscription_plan: '1-Month Free Trial',
  };
  const billing = saasStatusToBilling({
    status: 'trial',
    isTrial: true,
    expiresAt: FUTURE,
    daysRemaining: 30,
  });
  const card = subscriptionCardState(billing, staleSettings);
  assert.equal(card.source, 'billing');
  assert.equal(subscriptionGateState(card, NOW).gated, false);
});

test('no expiry date: status string decides', () => {
  assert.equal(
    subscriptionGateState(subscriptionCardState(null, { subscription_status: 'expired' }), NOW).gated,
    true
  );
  assert.equal(
    subscriptionGateState(subscriptionCardState(null, { subscription_status: 'trial' }), NOW).gated,
    false
  );
  assert.equal(subscriptionGateState({ status: 'active', expiry: 'lifetime' }, NOW).gated, false);
});

// ---------- wiring: gate, settings exemption, logout escape ----------

test('App gate is date-aware and keeps Settings reachable when gated', () => {
  assert.match(appSrc, /subscriptionGateState\(card\)/);
  assert.doesNotMatch(appSrc, /subscription_status \|\| 'active'\) === 'active'/);
  assert.match(appSrc, /p === '\/settings'/);
  assert.match(appSrc, /billingApi\.status\(\)/);
});

test('api 402 handler does not bounce the Settings page away', () => {
  assert.match(apiSrc, /'\/subscription-expired', '\/settings'/);
});

test('expired screen always offers Settings + Log out, and tells the truth when active', () => {
  assert.match(expiredSrc, /doLogout/);
  assert.match(expiredSrc, /common\.logout/);
  assert.match(expiredSrc, /navigate\('\/settings'\)/);
  assert.match(expiredSrc, /subscriptionGateState\(subscriptionCardState\(sub, null\)\)/);
  assert.match(expiredSrc, /sub\.activeTitle/);
  assert.match(expiredSrc, /sub\.goDashboard/);
});

test('settings map self-heals the subscription mirror from the SaaS record', () => {
  assert.match(fallbackSrc, /Self-heal a stale subscription mirror/);
  assert.match(fallbackSrc, /map\.subscription_status = billing\.status/);
});
