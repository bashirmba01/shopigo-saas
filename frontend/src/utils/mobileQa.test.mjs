// Mobile QA regression guards (virtual-mobile 390x844 round).
// Source-wiring assertions for the mobile fixes: bottom-sheet modals,
// sticky payment/weight actions, AI-button clearance over the POS
// checkout bar, mobile toast placement, thermal print margins and
// >=40px tap targets on the controls the QA sweep flagged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Modal is a bottom sheet on mobile with dvh cap', () => {
  const ui = read('components/ui.jsx');
  assert.match(ui, /items-end sm:items-center/);
  assert.match(ui, /max-h-\[94dvh\] sm:max-h-\[92dvh\]/);
  assert.match(ui, /rounded-t-\[16px\] sm:rounded-\[12px\]/);
});

test('Payment modal Complete action lives in the sticky Modal footer', () => {
  const pos = read('pages/POS.jsx');
  const modalIdx = pos.indexOf('open={payOpen}');
  assert.ok(modalIdx > 0);
  const head = pos.slice(modalIdx, modalIdx + 700);
  assert.match(head, /footer=\{/);
  assert.match(head, /completeSale/);
  // the in-body duplicate Complete button is gone
  assert.equal((pos.match(/t\('pos\.complete'\)/g) || []).length, 1);
});

test('Weight modal Add bar sticks to the modal bottom', () => {
  const pos = read('pages/POS.jsx');
  assert.match(pos, /sticky bottom-0 z-10 p-4 rounded-2xl bg-emerald-50/);
});

test('AI floating button clears the POS checkout bar on mobile', () => {
  const ai = read('components/AIAssistantWidget.jsx');
  assert.match(ai, /isPosPage \? 'fixed bottom-40 md:bottom-24/);
  assert.match(ai, /'fixed bottom-24 md:bottom-4 end-4'/);
});

test('Toasts sit above the bottom nav on mobile, top-right on desktop', () => {
  const toast = read('toast.jsx');
  assert.match(toast, /bottom-36 inset-x-4 sm:bottom-auto sm:inset-x-auto sm:top-20/);
});

test('Receipt modal header wraps and invoice number never overlaps pills', () => {
  const pos = read('pages/POS.jsx');
  assert.match(pos, /flex flex-wrap items-center justify-between gap-2 pb-2/);
  assert.match(pos, /shrink-0 ms-auto/);
  assert.match(pos, /min-h-\[40px\] text-\[11px\] sm:text-xs font-bold rounded-lg/);
});

test('Thermal print has zero page margin (no blank feed above/below slip)', () => {
  const css = read('index.css');
  const printBlock = css.slice(css.indexOf('@media print'));
  assert.match(printBlock, /@page \{\s*\/\* Thermal slip[\s\S]*?margin: 0;/);
});

test('Tap targets: topbar, login tabs, chips and text buttons reach 40px+', () => {
  const shell = read('components/Shell.jsx');
  assert.match(shell, /md:hidden w-11 h-11 grid place-items-center/);
  const bell = read('components/NotificationBell.jsx');
  assert.match(bell, /w-11 h-11 grid place-items-center/);
  const login = read('pages/Login.jsx');
  assert.match(login, /py-3 min-h-\[44px\] rounded-xl text-xs font-black/);
  const pos = read('pages/POS.jsx');
  assert.match(pos, /min-h-\[44px\] rounded-xl border text-xs font-bold/); // variant chips
  assert.match(pos, /min-h-\[40px\] px-2 -my-2/); // +New Customer
  const expenses = read('pages/Expenses.jsx');
  assert.match(expenses, /px-3 py-2\.5 min-h-\[40px\] rounded-lg text-xs font-bold/);
  const expiry = read('pages/Expiry.jsx');
  assert.match(expiry, /px-3 py-2\.5 min-h-\[40px\] rounded-lg transition/);
  const sales = read('pages/Sales.jsx');
  assert.match(sales, /px-4 py-2\.5 min-h-\[40px\] rounded-xl text-xs font-extrabold/);
});

test('Dashboard KPI labels wrap to two lines instead of truncating', () => {
  const dash = read('pages/Dashboard.jsx');
  assert.match(dash, /line-clamp-2 min-h-\[2\.2em\]/);
  assert.ok(!dash.includes('uppercase tracking-wider truncate'));
});
