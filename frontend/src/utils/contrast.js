// WCAG 2.x contrast helpers + the foreground/background token pairs the UI
// relies on. Round 15 added these so white-on-white regressions (sidebar nav,
// POS variant buttons, dashboard toggle pills) fail a test instead of
// reaching a live sweep.

function channelLuminance(c) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

// Token pairs actually used by the components (keep in sync with index.css
// sidebar rules, Shell.jsx nav classes, POS variant buttons, Dashboard
// chart toggle + KPI cards).
export const CONTRAST_PAIRS = [
  // Sidebar nav — inactive (light / dark)
  { name: 'nav inactive light', fg: '#334155', bg: '#ffffff' },
  { name: 'nav inactive dark', fg: '#cbd5e1', bg: '#020617' },
  // Sidebar nav — hover (light / dark)
  { name: 'nav hover light', fg: '#0f172a', bg: '#f1f5f9' },
  { name: 'nav hover dark', fg: '#ffffff', bg: '#1e293b' },
  // Sidebar nav — active (emerald gradient stops, worst case = lightest stop)
  { name: 'nav active', fg: '#ecfdf5', bg: '#134e3a' },
  // POS related-variant buttons (light / dark)
  { name: 'variant button light', fg: '#1e293b', bg: '#ffffff' },
  { name: 'variant button dark', fg: '#f1f5f9', bg: '#1e293b' },
  // POS variant grid buttons (light / dark)
  { name: 'variant grid light', fg: '#111418', bg: '#ffffff' },
  { name: 'variant grid dark', fg: '#f3f4f6', bg: '#151b22' },
  // Dashboard Capsules/Spline toggle — active pill (light / dark)
  { name: 'chart toggle active light', fg: '#ffffff', bg: '#0f172a' },
  { name: 'chart toggle active dark', fg: '#020617', bg: '#a3e635' },
  // Dashboard Supplier Payables KPI (light rose-700 / dark rose-400 on card)
  { name: 'payables light', fg: '#be123c', bg: '#ffffff' },
  { name: 'payables dark', fg: '#fb7185', bg: '#0c1116' },
];

export const WCAG_AA_NORMAL = 4.5;
