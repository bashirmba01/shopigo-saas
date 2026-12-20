import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(new URL('../scripts/sign-license.mjs', import.meta.url));

// Throwaway vendor keypair for this test only — never the production key.
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shopigo-sign-'));
const keyFile = path.join(dir, 'throwaway-private.pem');
fs.writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });

process.env.LICENSE_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' });
const { verifyLicenseKeyV2 } = await import('../src/licenseCrypto.js');

function runSigner(args, extraEnv = {}) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    env: { ...process.env, LICENSE_PRIVATE_KEY: '', ...extraEnv },
  }).trim();
}

test('signer accepts a private key file path argument (--key)', () => {
  const key = runSigner(['--key', keyFile, '--code', 'GRO', '--days', '30', '--counters', '2', '--hwid', 'ABCD1234']);
  assert.ok(key.startsWith('MBA2.'));
  const r = verifyLicenseKeyV2(key, 'machine-ABCD1234');
  assert.equal(r.ok, true);
  assert.equal(r.pack, 'grocery');
  assert.equal(r.counters, 2);
});

test('signer still accepts LICENSE_PRIVATE_KEY env', () => {
  const key = runSigner(['--code', 'ALL', '--days', '0'], {
    LICENSE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
  const r = verifyLicenseKeyV2(key, 'anything');
  assert.equal(r.ok, true);
  assert.equal(r.expires_at, null); // lifetime
});

test('signer fails cleanly on a missing key file', () => {
  assert.throws(
    () => runSigner(['--key', path.join(dir, 'nope.pem')]),
    (err) => err.status === 1
  );
});

test('signer --gen-keypair emits a usable pair (rotation path)', () => {
  const out = runSigner(['--gen-keypair']);
  assert.ok(out.includes('BEGIN PUBLIC KEY'));
  assert.ok(out.includes('BEGIN PRIVATE KEY'));
});
