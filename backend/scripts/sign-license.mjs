#!/usr/bin/env node
// Vendor-side license signer (Ed25519, MBA2 keys). Run this ONLY on the
// vendor's own machine/server — never ship the private key with the app.
//
// One-time setup:
//   node scripts/sign-license.mjs --gen-keypair
//   -> prints a public key PEM (set as LICENSE_PUBLIC_KEY in the app env)
//      and a private key PEM (store offline; pass via env when signing).
//
// Sign a key:
//   LICENSE_PRIVATE_KEY="$(cat vendor-private.pem)" \
//     node scripts/sign-license.mjs --code GRO --days 365 --counters 3 --hwid ABCD1234
//   --days 0  => lifetime (no expiry)
//   --hwid    => last 8 alphanumerics of the customer machine id
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const get = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (args.includes('--gen-keypair')) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  console.log('=== PUBLIC KEY (set as LICENSE_PUBLIC_KEY in app env) ===');
  console.log(publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('=== PRIVATE KEY (keep offline, never commit) ===');
  console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
  process.exit(0);
}

const pem = process.env.LICENSE_PRIVATE_KEY || '';
if (!pem.includes('BEGIN PRIVATE KEY')) {
  console.error('Set LICENSE_PRIVATE_KEY env to the vendor Ed25519 private key PEM (see --gen-keypair).');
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
const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const sig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), crypto.createPrivateKey(pem));
console.log(`MBA2.${payloadB64}.${sig.toString('base64url')}`);
