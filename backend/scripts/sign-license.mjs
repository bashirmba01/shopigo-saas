#!/usr/bin/env node
// Vendor-side license signer (Ed25519, MBA2 keys). Run this ONLY on the
// vendor's own machine/server — never ship the private key with the app.
//
// The production public key is baked into the app
// (backend/src/licenseCrypto.js), so normal signing just needs the
// owner's offline private key file:
//
// Sign a key:
//   node scripts/sign-license.mjs --key /path/to/vendor-private.pem \
//     --code GRO --days 365 --counters 3 --hwid ABCD1234
//   --days 0  => lifetime (no expiry)
//   --hwid    => last 8 alphanumerics of the customer machine id
// The private key may also come from the LICENSE_PRIVATE_KEY env var
// (PEM text) when --key is not given.
//
// Key rotation only:
//   node scripts/sign-license.mjs --gen-keypair
//   -> prints a fresh public key PEM (bake it into licenseCrypto.js or
//      set LICENSE_PUBLIC_KEY) and a private key PEM (store offline).
import crypto from 'node:crypto';
import fs from 'node:fs';

const args = process.argv.slice(2);
const get = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (args.includes('--gen-keypair')) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  console.log('=== PUBLIC KEY (bake into licenseCrypto.js or set LICENSE_PUBLIC_KEY) ===');
  console.log(publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('=== PRIVATE KEY (keep offline, never commit) ===');
  console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
  process.exit(0);
}

function loadPrivateKeyPem() {
  const keyPath = get('key');
  if (keyPath) {
    let raw;
    try {
      raw = fs.readFileSync(keyPath, 'utf8');
    } catch (err) {
      console.error(`Cannot read private key file "${keyPath}": ${err.message}`);
      process.exit(1);
    }
    return raw;
  }
  // Env dashboards often store PEMs with literal "\n" escapes.
  return String(process.env.LICENSE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
}

const pem = loadPrivateKeyPem();
if (!pem.includes('BEGIN PRIVATE KEY')) {
  console.error(
    'No vendor Ed25519 private key found. Pass --key /path/to/private.pem ' +
      'or set LICENSE_PRIVATE_KEY to the PEM text (see --gen-keypair for rotation).'
  );
  process.exit(1);
}

const code = String(get('code') || 'ALL').toUpperCase();
const days = Number(get('days') || 0);
const counters = Math.max(1, Math.min(255, Number(get('counters') || 3)));
const hwid = String(get('hwid') || '').replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();

const payload = {
  v: 2,
  code,
  exp: days > 0 ? Math.floor(Date.now() / 86400000) + days : null,
  counters,
  hwid,
  iat: Math.floor(Date.now() / 1000),
};
let privateKey;
try {
  privateKey = crypto.createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('not an Ed25519 key');
} catch (err) {
  console.error(`Invalid Ed25519 private key: ${err.message}`);
  process.exit(1);
}

const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const sig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKey);
console.log(`MBA2.${payloadB64}.${sig.toString('base64url')}`);
