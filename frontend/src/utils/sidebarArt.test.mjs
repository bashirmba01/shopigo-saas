// Awais sidebar art + glass wiring: the artwork asset ships in public/,
// the CSS glass panel + AA overlay exist, both sidebars (desktop + mobile
// drawer) and the login side panel use them, and the PWA precaches webp so
// the art works offline. Source assertions only — no money/logic touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = src('../index.css');
const shell = src('../components/Shell.jsx');
const login = src('../pages/Login.jsx');
const vite = src('../../vite.config.js');

test('art asset: sidebar-art.webp exists in public and is a real image payload', () => {
  const p = new URL('../../public/sidebar-art.webp', import.meta.url);
  const st = statSync(p);
  assert.ok(st.size > 20000, `sidebar-art.webp too small: ${st.size} bytes`);
  const head = readFileSync(p).subarray(0, 12);
  assert.equal(head.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(head.subarray(8, 12).toString('ascii'), 'WEBP');
});

test('css: sidebar-art glass panel with AA overlay and gold edge', () => {
  assert.match(css, /\.sidebar-art\s*\{/);
  // Art layer is customizable via CSS vars; the Awais art is the default.
  assert.match(css, /background-image:\s*var\(--sidebar-bg-image, url\('\/sidebar-art\.webp'\)\)/);
  assert.match(css, /background-position:\s*var\(--sidebar-bg-position, right bottom\)/);
  // Overlay gradient: 88% at the text side easing to 55% at the art edge
  assert.match(css, /rgba\(5, 10, 8, 0\.88\)/);
  assert.match(css, /rgba\(5, 10, 8, 0\.55\)/);
  assert.match(css, /backdrop-filter:\s*blur\(1\.5px\)/);
  // Gold edge glow on the inline-end border
  assert.match(css, /border-inline-end:\s*1px solid rgba\(212, 175, 55, 0\.45\)/);
  // RTL mirror keeps the dark side under the text
  assert.match(css, /\[dir="rtl"\] \.sidebar-art::after/);
  // Nav on art keeps readable token pairs
  assert.match(css, /\.sidebar-art \.nav-item-inactive\s*\{[^}]*color:\s*#d7e2da/);
});

test('shell: desktop sidebar and mobile drawer both use the art panel as a dark island', () => {
  const asides = shell.match(/<aside className="[^"]*sidebar-art[^"]*"/g) || [];
  assert.equal(asides.length, 2, `expected 2 art asides, got ${asides.length}`);
  for (const a of asides) {
    assert.match(a, /preserve-dark/);
    assert.match(a, /\bdark\b/);
  }
  // Old flat sidebar backgrounds are gone
  assert.doesNotMatch(shell, /<aside className="hidden md:flex[^"]*bg-white/);
  // Glass strips on logo header + footers
  assert.ok((shell.match(/sidebar-glass-strip/g) || []).length >= 3);
});

test('login: art side panel with glass brand card, card column preserved', () => {
  assert.match(login, /login-art-panel preserve-dark dark hidden lg:flex/);
  assert.match(login, /login-art-glass/);
  assert.match(login, /t\('login\.tagline'\)/);
  assert.match(css, /\.login-art-panel::before\s*\{[^}]*sidebar-art\.webp/);
  // Login form itself untouched: password + PIN tabs still wired
  assert.match(login, /glass-card/);
});

test('pwa: webp precached so sidebar art works offline', () => {
  assert.match(vite, /globPatterns:\s*\['\*\*\/\*\.\{[^}]*webp[^}]*\}'\]/);
});
