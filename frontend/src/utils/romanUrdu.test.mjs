// Roman Urdu mode + KPI fade fix (live design check defects):
//  1. The ur-roman dictionary existed (215 keys) and Login cycled three
//     languages, but every in-app toggle (Shell topbar, Settings,
//     AI widget, Editions, Rider) offered only English <-> Urdu script,
//     so Roman Urdu was unreachable after login. Main-screen keys
//     (nav/pos/sales/login/settings/promo) were also missing from the
//     ur-roman table and silently fell back to English.
//  2. Dashboard KPI row appeared dim/faded with a blank chart area
//     until scroll: the page root dimmed to opacity-80 during every
//     silent refresh, KPI cards used an opacity-gated entrance
//     (card-rise `both` fill + stagger delays = invisible during the
//     delay), and the lazy recharts chunk left a blank area while it
//     downloaded. Content must be fully visible on first paint;
//     animation is enhancement only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { STRINGS } from '../i18n.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), 'utf8');
const langSrc = read('../lang.jsx');
const shellSrc = read('../components/Shell.jsx');
const settingsSrc = read('../pages/Settings.jsx');
const dashboardSrc = read('../pages/Dashboard.jsx');
const cssSrc = read('../index.css');

// ---------- Roman Urdu dictionary coverage ----------
test('ur-roman: main-screen prefixes fully translated (nav/pos/sales/login/set/promo)', () => {
  const rom = STRINGS['ur-roman'];
  assert.ok(rom, 'ur-roman table exists');
  const prefixes = ['nav.', 'pos.', 'sales.', 'login.', 'set.', 'promo.', 'common.', 'dash.'];
  const missing = Object.keys(STRINGS.en).filter(
    (k) => prefixes.some((p) => k.startsWith(p)) && !(k in rom)
  );
  assert.deepEqual(missing, [], `missing ur-roman keys: ${missing.join(', ')}`);
});

test('ur-roman: key strings render in Roman Urdu, not English fallback', () => {
  const rom = STRINGS['ur-roman'];
  assert.equal(rom['nav.expenses'], 'Kharchay');
  assert.equal(rom['nav.customers'], 'Gahak Khata');
  assert.equal(rom['pos.youSaved'], 'Aap ne bachaya');
  assert.equal(rom['pos.confirmClear'], 'Poora cart saaf kar dein?');
  assert.equal(rom['dash.kpiSales'], 'Aaj ki Sale');
  assert.equal(rom['common.save'], 'Save Karo');
  assert.equal(rom['set.saved'], 'Settings save ho gayin');
  // Urdu script mode untouched
  assert.ok(STRINGS.ur['nav.dashboard'], 'urdu script table intact');
});

