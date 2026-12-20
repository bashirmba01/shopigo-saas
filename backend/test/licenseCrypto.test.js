import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Set up a throwaway vendor keypair BEFORE importing the module under test.
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
process.env.LICENSE_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
delete process.env.ALLOW_LEGACY_LICENSE_KEYS;

const {
  verifyLicenseKeyV2,
  isV2Key,
  legacyEnabled,
  verifyLegacyKey,
  licenseKeyHash,
  maskLicenseKey,
  licensePublicKey,
  BAKED_LICENSE_PUBLIC_KEY,
} = await import('../src/licenseCrypto.js');

function sign(payload) {
  // Same convention as scripts/sign-license.mjs: sign the base64url text.
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKey);
  return `MBA2.${payloadB64}.${sig.toString('base64url')}`;
}

test('valid MBA2 key verifies', () => {
  const key = sign({ v: 2, code: 'SHP', exp: null, counters: 2, hwid: 'ABCD1234', iat: 1 });
  assert.equal(isV2Key(key), true);
  const r = verifyLicenseKeyV2(key, 'MBA-HWID-ABCD1234');
  assert.equal(r.ok, true);
  assert.equal(r.pack, 'shopigo');
  assert.equal(r.expires_at, null);
});

test('tampered MBA2 key is rejected', () => {
  const key = sign({ v: 2, code: 'SHP', exp: null, counters: 2, hwid: 'ABCD1234', iat: 1 });
  const parts = key.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ v: 2, code: 'ALL', exp: null, counters: 99, hwid: 'ABCD1234', iat: 1 }),
    'utf8'
  ).toString('base64url');
  const forged = `MBA2.${forgedPayload}.${parts[2]}`;
  assert.equal(verifyLicenseKeyV2(forged, 'ABCD1234').ok, false);
});

test('expired and wrong-HWID keys are rejected', () => {
  const expired = sign({ v: 2, code: 'SHP', exp: 1, counters: 1, hwid: 'ABCD1234', iat: 1 });
  assert.equal(verifyLicenseKeyV2(expired, 'ABCD1234').reason, 'expired');

  const key = sign({ v: 2, code: 'SHP', exp: null, counters: 1, hwid: 'ABCD1234', iat: 1 });
  assert.equal(verifyLicenseKeyV2(key, 'ZZZZ9999').reason, 'hwid_mismatch');
});

test('legacy keys are disabled unless explicitly enabled', () => {
  assert.equal(legacyEnabled(), false);
  // Even a structurally plausible legacy key must not verify by default.
  assert.equal(verifyLegacyKey('MBA-SHP-FFFF-0102-ABCD1234-000000').ok, false);
});

test('baked production public key parses as Ed25519 and is the default', () => {
  const saved = process.env.LICENSE_PUBLIC_KEY;
  try {
    delete process.env.LICENSE_PUBLIC_KEY;
    const pem = licensePublicKey();
    assert.equal(pem, BAKED_LICENSE_PUBLIC_KEY);
    const keyObj = crypto.createPublicKey(pem);
    assert.equal(keyObj.asymmetricKeyType, 'ed25519');
  } finally {
    process.env.LICENSE_PUBLIC_KEY = saved;
  }
});

test('keys signed by another private key are rejected under the baked default', () => {
  const saved = process.env.LICENSE_PUBLIC_KEY;
  try {
    delete process.env.LICENSE_PUBLIC_KEY;
    // Signed by this file's throwaway keypair — not the production key.
    const key = sign({ v: 2, code: 'SHP', exp: null, counters: 1, hwid: 'ABCD1234', iat: 1 });
    assert.equal(verifyLicenseKeyV2(key, 'ABCD1234').reason, 'invalid_signature');
  } finally {
    process.env.LICENSE_PUBLIC_KEY = saved;
  }
});

test('env override wins over the baked key; foreign signatures still rejected', () => {
  const other = crypto.generateKeyPairSync('ed25519');
  const payloadB64 = Buffer.from(
    JSON.stringify({ v: 2, code: 'SHP', exp: null, counters: 1, hwid: 'ABCD1234', iat: 1 }),
    'utf8'
  ).toString('base64url');
  const foreignSig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), other.privateKey);
  const foreignKey = `MBA2.${payloadB64}.${foreignSig.toString('base64url')}`;
  // Env is set to this file's throwaway public key (top of file).
  assert.equal(verifyLicenseKeyV2(foreignKey, 'ABCD1234').reason, 'invalid_signature');
  assert.equal(licensePublicKey(), process.env.LICENSE_PUBLIC_KEY);
});

test('key hashing and masking never expose the key', () => {
  const key = sign({ v: 2, code: 'SHP', exp: null, counters: 1, hwid: 'ABCD1234', iat: 1 });
  const hash = licenseKeyHash(key);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(!hash.includes(key.slice(5, 15)));
  const masked = maskLicenseKey(key);
  assert.ok(!masked.includes(key.split('.')[1].slice(0, 10)));
});
