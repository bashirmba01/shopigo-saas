import { test } from 'node:test';
import assert from 'node:assert/strict';

import { effectiveSubscriptionStatus, trialExpiryFrom, TRIAL_DAYS } from './subscriptionStatus.js';
import { validPinFormat } from './pinUtil.js';

const NOW = Date.parse('2026-12-20T00:00:00Z');

test('trial expiry is tenant creation + 30 days', () => {
  assert.equal(TRIAL_DAYS, 30);
  assert.equal(trialExpiryFrom('2026-12-19T00:00:00.000Z'), '2027-01-18T00:00:00.000Z');
});

test('live trial reports trial; lapsed trial reports expired', () => {
  assert.equal(
    effectiveSubscriptionStatus({ status: 'trial', expires_at: '2027-01-18T00:00:00Z', tenant_status: 'trial' }, NOW),
    'trial'
  );
  assert.equal(
    effectiveSubscriptionStatus({ status: 'trial', expires_at: '2026-12-01T00:00:00Z', tenant_status: 'trial' }, NOW),
    'expired'
  );
  assert.equal(
    effectiveSubscriptionStatus({ status: 'active', expires_at: '2027-06-01T00:00:00Z', tenant_status: 'active' }, NOW),
    'active'
  );
});

test('suspended tenant and revoked subscription win over dates', () => {
  assert.equal(
    effectiveSubscriptionStatus({ status: 'active', expires_at: '2027-06-01T00:00:00Z', tenant_status: 'suspended' }, NOW),
    'suspended'
  );
  assert.equal(
    effectiveSubscriptionStatus({ status: 'revoked', expires_at: '2027-06-01T00:00:00Z', tenant_status: 'active' }, NOW),
    'revoked'
  );
  assert.equal(effectiveSubscriptionStatus(null, NOW), 'expired');
});

test('PIN format validation', () => {
  assert.equal(validPinFormat('1234'), true);
  assert.equal(validPinFormat('123456'), true);
  assert.equal(validPinFormat('123'), false);
  assert.equal(validPinFormat('abcd'), false);
  assert.equal(validPinFormat(''), false);
  assert.equal(validPinFormat(undefined), false);
});
