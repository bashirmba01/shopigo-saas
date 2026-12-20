import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  FRONTEND_BUSINESS_TYPES,
  VALID_BUSINESS_TYPES,
  normalizeBusinessType,
  isValidBusinessType,
  packForBusinessType,
  defaultCategoriesFor,
  seedBusinessTypeDefaults,
} from './businessTypes.js';

// The 8 packs the frontend Settings screen offers, plus onboarding's
// services model — every one must be accepted at signup (audit D1:
// garments/hardware/chakki/cosmetics/distribution/electronics got 400).
const EXPECTED_FRONTEND_TYPES = [
  'grocery',
  'distribution',
  'garments',
  'hardware',
  'chakki',
  'cosmetics',
  'electronics',
  'services',
  'all',
];

test('every frontend business model is accepted at signup', () => {
  assert.deepEqual([...FRONTEND_BUSINESS_TYPES].sort(), [...EXPECTED_FRONTEND_TYPES].sort());
  for (const type of EXPECTED_FRONTEND_TYPES) {
    assert.equal(normalizeBusinessType(type), type, `${type} must be accepted`);
    assert.equal(isValidBusinessType(type), true);
  }
});

test('previously rejected types no longer 400 (audit D1 regression)', () => {
  for (const type of ['garments', 'hardware', 'chakki', 'cosmetics', 'distribution', 'electronics']) {
    assert.equal(normalizeBusinessType(type), type);
  }
});

test('legacy types stay accepted; retail maps to the hardware pack', () => {
  for (const type of ['retail', 'restaurant', 'hotel']) {
    assert.equal(normalizeBusinessType(type), type);
  }
  assert.equal(packForBusinessType('retail'), 'hardware');
  assert.equal(packForBusinessType('garments'), 'garments');
  assert.equal(packForBusinessType('all'), 'all');
});

test('unknown or empty business_type is rejected (400 path)', () => {
  for (const bad of ['pharmacy', 'school', 'xyz', '', '   ', null, undefined, 42]) {
    assert.equal(normalizeBusinessType(bad), null, `${String(bad)} must be rejected`);
    assert.equal(isValidBusinessType(bad), false);
    assert.equal(packForBusinessType(bad), null);
  }
});

test('normalization trims and lowercases', () => {
  assert.equal(normalizeBusinessType('  Garments '), 'garments');
  assert.equal(normalizeBusinessType('ALL'), 'all');
});

test('allowlist is exactly frontend types + legacy types', () => {
  assert.deepEqual(
    [...VALID_BUSINESS_TYPES].sort(),
    [...EXPECTED_FRONTEND_TYPES, 'retail', 'restaurant', 'hotel'].sort()
  );
});

test('each accepted type seeds default categories for its pack', () => {
  for (const type of VALID_BUSINESS_TYPES) {
    const cats = defaultCategoriesFor(type);
    assert.ok(cats.length > 0, `${type} must seed categories`);
    const names = new Set(cats.map((c) => c.name));
    assert.equal(names.size, cats.length, `${type} category names must be unique`);
    for (const c of cats) {
      assert.ok(c.name && c.icon && c.pack, `${type} category row must be complete`);
      assert.ok(Number.isInteger(c.sort_order) && c.sort_order >= 1);
    }
  }
  // Spot-check the suites the audit called out.
  assert.ok(defaultCategoriesFor('garments').some((c) => c.name === 'Footwear'));
  assert.ok(defaultCategoriesFor('chakki').some((c) => c.name === 'Raw Wheat'));
  assert.ok(defaultCategoriesFor('hardware').every((c) => c.pack === 'hardware'));
  assert.ok(defaultCategoriesFor('retail').every((c) => c.pack === 'hardware'));
  // Superstore seeds the combined retail suites.
  const allPacks = new Set(defaultCategoriesFor('all').map((c) => c.pack));
  assert.deepEqual([...allPacks].sort(), ['chakki', 'cosmetics', 'electronics', 'garments', 'grocery', 'hardware']);
  assert.deepEqual(defaultCategoriesFor('nope'), []);
});

test('seedBusinessTypeDefaults writes settings + categories for the tenant', async () => {
  const calls = [];
  const fakeClient = {
    query: async (sql, params) => { calls.push({ sql, params }); return { rows: [] }; },
  };
  const out = await seedBusinessTypeDefaults(fakeClient, 77, 'garments');
  assert.equal(out.pack, 'garments');
  assert.equal(out.categories, defaultCategoriesFor('garments').length);
  const settings = calls.filter((c) => c.sql.includes('INSERT INTO settings'));
  assert.deepEqual(settings.map((c) => c.params), [
    [77, 'business_pack', 'garments'],
    [77, 'business_model', 'garments'],
  ]);
  const catInserts = calls.filter((c) => c.sql.includes('INSERT INTO categories'));
  assert.equal(catInserts.length, out.categories);
  assert.ok(catInserts.every((c) => c.params[0] === 77 && c.params[4] === 'garments'));
  assert.ok(catInserts.every((c) => c.sql.includes('ON CONFLICT (tenant_id, name) DO NOTHING')));
});

test('public signup route validates via the shared allowlist', () => {
  const src = readFileSync(new URL('./routes/public.js', import.meta.url), 'utf8');
  assert.ok(src.includes("from '../businessTypes.js'"), 'public.js must import businessTypes');
  assert.ok(src.includes('normalizeBusinessType(b.business_type)'));
  assert.ok(src.includes('seedBusinessTypeDefaults(client, tenantId, business_type)'));
  assert.ok(!src.includes("['retail', 'grocery', 'restaurant', 'hotel', 'services']"), 'old 5-type allowlist must be gone');
});
