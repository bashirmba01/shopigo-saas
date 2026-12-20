// UI/UX premium + performance master pass tests: list windowing math,
// WCAG contrast for every theme token pair the UI renders, and source
// assertions that the performance/UX wiring stays in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { windowSlice, nextWindowCount, hasMore, DEFAULT_WINDOW } from './windowing.js';
import { contrastRatio, CONTRAST_PAIRS, themeContrastPairs, WCAG_AA_NORMAL } from './contrast.js';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('windowing: first page renders only the window, totals preserved', () => {
  const items = Array.from({ length: 500 }, (_, i) => i);
  assert.equal(windowSlice(items, DEFAULT_WINDOW).length, 60);
  assert.equal(windowSlice(items, 0).length, 0);
  assert.equal(windowSlice(null, 60).length, 0);
  assert.deepEqual(windowSlice(items, 3), [0, 1, 2]);
});

test('windowing: growth clamps at total and hasMore flips at the end', () => {
  assert.equal(nextWindowCount(60, 500), 120);
  assert.equal(nextWindowCount(480, 500), 500);
  assert.equal(nextWindowCount(500, 500), 500);
  assert.equal(hasMore(60, 500), true);
  assert.equal(hasMore(500, 500), false);
  assert.equal(hasMore(0, 0), false);
});

test('contrast: every legacy component pair meets WCAG AA', () => {
  for (const p of CONTRAST_PAIRS) {
    const r = contrastRatio(p.fg, p.bg);
    assert.ok(r >= WCAG_AA_NORMAL, `${p.name}: ${r.toFixed(2)} < 4.5`);
  }
});

test('contrast: every theme token pair meets WCAG AA', () => {
  for (const p of themeContrastPairs()) {
    const r = contrastRatio(p.fg, p.bg);
    assert.ok(r >= WCAG_AA_NORMAL, `${p.name}: ${r.toFixed(2)} < 4.5 (${p.fg} on ${p.bg})`);
  }
});

test('contrast: dark-theme accent text uses accent-strong (raw accent fails AA)', () => {
  // Guards the regression where dark:text-accent (3.0-3.4:1) shipped on
  // badges/stat icons/bottom-nav. Components must pair dark accent text
  // with the strong token.
  const ui = src('../components/ui.jsx');
  assert.ok(!ui.includes('dark:text-accent\''), 'ui.jsx still uses dark:text-accent');
  assert.ok(ui.includes('dark:text-accent-strong'));
  const shell = src('../components/Shell.jsx');
  assert.ok(shell.includes('dark:text-accent-strong'));
});

test('performance: heavy routes are lazy, Dashboard+POS stay eager', () => {
  const app = src('../App.jsx');
  for (const page of ['Reports', 'Settings', 'Products', 'Sales', 'Customers', 'Chakki', 'DistributionManager']) {
    assert.ok(app.includes(`lazy(() => import('./pages/${page}'))`), `${page} not lazy`);
  }
  assert.ok(app.includes("import Dashboard from './pages/Dashboard'"));
  assert.ok(app.includes("const POS = lazy(() => import('./pages/POS'))"));
  assert.ok(app.includes('RouteSkeleton'), 'skeleton fallback missing');
  assert.ok(!app.includes('>Loading...</div>'), 'plain Loading fallback remains');
});

test('performance: POS grid is windowed + tiles memoized + keyboard deps set', () => {
  const pos = src('../pages/POS.jsx');
  assert.ok(pos.includes('useWindowedList(filtered'));
  assert.ok(pos.includes('const ProductTile = memo('));
  assert.ok(pos.includes('visibleProducts.map'));
  assert.ok(pos.includes('[payOpen, receipt, variantFor, heldOpen, q, products, filtered, highlightIdx'));
});

test('POS keyboard flow: arrows highlight, Enter adds highlighted, F6 customer, Alt+arrows qty', () => {
  const pos = src('../pages/POS.jsx');
  assert.ok(pos.includes("e.key === 'ArrowDown'"));
  assert.ok(pos.includes('filtered[highlightIdx]'));
  assert.ok(pos.includes("e.key === 'F6'"));
  assert.ok(pos.includes('customerRef.current?.focus()'));
  assert.ok(pos.includes('e.altKey'));
  assert.ok(pos.includes('data-highlighted'));
});

test('lists: Products/Customers windowed with table skeletons; Sales empty state has action', () => {
  const products = src('../pages/Products.jsx');
  assert.ok(products.includes('useWindowedList(visible'));
  assert.ok(products.includes('windowedProducts.map'));
  assert.ok(products.includes('<TableSkeleton'));
  const customers = src('../pages/Customers.jsx');
  assert.ok(customers.includes('useWindowedList(visible'));
  assert.ok(customers.includes('windowedCustomers.map'));
  const sales = src('../pages/Sales.jsx');
  assert.ok(sales.includes('<TableSkeleton'));
  assert.ok(sales.includes('actionTo="/pos"'));
});

test('nav prefetch: Shell warms lazy chunks on hover/focus/touch', () => {
  const shell = src('../components/Shell.jsx');
  assert.ok(shell.includes('prefetchProps(item.to)'));
  const prefetch = src('./prefetch.js');
  assert.ok(prefetch.includes("'/reports': () => import('../pages/Reports')"));
  assert.ok(prefetch.includes('onTouchStart'));
});

test('print polish: receipt totals avoid page breaks, tabular numerals', () => {
  const css = src('../index.css');
  assert.ok(css.includes('.receipt-total'));
  assert.ok(css.includes('break-inside: avoid'));
  assert.ok(css.includes('font-variant-numeric: tabular-nums'));
  const receipt = src('../components/Receipt.jsx');
  assert.ok(receipt.includes('receipt-total'));
  assert.ok(receipt.includes('receipt-footer'));
});

test('touch targets: POS cart qty/remove buttons are 44px', () => {
  const pos = src('../pages/POS.jsx');
  assert.ok(pos.includes('bump(l.key, -1)} aria-label="decrease" className="w-11 h-11'));
  assert.ok(pos.includes('removeLine(l.key)} aria-label="remove" className="w-11 h-11'));
});
