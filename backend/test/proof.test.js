import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProofUrl, validateProofType, MAX_DATA_URL_CHARS } from '../src/proof.js';

const UUID = '3f8a1c2e-4b5d-4e6f-8a9b-0c1d2e3f4a5b';

test('server proof urls accepted for image and pdf', () => {
  for (const ext of ['jpg', 'png', 'webp', 'pdf']) {
    const r = validateProofUrl(`/api/uploads/proof/${UUID}.${ext}`);
    assert.equal(r.ok, true, ext);
    assert.equal(r.url, `/api/uploads/proof/${UUID}.${ext}`);
  }
});

test('empty proof is optional', () => {
  assert.deepEqual(validateProofUrl(undefined), { ok: true, url: null });
  assert.deepEqual(validateProofUrl(''), { ok: true, url: null });
  assert.deepEqual(validateProofType(null), { ok: true, type: null });
});

test('arbitrary urls and traversal rejected', () => {
  for (const bad of [
    'https://evil.example/x.jpg',
    '//evil.example/x.jpg',
    'javascript:alert(1)',
    `/api/uploads/proof/../${UUID}.jpg`,
    `/api/uploads/proof/${UUID}.exe`,
    `/uploads/${UUID}.jpg`,
    `/api/uploads/proof/${UUID}.jpg?x=1`,
    12345,
  ]) {
    assert.equal(validateProofUrl(bad).ok, false, String(bad));
  }
});

test('inline data images accepted within size cap, rejected above it', () => {
  const small = `data:image/jpeg;base64,${'A'.repeat(100)}`;
  assert.equal(validateProofUrl(small).ok, true);
  const big = `data:image/png;base64,${'A'.repeat(MAX_DATA_URL_CHARS)}`;
  assert.equal(validateProofUrl(big).ok, false);
  assert.equal(validateProofUrl('data:text/html;base64,PHNjcmlwdD4=').ok, false);
});

test('proof types whitelist', () => {
  for (const t of ['cheque', 'bill', 'receipt', 'other', 'CHEQUE']) {
    assert.equal(validateProofType(t).ok, true, t);
  }
  assert.equal(validateProofType('passport').ok, false);
});
