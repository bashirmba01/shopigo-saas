import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGenericStoreName, resolveStoreName } from '../src/storeName.js';

test('generic seeded defaults count as unset', () => {
  for (const name of [
    'Shopigo Enterprise POS',
    'Shopigo ERP',
    'shopigo erp',
    '  Shopigo Demo Store  ',
    'Shopigo Store',
    'Shopigo',
    'SHOPIGO COMMERCIAL POS',
  ]) {
    assert.equal(isGenericStoreName(name), true, name);
  }
});

test('real shop names are not generic', () => {
  for (const name of ['QA Test Shop Dec2026', 'Al-Madina Super Store', 'Shopigo Traders Quetta', '']) {
    assert.equal(isGenericStoreName(name), false, name);
  }
});

test('seeded generic store_name falls back to tenant business name', () => {
  assert.equal(resolveStoreName('Shopigo Enterprise POS', 'QA Test Shop Dec2026'), 'QA Test Shop Dec2026');
  assert.equal(resolveStoreName('Shopigo ERP', 'QA Test Shop Dec2026'), 'QA Test Shop Dec2026');
});

test('empty store_name falls back to tenant business name', () => {
  assert.equal(resolveStoreName('', 'QA Test Shop Dec2026'), 'QA Test Shop Dec2026');
  assert.equal(resolveStoreName(null, 'QA Test Shop Dec2026'), 'QA Test Shop Dec2026');
  assert.equal(resolveStoreName(undefined, 'QA Test Shop Dec2026'), 'QA Test Shop Dec2026');
});

test('custom store_name set by the shop wins over business name', () => {
  assert.equal(resolveStoreName('Al-Madina Super Store', 'QA Test Shop Dec2026'), 'Al-Madina Super Store');
  assert.equal(resolveStoreName('  Al-Madina Super Store  ', 'QA Test Shop Dec2026'), 'Al-Madina Super Store');
});

test('no names anywhere resolves to empty string', () => {
  assert.equal(resolveStoreName('Shopigo ERP', ''), '');
  assert.equal(resolveStoreName('', null), '');
});
