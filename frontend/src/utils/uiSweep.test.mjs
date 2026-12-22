// UI sweep 2026-12-22: sidebar nav must shrink (min-h-0) instead of
// bleeding under the footer cards, and every record-picker dropdown
// carries an inline "+ Naya … Add Karein" option.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('shell: sidebar navs are min-h-0 so footer cards never overlap nav', () => {
  const shell = src('../components/Shell.jsx');
  const navs = shell.match(/<nav className="flex-1[^"]*overflow-y-auto[^"]*">/g) || [];
  assert.ok(navs.length >= 2, 'desktop + mobile nav present');
  for (const n of navs) assert.match(n, /min-h-0/, n);
});

test('inline add: label is Roman Urdu in ur-roman mode', () => {
  const inline = src('../components/InlineAdd.jsx');
  assert.match(inline, /Naya \$\{roman \|\| en\} Add Karein/);
  assert.match(inline, /ADD_NEW_VALUE = '__add_new__'/);
});

test('inline add: record pickers expose the add-new option', () => {
  const cases = [
    ['../pages/POS.jsx', /addNewLabel\(lang, 'Customer'/],
    ['../pages/POS.jsx', /addNewLabel\(lang, 'Godown'/],
    ['../pages/PurchaseOrders.jsx', /addNewLabel\(lang, 'Supplier'/],
    ['../pages/PurchaseOrders.jsx', /addNewLabel\(lang, 'Product'/],
    ['../pages/Products.jsx', /addNewLabel\(lang, 'Godown'/],
    ['../pages/Suppliers.jsx', /addNewLabel\(lang, 'Supplier'/],
    ['../pages/Appointments.jsx', /addNewLabel\(lang, 'Staff'/],
    ['../pages/Students.jsx', /addNewLabel\(lang, 'Class'/],
    ['../pages/Students.jsx', /addNewLabel\(lang, 'Transport Route'/],
    ['../pages/Fees.jsx', /addNewLabel\(lang, 'Class'/],
    ['../pages/Classrooms.jsx', /addNewLabel\(lang, 'Teacher'/],
    ['../pages/DistributionManager.jsx', /addNewLabel\(lang, 'Driver'/],
    ['../pages/DistributionManager.jsx', /addNewLabel\(lang, 'Route'/],
  ];
  for (const [file, re] of cases) assert.match(src(file), re, `${file} ${re}`);
});

test('dashboard KPI amounts wrap instead of truncating', () => {
  const dash = src('../pages/Dashboard.jsx');
  assert.doesNotMatch(dash, /font-black truncate/);
});