// ---------- Language selection & persistence ----------
test('lang: three languages, English default, saved choice respected', () => {
  assert.match(langSrc, /LANGS = \['en', 'ur-roman', 'ur'\]/);
  assert.match(langSrc, /LANG_LABELS = \{ en: 'English', 'ur-roman': 'Roman Urdu'/);
  // saved choice wins; fresh browsers default to English
  assert.match(langSrc, /localStorage\.getItem\('shopigo_lang'\)/);
  assert.match(langSrc, /return 'en';/);
  // choice persists
  assert.match(langSrc, /localStorage\.setItem\('shopigo_lang', lang\)/);
  // Roman Urdu stays LTR; only Urdu script is RTL
  assert.match(langSrc, /dir', lang === 'ur' \? 'rtl' : 'ltr'/);
  // cycle covers all three
  assert.match(langSrc, /cycleLang/);
});

test('toggles: Shell, Settings, AI widget, Editions, Rider all reach Roman Urdu', () => {
  assert.match(shellSrc, /onClick=\{cycleLang\}/);
  assert.match(shellSrc, /'Roman Urdu'/);
  assert.match(settingsSrc, /setLang\('ur-roman'\)/);
  assert.match(settingsSrc, /<span>Roman Urdu<\/span>/);
  assert.match(read('../components/AIAssistantWidget.jsx'), /onClick=\{cycleLang\}/);
  assert.match(read('../pages/Editions.jsx'), /onClick=\{cycleLang\}/);
  assert.match(read('../pages/RiderConsole.jsx'), /onClick=\{cycleLang\}/);
  // no two-way en<->ur toggle remains in those surfaces
  for (const src of [shellSrc, read('../components/AIAssistantWidget.jsx'), read('../pages/Editions.jsx'), read('../pages/RiderConsole.jsx')]) {
    assert.doesNotMatch(src, /setLang\(lang === 'en' \? 'ur' : 'en'\)/);
    assert.doesNotMatch(src, /setLang\(isUr/);
  }
});

test('settings: display-mode active state does not mask Roman Urdu', () => {
  assert.match(settingsSrc, /lang === 'en' && displayMode === 'international'/);
  assert.match(settingsSrc, /lang === 'ur-roman' \? 'Roman Urdu' : displayMode/);
});

// ---------- Sidebar + POS Roman Urdu completeness ----------
// Live defect (2026-12-20): Roman Urdu translated topbar/dashboard but
// the sidebar stayed English — nav keys existed in ur-roman with
// English-identical values, items with labelEn bypassed t() for
// ur-roman, group headings had no Roman variant, and POS suite meta
// (cart titles/hints) plus many POS ternaries had no ur-roman branch.
const posSrc = read('../pages/POS.jsx');
const packsSrc = read('../utils/packs.js');

// Loanwords Pakistani shopkeepers actually use in Roman Urdu; these
// may stay identical to English without counting as a fallback.
const LOANWORDS = new Set(['nav.dashboard', 'nav.pos', 'nav.chakki', 'pos.card']);

test('ur-roman: every sidebar nav key resolves to Roman Urdu, not English', () => {
  const rom = STRINGS['ur-roman'];
  const en = STRINGS.en;
  const navKeys = [...shellSrc.matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(navKeys.length >= 15, 'nav keys found in Shell');
  for (const k of navKeys) {
    assert.ok(k in rom, `${k} missing from ur-roman`);
    if (!LOANWORDS.has(k)) {
      assert.notEqual(rom[k], en[k], `${k} still English in ur-roman: "${rom[k]}"`);
    }
  }
  // the exact labels the live defect named
  assert.equal(rom['nav.products'], 'Products (Samaan)');
  assert.equal(rom['nav.sales'], 'Sale');
  assert.equal(rom['nav.settings'], 'Settings (Tarteeb)');
  assert.equal(rom['nav.purchaseOrders'], 'Kharidari Orders');
  assert.equal(rom['rep.nav'], 'Reports (Sale Report)');
});

test('ur-roman: sidebar headings and labelEn items have Roman variants', () => {
  // group headings: Roz Ka Kaam / Karobari Modules / Samaan aur Stock /
  // Khata aur Reports / Intizamia
  for (const h of ['Roz Ka Kaam', 'Karobari Modules', 'Samaan aur Stock', 'Khata aur Reports', 'Intizamia (System)']) {
    assert.match(shellSrc, new RegExp(`titleRoman: '${h.replace(/[()]/g, '\\$&')}'`), `heading ${h}`);
  }
  // render uses the Roman heading and never falls through to labelEn
  assert.match(shellSrc, /lang === 'ur-roman' \? \(group\.titleRoman \|\| group\.titleEn\)/);
  assert.match(shellSrc, /lang === 'ur-roman' \? \(item\.labelRoman \|\| t\(item\.label\)\)/);
  assert.doesNotMatch(shellSrc, /lang === 'ur' && item\.labelUr \? item\.labelUr : \(item\.labelEn/);
  // suite titles/descriptions carry Roman text for the sidebar
  assert.equal((packsSrc.match(/titleRoman:/g) || []).length, 9);
  assert.equal((packsSrc.match(/descRoman:/g) || []).length, 9);
});

test('ur-roman: POS payment/cart labels resolve to Roman Urdu', () => {
  const rom = STRINGS['ur-roman'];
  const en = STRINGS.en;
  const posKeys = ['pos.cash', 'pos.card', 'pos.split', 'pos.hold', 'pos.newCustomer', 'pos.counterClerk', 'pos.quote', 'pos.cartEmptySuffix'];
  for (const k of posKeys) {
    assert.ok(k in rom, `${k} missing from ur-roman`);
    assert.ok(k in en, `${k} missing from en`);
    if (!LOANWORDS.has(k)) assert.notEqual(rom[k], en[k], `${k} still English`);
  }
  assert.equal(rom['pos.newCustomer'], 'Naya Gahak');
  assert.equal(rom['pos.cartEmptySuffix'], 'khaali hai');
  // POS renders these via t(), not en/ur-only ternaries
  assert.match(posSrc, /\{t\('pos\.newCustomer'\)\}/);
  assert.match(posSrc, /\{t\('pos\.counterClerk'\)\}/);
  assert.match(posSrc, /\{t\('pos\.quote'\)\}/);
  assert.match(posSrc, /t\('pos\.cartEmptySuffix'\)/);
  assert.doesNotMatch(posSrc, /'New Customer'\}/);
  assert.doesNotMatch(posSrc, /'is empty'\}/);
});

test('ur-roman: POS suite meta carries Roman cart titles and hints', () => {
  const suites = (posSrc.match(/cartTitleEn:/g) || []).length;
  assert.equal((posSrc.match(/cartTitleRoman:/g) || []).length, suites, 'every suite has a Roman cart title');
  assert.equal((posSrc.match(/emptyHintRoman:/g) || []).length, suites, 'every suite has a Roman empty hint');
  assert.match(posSrc, /cartTitleRoman: 'Grocery Cart \(Tokri\)'/);
  assert.match(posSrc, /emptyHintRoman: 'Barcode scan karein ya item par click karke cart me dalein'/);
  // render picks the Roman fields under ur-roman
  assert.match(posSrc, /lang === 'ur-roman' \? \(suiteMeta\.cartTitleRoman \|\| suiteMeta\.cartTitleEn\)/);
  assert.match(posSrc, /lang === 'ur-roman' \? \(suiteMeta\.emptyHintRoman \|\| suiteMeta\.emptyHintEn\)/);
  assert.match(posSrc, /lang === 'ur-roman' \? \(suiteMeta\.nameRoman \|\| suiteMeta\.nameEn\)/);
});

// ---------- KPI fade fix ----------
test('dashboard: refresh no longer dims the whole page', () => {
  assert.doesNotMatch(dashboardSrc, /refreshing && 'opacity-80'/);
  assert.doesNotMatch(dashboardSrc, /transition-opacity duration-300/);
  // refresh feedback is a small text indicator instead
  assert.match(dashboardSrc, /Updating…/);
});

test('dashboard: chart chunk warmed at mount so charts paint with data', () => {
  assert.match(dashboardSrc, /import\('\.\.\/components\/DashboardCharts'\)/);
});

test('dashboard: store wallet cash matches drawer cash, not sales tender split', () => {
  // Live QA: Counter Liquidity showed Rs 345 after a Rs 200 khata
  // receipt, but the Store Liquidity Wallet still said Cash in hand
  // Rs 145 because it recomputed cash from paymentSplit.
  assert.match(dashboardSrc, /const khataCashToday = Number\(stats\?\.khataCashToday \|\| 0\);/);
  assert.match(dashboardSrc, /const cashAmt = walletCash;/);
  assert.match(dashboardSrc, /const bankAmt = walletBank;/);
  assert.match(dashboardSrc, /const khataAmt = totalReceivables;/);
  assert.match(dashboardSrc, /Khata cash received today/);
  assert.doesNotMatch(dashboardSrc, /const cashAmt = liveSplit\.filter\(\(p\) => p\.method === 'cash'\)/);
});

test('css: card-rise entrance is transform-only (no opacity gate)', () => {
  const m = cssSrc.match(/@keyframes card-rise \{([^}]*)\}/);
  assert.ok(m, 'card-rise keyframes exist');
  assert.doesNotMatch(m[1], /opacity/, 'entrance must not gate visibility on opacity');
  assert.match(m[1], /translateY/);
});

// ---------- Live QA missing-label regressions ----------
test('i18n: QA-found labels resolve in en/ur/ur-roman (no raw keys)', () => {
  const keys = [
    'cust.openingBalance', 'cust.advance',
    'cfg.assignedRoute', 'cfg.vehicleNo', 'cfg.vehicleType',
    'po.return', 'po.returnHint', 'po.toReturn', 'po.confirmReturn',
    'po.nothingToReturn', 'po.returnSaved', 'po.returned',
    'pos.promoInvalid',
    'rep.scope', 'rep.scopeAll', 'rep.scopePack',
  ];
  for (const lang of ['en', 'ur', 'ur-roman']) {
    for (const k of keys) {
      assert.ok(STRINGS[lang][k], `${lang} missing ${k}`);
      assert.notEqual(STRINGS[lang][k], k, `${lang} ${k} renders as raw key`);
    }
  }
  assert.equal(STRINGS.en['cust.advance'], 'Advance (customer paid extra)');
  assert.equal(STRINGS['ur-roman']['pos.promoInvalid'], 'Ye promo code is bill par nahi lagta.');
});

test('dayclose: expense category options use dc.cat.* labels, stored values stay cat.*', () => {
  const dayCloseSrc = read('../pages/DayClose.jsx');
  assert.match(dayCloseSrc, /EXPENSE_CATS = \['cat\.rent', 'cat\.salary', 'cat\.utility', 'cat\.transport', 'cat\.other'\]/);
  assert.match(dayCloseSrc, /t\(`dc\.\$\{c\}`\)/, 'option label resolves through dc.cat.* keys');
  assert.doesNotMatch(dayCloseSrc, /<option key=\{c\} value=\{c\}>\{t\(c\)\}<\/option>/, 'bare cat.* key must not render');
});
