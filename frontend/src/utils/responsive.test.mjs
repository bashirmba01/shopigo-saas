// Mobile responsive checklist (390x844 target).
// Source-level assertions guarding the fix/mobile-responsive pass:
// layout drawer, POS sticky checkout, KPI wrapping, modal bounds,
// table scroll regions, chart label safety and touch targets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');

test('global CSS safety net: no page h-scroll, grid shrink, 16px inputs, modal bound', () => {
  const css = read('index.css');
  assert.match(css, /overflow-x:\s*clip/, 'body clips horizontal overflow');
  assert.match(css, /\.grid > \* \{\s*min-width: 0/, 'grid items can shrink (6th KPI cutoff guard)');
  assert.match(css, /font-size: 16px !important/, 'mobile inputs are 16px (no iOS zoom)');
  assert.match(css, /\.fixed\.inset-0 > div:not\(\.fixed\):not\(\.h-full\)/, 'custom modal panels bounded');
  assert.match(css, /max-height: 92dvh/, 'modal panels cap at 92dvh');
  assert.match(css, /\.table-sticky-first/, 'sticky first column utility exists');
  assert.match(css, /@media \(pointer: coarse\)/, 'coarse-pointer touch targets exist');
});

test('Shell: drawer with backdrop + Esc + route close, dvh height, collapsed topbar', () => {
  const shell = read('components/Shell.jsx');
  assert.match(shell, /h-dvh/, 'shell uses dynamic viewport height');
  assert.match(shell, /e\.key !== 'Escape'/, 'Esc closes drawer/menus');
  assert.match(shell, /setMobileMenuOpen\(false\);\n\s+setShowSuiteMenu\(false\)/, 'route change closes drawer and menus');
  assert.match(shell, /w-\[calc\(100vw-2rem\)\] max-w-80/, 'suite dropdown fits 390px');
  assert.match(shell, /relative shrink-0 hidden sm:block/, 'theme selector hidden on phones');
  assert.match(shell, /min-h-\[44px\]/, 'bottom-nav targets >= 44px');
  assert.match(shell, /pb-\[env\(safe-area-inset-bottom\)\]/, 'bottom nav respects safe area');
  assert.match(read('pages/Login.jsx'), /min-h-dvh/, 'standalone pages use dvh, not 100vh');
});

test('ui Modal is bounded to 95vw x 92dvh and StatCard value wraps', () => {
  const ui = read('components/ui.jsx');
  assert.match(ui, /max-w-\[95vw\]/, 'modal max width 95vw');
  assert.match(ui, /max-h-\[92dvh\]/, 'modal max height 92dvh');
  assert.match(ui, /document\.body\.style\.overflow = 'hidden'/, 'modal locks background scroll');
  // Value must stay fully readable in narrow cards: responsive size +
  // wrap. Truncation clipped amounts to a bare "Rs" in the customer
  // detail modal, hiding the money figure entirely.
  assert.match(ui, /text-\[19px\] sm:text-\[27px\][^"]*break-words/, 'stat value shrinks + wraps on phones');
  assert.doesNotMatch(ui, /font-mono text-ink mt-1 truncate/, 'stat value never truncates the amount');
});

test('POS: 2-col product grid, cart below, sticky mobile checkout bar', () => {
  const pos = read('pages/POS.jsx');
  assert.match(pos, /grid grid-cols-2 md:grid-cols-3/, 'product grid is 2 cols on mobile');
  assert.match(pos, /id="pos-cart"/, 'cart anchor exists for sticky-bar jump');
  assert.match(pos, /data-testid="pos-mobile-checkout-bar"/, 'sticky checkout bar exists');
  assert.match(pos, /fixed inset-x-0 z-40 md:hidden bottom-\[calc\(3\.5rem\+env\(safe-area-inset-bottom\)\)\]/, 'bar sits above bottom nav');
  assert.match(pos, /onClick=\{\(\) => openPay\('cash'\)\}/, 'bar checkout opens payment');
  assert.match(pos, /h-\[58dvh\] min-h-\[340px\]/, 'products pane sized for phone viewport');
  assert.match(pos, /w-11 h-11 shrink-0 grid place-items-center/, 'qty steppers are 44px targets');
});

test('KPI grids wrap fully at 390px (no fixed 4/6-col base)', () => {
  const dash = read('pages/Dashboard.jsx');
  assert.match(
    dash,
    /\[grid-template-columns:repeat\(auto-fit,minmax\((min\()?1[0-9]{2}px(,100%\))?,1fr\)\)\]|grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6/,
    'dashboard 6-KPI grid wraps on phones (auto-fit or 2-col)'
  );
  const rep = read('pages/Reports.jsx');
  assert.match(rep, /grid grid-cols-2 xl:grid-cols-4/, 'reports KPI grid wraps 2-col');
  const dist = read('pages/DistributionManager.jsx');
  assert.match(dist, /grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6/, 'distribution 6-KPI grid wraps');
  for (const [name, src] of [['Dashboard', dash], ['Reports', rep], ['Distribution', dist]]) {
    assert.doesNotMatch(src, /(?<![:\w-])grid-cols-[456](?![\w-])/, `${name} has no unprefixed 4/5/6-col grid`);
  }
});

test('charts keep labels inside the card on narrow screens', () => {
  const dash = read('pages/Dashboard.jsx');
  assert.match(dash, /isNarrow \? 380 : 760/, 'dashboard SVG viewBox narrows on phones');
  assert.match(dash, /idx % 3 === 0/, 'x labels thinned on phones');
  assert.match(dash, /Math\.min\(80, Math\.max\(20,/, 'tooltip clamped inside card');
  const rep = read('pages/Reports.jsx');
  assert.match(rep, /interval="preserveStartEnd" minTickGap=\{\d+\}/, 'reports x-axis thins labels');
  const sup = read('pages/Suppliers.jsx');
  assert.match(sup, /interval="preserveStartEnd" minTickGap=\{\d+\}/, 'suppliers x-axis thins labels');
  assert.match(sup, /width=\{52\}/, 'suppliers y-axis has bounded width');
});

test('primary tables scroll in-region with sticky first column', () => {
  for (const f of ['pages/Products.jsx', 'pages/Sales.jsx', 'pages/Suppliers.jsx', 'pages/PurchaseOrders.jsx', 'pages/Reports.jsx']) {
    assert.match(read(f), /table-sticky-first/, `${f} main table has sticky first column`);
  }
  const cust = read('pages/Customers.jsx');
  assert.match(cust, /min-w-\[720px\]/, 'khata table scrolls in-region');
  assert.match(cust, /overflow-x-auto print:overflow-visible/, 'statement table scrolls on screen, full width in print');
});

test('custom modal panels cap height and scroll internally', () => {
  for (const f of ['pages/DistributionManager.jsx', 'pages/FieldOrderBooker.jsx', 'pages/Login.jsx', 'components/SaasLockModal.jsx', 'pages/KDS.jsx', 'pages/PublicFoodMenu.jsx']) {
    assert.match(read(f), /max-h-\[92dvh\] overflow-y-auto/, `${f} modal panel bounded`);
  }
});
