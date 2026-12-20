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

test('css: card-rise entrance is transform-only (no opacity gate)', () => {
  const m = cssSrc.match(/@keyframes card-rise \{([^}]*)\}/);
  assert.ok(m, 'card-rise keyframes exist');
  assert.doesNotMatch(m[1], /opacity/, 'entrance must not gate visibility on opacity');
  assert.match(m[1], /translateY/);
});
