import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  hashPassword,
  makePasswordHash,
  mergeFallbackUser,
  publicFallbackUser,
  shouldProvisionSeedPassword,
  verifyFallbackPassword,
} from './userPin.js';

const here = dirname(fileURLToPath(import.meta.url));
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');
const userPinSrc = readFileSync(join(here, './userPin.js'), 'utf8');

// ---------- password hash primitives ----------

test('password hash roundtrip: correct password verifies, wrong rejected', async () => {
  const pair = await makePasswordHash('correct horse battery');
  const row = { username: 'admin', is_active: true, ...pair };
  assert.equal(await verifyFallbackPassword(row, 'correct horse battery'), true);
  assert.equal(await verifyFallbackPassword(row, 'wrong password'), false);
  assert.equal(await verifyFallbackPassword(row, ''), false);
});

test('password salts are random per hash (no shared/default hash)', async () => {
  const a = await makePasswordHash('same-password');
  const b = await makePasswordHash('same-password');
  assert.notEqual(a.password_salt, b.password_salt);
  assert.notEqual(a.password_hash, b.password_hash);
  assert.equal(a.password_hash, await hashPassword('same-password', a.password_salt));
});

test('row without password_hash never verifies (seed rows start locked)', async () => {
  const seed = { id: 'usr_admin', username: 'admin', role: 'admin', is_active: true };
  assert.equal(await verifyFallbackPassword(seed, 'admin'), false);
  assert.equal(await verifyFallbackPassword(seed, 'admin123'), false);
  assert.equal(await verifyFallbackPassword({ ...seed, is_active: false, ...(await makePasswordHash('x')) }, 'x'), false);
});

// ---------- seed provisioning / backfill decision ----------

test('backfill: seed row lacking hash is provisionable; existing hash never overwritten', async () => {
  const seed = { id: 'usr_admin', username: 'admin', role: 'admin', is_active: true };
  assert.equal(shouldProvisionSeedPassword(seed, 'admin'), true);
  assert.equal(shouldProvisionSeedPassword(seed, 'cashier'), true);
  const provisioned = { ...seed, ...(await makePasswordHash('tenant-secret')) };
  assert.equal(shouldProvisionSeedPassword(provisioned, 'admin'), false);
  // Non-seed usernames are never auto-provisioned.
  assert.equal(shouldProvisionSeedPassword({ username: 'staff1' }, 'staff1'), false);
  assert.equal(shouldProvisionSeedPassword(null, 'admin'), false);
});

test('fresh fallback login flow: provisioned seed hash logs in, wrong password rejected', async () => {
  // Simulate: seed row -> cloud login proven -> provision hash -> local verify.
  const seed = { id: 'usr_admin', username: 'admin', role: 'admin', is_active: true };
  assert.equal(await verifyFallbackPassword(seed, 'tenant-secret'), false);
  const pair = await makePasswordHash('tenant-secret');
  const provisioned = shouldProvisionSeedPassword(seed, 'admin') ? { ...seed, ...pair } : seed;
  assert.equal(await verifyFallbackPassword(provisioned, 'tenant-secret'), true);
  assert.equal(await verifyFallbackPassword(provisioned, 'tenant-secret2'), false);
});

// ---------- merge semantics (PIN updates must not wipe password) ----------

test('merge keeps password_hash across PIN updates; password change replaces it', async () => {
  const pair = await makePasswordHash('old-secret');
  const row = { id: 'usr_admin', username: 'admin', role: 'admin', is_active: true, ...pair };
  const pinOnly = mergeFallbackUser(row, {}, 'pin-hash-value');
  assert.equal(pinOnly.password_hash, pair.password_hash);
  assert.equal(pinOnly.password_salt, pair.password_salt);
  const changed = mergeFallbackUser(row, {}, undefined, await makePasswordHash('new-secret'));
  assert.notEqual(changed.password_hash, pair.password_hash);
  assert.equal(await verifyFallbackPassword(changed, 'new-secret'), true);
  assert.equal(await verifyFallbackPassword(changed, 'old-secret'), false);
  const cleared = mergeFallbackUser(row, {}, undefined, null);
  assert.equal(cleared.password_hash, undefined);
});

test('public shape strips password hash + salt, exposes has_password only', async () => {
  const pair = await makePasswordHash('secret');
  const pub = publicFallbackUser({ id: 'usr_admin', username: 'admin', ...pair, password: 'plain' });
  assert.equal(pub.password_hash, undefined);
  assert.equal(pub.password_salt, undefined);
  assert.equal(pub.password, undefined);
  assert.equal(pub.has_password, true);
});

// ---------- wiring (source assertions, same style as pinSubscription) ----------

test('login provisions seed password on cloud success and verifier success', () => {
  assert.match(fallbackSrc, /await provisionSeedPassword\(u, p\)/);
  assert.match(fallbackSrc, /shouldProvisionSeedPassword\(row, username\)/);
  assert.match(fallbackSrc, /verifyLocalPassword\(u, p\)/);
});

test('reachable server rejection is definitive (no stale local override)', () => {
  assert.match(fallbackSrc, /d\.authenticated === false && d\.hasCloudAccount === true/);
});

test('users POST/PUT hash passwords; blank password keeps current', () => {
  assert.match(fallbackSrc, /if \(body\?\.password\) Object\.assign\(u, await makePasswordHash\(body\.password\)\)/);
  assert.match(fallbackSrc, /if \(body\?\.password\) passwordHash = await makePasswordHash\(body\.password\)/);
});

test('no default/guessable seed password anywhere in the fallback user store', () => {
  assert.doesNotMatch(userPinSrc, /admin123|password123|letmein/i);
  assert.match(userPinSrc, /no\s*\n?\s*\/\/ default\/guessable credential|no default credential/i);
});
