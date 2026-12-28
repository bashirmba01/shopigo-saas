// 2026-12-28 key/domain UX defect: correct license key on the wrong
// domain read as "key ghalat hai". License keys resolve their shop and
// make the domain optional; recovery keys keep a mandatory domain;
// login omits the domain until the server asks (needsDomain).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  classifySaasKey,
  normalizeTenantDomainInput,
  shopigoSaasService,
} from '../services/saasSubscriptionService.js';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : {};
    calls.push({ url: String(url), body });
    const { status = 200, data = {} } = handler(String(url), body) || {};
    return { ok: status >= 200 && status < 300, status, json: async () => data };
  };
  return calls;
}

test('classify + normalize helpers', () => {
  assert.equal(classifySaasKey(' mba-saas-shp-x '), 'license');
  assert.equal(classifySaasKey('MBA-REC-ABCD'), 'recovery');
  assert.equal(classifySaasKey('whatever'), 'unknown');
  assert.equal(normalizeTenantDomainInput('https://MeriShop.mbasofthub.com/login'), 'merishop.mbasofthub.com');
  assert.equal(normalizeTenantDomainInput('merishop.mbasofthub.com:443'), 'merishop.mbasofthub.com');
});

test('resolve-key finds the shop; unknown key gets server Roman Urdu', async () => {
  const calls = mockFetch((url) => url.endsWith('/resolve-key')
    ? { data: { ok: true, found: true, domain: 'merishop.mbasofthub.com', shopName: 'Meri Shop', status: 'active', expiresAt: '2027-01-01' } }
    : {});
  const found = await shopigoSaasService.resolveKey('MBA-SAAS-SHP-DUMMY');
  assert.equal(found.found, true);
  assert.equal(found.domain, 'merishop.mbasofthub.com');
  assert.equal(found.shopName, 'Meri Shop');
  assert.equal(calls[0].body.productCode, 'SHP');

  mockFetch(() => ({ status: 404, data: { ok: false, found: false, message: 'Ye key kisi shop par nahi mili.' } }));
  const missing = await shopigoSaasService.resolveKey('MBA-SAAS-SHP-DUMMY');
  assert.equal(missing.found, false);
  assert.match(missing.message, /nahi mili/);
});

test('activate follows auto-detected domain from the server', async () => {
  mockFetch((url) => {
    if (url.endsWith('/activate-key')) {
      return { data: { ok: true, domain: 'merishop.mbasofthub.com', shopName: 'Meri Shop', autoDetected: true, message: 'Activate ho gaya.' } };
    }
    return { data: { ok: false } }; // status sync: harmless
  });
  const res = await shopigoSaasService.activateKey('MBA-SAAS-SHP-DUMMY', 'X', { domain: 'ghalat.mbasofthub.com' });
  assert.equal(res.success, true);
  assert.equal(res.domain, 'merishop.mbasofthub.com');
  assert.equal(res.autoDetected, true);
});

test('verify-recovery: license omits domain, recovery demands it', async () => {
  const calls = mockFetch(() => ({ data: { verified: true, recoveryToken: 'tok', domain: 'merishop.mbasofthub.com', shopName: 'Meri Shop', autoDetected: true, message: 'Ho gaya.' } }));
  const lic = await shopigoSaasService.verifyRecoveryKey('MBA-SAAS-SHP-DUMMY');
  assert.equal(lic.verified, true);
  assert.equal(lic.domain, 'merishop.mbasofthub.com');
  assert.equal('domain' in calls[0].body, false);

  // Generic portal domain + recovery key: no server call, needsDomain.
  const rec = await shopigoSaasService.verifyRecoveryKey('MBA-REC-DUMMY');
  assert.equal(rec.verified, false);
  assert.equal(rec.needsDomain, true);
  assert.match(rec.message, /domain lazmi/);
  assert.equal(calls.length, 1);

  const rec2 = await shopigoSaasService.verifyRecoveryKey('MBA-REC-DUMMY', { domain: 'https://merishop.mbasofthub.com/x' });
  assert.equal(rec2.verified, true);
  assert.equal(calls[1].body.domain, 'merishop.mbasofthub.com');
});

test('UI: confirm shop before activate/verify, domain fields on demand', () => {
  const lock = src('../components/SaasLockModal.jsx');
  assert.match(lock, /Shop mil gayi:/);
  assert.match(lock, /Aage barhein\?/);
  assert.match(lock, /resolveKey\(keyInput\.trim\(\)\)/);
  assert.match(lock, /domain likhne ki zaroorat nahi/);

  const login = src('../pages/Login.jsx');
  assert.match(login, /Shop mil gayi:/);
  assert.match(login, /Shop ka Domain \(lazmi\)/);
  assert.match(login, /needsDomain/);
  assert.match(login, /showLoginDomain/);
  assert.match(login, /err\.serverMessage/);

  const fb = src('../offline/cloudFallback.js');
  assert.match(fb, /needsDomain = true/);
  assert.match(fb, /productCode: 'SHP'/);
  assert.match(fb, /setShopigoTenantDomain\(detectedDomain\)/);
});
