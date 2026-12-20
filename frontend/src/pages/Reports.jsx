/* NAV: path=/reports labelKey=rep.nav roles=admin,manager packs=all */
/* I18N: {
  "en": {
    "rep.nav": "Reports",
    "rep.title": "Reports",
    "rep.daily": "Daily sales",
    "rep.product": "Product-wise",
    "rep.cashier": "Cashier-wise",
    "rep.profit": "Profit",
    "rep.tax": "Tax",
    "rep.stock": "Stock",
    "rep.expiry": "Expiry",
    "rep.from": "From",
    "rep.to": "To",
    "rep.export": "Export CSV",
    "rep.print": "Print",
    "rep.days": "Within days",
    "rep.noData": "No data for this period",
    "rep.noDataMsg": "Try a different date range.",
    "rep.revenue": "Revenue",
    "rep.orders": "Orders",
    "rep.qty": "Qty",
    "rep.cogs": "Cost of goods",
    "rep.expenses": "Expenses",
    "rep.net": "Net profit",
    "rep.taxCollected": "Tax collected",
    "rep.productCol": "Product",
    "rep.stockQty": "Stock",
    "rep.minStock": "Min",
    "rep.cashierCol": "Cashier",
    "rep.sales": "Sales",
    "rep.date": "Date",
    "rep.expiryDate": "Expiry",
    "rep.status": "Status",
    "rep.ok": "OK",
    "rep.low": "Low",
    "rep.out": "Out",
    "rep.loadError": "Could not load report",
    "rep.scope": "Scope",
    "rep.scopePack": "Current business type",
    "rep.scopeAll": "All products"
  },
  "ur": {
    "rep.nav": "رپورٹس",
    "rep.title": "رپورٹس",
    "rep.daily": "روزانہ فروخت",
    "rep.product": "پروڈکٹ کے حساب سے",
    "rep.cashier": "کیشیئر کے حساب سے",
    "rep.profit": "منافع",
    "rep.tax": "ٹیکس",
    "rep.stock": "اسٹاک",
    "rep.expiry": "ایکسپائری",
    "rep.from": "از",
    "rep.to": "تک",
    "rep.export": "CSV ڈاؤن لوڈ",
    "rep.print": "پرنٹ",
    "rep.days": "دنوں کے اندر",
    "rep.noData": "اس مدت کا کوئی ڈیٹا نہیں",
    "rep.noDataMsg": "کوئی اور تاریخ منتخب کریں۔",
    "rep.revenue": "آمدنی",
    "rep.orders": "آرڈرز",
    "rep.qty": "تعداد",
    "rep.cogs": "اشیاء کی لاگت",
    "rep.expenses": "اخراجات",
    "rep.net": "خالص منافع",
    "rep.taxCollected": "وصول شدہ ٹیکس",
    "rep.productCol": "پروڈکٹ",
    "rep.stockQty": "اسٹاک",
    "rep.minStock": "کم از کم",
    "rep.cashierCol": "کیشیئر",
    "rep.sales": "فروخت",
    "rep.date": "تاریخ",
    "rep.expiryDate": "ایکسپائری",
    "rep.status": "حیثیت",
    "rep.ok": "ٹھیک",
    "rep.low": "کم",
    "rep.out": "ختم",
    "rep.loadError": "رپورٹ لوڈ نہیں ہو سکی",
    "rep.scope": "دائرہ",
    "rep.scopePack": "موجودہ کاروباری قسم",
    "rep.scopeAll": "تمام پروڈکٹس"
  }
} */
import { useEffect, useMemo, useState } from 'react';
import { getActiveShopigoPack } from '../utils/packFilter';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { api, fmtRs, fmtNum, fmtDate } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Badge, Skeleton, EmptyState, StatCard, ChartTooltip, cx,
} from '../components/ui';
import { IconPrint, IconTrend } from '../components/icons';

const REPORTS = [
  { id: 'daily', labelKey: 'rep.daily', endpoint: '/api/reports/daily', dateRange: true, chart: 'revenue' },
  { id: 'product', labelKey: 'rep.product', endpoint: '/api/reports/product-wise', dateRange: true, chart: 'revenue' },
  { id: 'cashier', labelKey: 'rep.cashier', endpoint: '/api/reports/cashier-wise', dateRange: true, chart: 'sales' },
  { id: 'profit', labelKey: 'rep.profit', endpoint: '/api/reports/profit', dateRange: true, chart: null },
  { id: 'tax', labelKey: 'rep.tax', endpoint: '/api/reports/tax', dateRange: true, chart: 'tax' },
  { id: 'stock', labelKey: 'rep.stock', endpoint: '/api/reports/stock', dateRange: false, chart: null },
  { id: 'expiry', labelKey: 'rep.expiry', endpoint: '/api/reports/expiry', dateRange: false, chart: null, days: true },
  { id: 'profitProduct', labelKey: 'rep.profitProduct', endpoint: '/api/reports/profit-by-product', dateRange: true, chart: 'revenue' },
  { id: 'profitCategory', labelKey: 'rep.profitCategory', endpoint: '/api/reports/profit-by-category', dateRange: true, chart: 'revenue' },
  { id: 'stockInsights', labelKey: 'rep.stockInsights', endpoint: '/api/reports/stock-insights', dateRange: false, chart: null, days: true },
];

function localISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayStr() {
  return localISO(new Date());
}

function sevenDaysAgoStr() {
  const d = new Date();
  d.setDate(d.getDate() - 6);
  return localISO(d);
}

function rowsOf(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.days)) return data.days;
  return [];
}

function cellOf(row, ...keys) {
  for (const k of keys) {
    if (row?.[k] !== undefined && row?.[k] !== null) return row[k];
  }
  return '';
}

function downloadCSV(filename, columns, rows) {
  const escape = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    columns.map((c) => escape(c.label)).join(','),
    ...rows.map((r) => columns.map((c) => escape(r[c.key])).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Reports() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [activeId, setActiveId] = useState('daily');
  const [from, setFrom] = useState(sevenDaysAgoStr());
  const [to, setTo] = useState(todayStr());
  const [days, setDays] = useState('30');
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [scopePack, setScopePack] = useState(true);
  const activePack = getActiveShopigoPack();

  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const active = REPORTS.find((r) => r.id === activeId);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const params = new URLSearchParams();
        if (active.dateRange) {
          params.set('from', from);
          params.set('to', to);
        }
        if (active.days) params.set('days', days);
        if (scopePack && activePack !== 'all' && ['product', 'profit', 'stock'].includes(active.id)) params.set('pack', activePack);
        const qs = params.toString();
        const data = await api(`${active.endpoint}${qs ? `?${qs}` : ''}`);
        if (!alive) return;
        if (active.id === 'profit' && !Array.isArray(data) && (data?.revenue !== undefined)) {
          setSummary(data);
          setRows([]);
        } else if (active.id === 'stockInsights' && data && !Array.isArray(data)) {
          setSummary(data.summary || null);
          setRows([
            ...(data.dead_stock || []).map((r) => ({ ...r, _insight: 'dead' })),
            ...(data.fast_movers || []).map((r) => ({ ...r, _insight: 'fast' })),
            ...(data.slow_movers || []).map((r) => ({ ...r, _insight: 'slow' })),
          ]);
        } else {
          setSummary(data?.totals || null);
          setRows(rowsOf(data));
        }
      } catch (err) {
        if (alive && err?.message !== 'UNAUTHORIZED') toast.error(t('rep.loadError'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [activeId, from, to, days, scopePack]); // eslint-disable-line react-hooks/exhaustive-deps

  const chartData = useMemo(() => {
    if (!active.chart || !rows.length) return [];
    if (activeId === 'daily' || activeId === 'tax') {
      return rows.map((r) => ({
        name: fmtDate(cellOf(r, 'date', 'day')) || String(cellOf(r, 'date', 'day')),
        value: Number(cellOf(r, 'revenue', 'total', 'tax', 'tax_collected', 'amount')) || 0,
      }));
    }
    const top = [...rows].slice(0, 10);
    return top.map((r) => ({
      name: String(cellOf(r, 'product', 'product_name', 'cashier', 'cashier_name', 'name')).slice(0, 14),
      value: Number(cellOf(r, 'revenue', 'sales', 'total')) || 0,
    }));
  }, [rows, active, activeId]);

  const columns = useMemo(() => {
    switch (activeId) {
      case 'daily':
        return [
          { key: 'd', label: t('rep.date') },
          { key: 'r', label: t('rep.revenue') },
          { key: 'o', label: t('rep.orders') },
        ];
      case 'product':
        return [
          { key: 'p', label: t('rep.productCol') },
          { key: 'q', label: t('rep.qty') },
          { key: 'r', label: t('rep.revenue') },
        ];
      case 'cashier':
        return [
          { key: 'c', label: t('rep.cashierCol') },
          { key: 'o', label: t('rep.orders') },
          { key: 'r', label: t('rep.sales') },
        ];
      case 'tax':
        return [
          { key: 'd', label: t('rep.date') },
          { key: 'r', label: t('rep.taxCollected') },
        ];
      case 'stock':
        return [
          { key: 'p', label: t('rep.productCol') },
          { key: 'q', label: t('rep.stockQty') },
          { key: 'm', label: t('rep.minStock') },
          { key: 's', label: t('rep.status') },
        ];
      case 'expiry':
        return [
          { key: 'p', label: t('rep.productCol') },
          { key: 'e', label: t('rep.expiryDate') },
          { key: 'q', label: t('rep.stockQty') },
        ];
      case 'profitProduct':
        return [
          { key: 'p', label: t('rep.productCol') },
          { key: 'c', label: t('rep.categoryCol') },
          { key: 'q', label: t('rep.qty') },
          { key: 'r', label: t('rep.revenue') },
          { key: 'g', label: t('rep.cogs') },
          { key: 'f', label: t('rep.profitCol') },
          { key: 'm', label: t('rep.margin') },
        ];
      case 'profitCategory':
        return [
          { key: 'c', label: t('rep.categoryCol') },
          { key: 'q', label: t('rep.qty') },
          { key: 'r', label: t('rep.revenue') },
          { key: 'g', label: t('rep.cogs') },
          { key: 'f', label: t('rep.profitCol') },
          { key: 'm', label: t('rep.margin') },
        ];
      case 'stockInsights':
        return [
          { key: 'i', label: t('rep.insightType') },
          { key: 'p', label: t('rep.productCol') },
          { key: 'q', label: t('rep.stockQty') },
          { key: 'v', label: t('rep.stockValue') },
          { key: 'vel', label: t('rep.velocity') },
          { key: 'd', label: t('rep.daysLeft') },
        ];
      default:
        return [];
    }
  }, [activeId, t]);

  const tableRows = useMemo(() => {
    const stockBadge = (r) => {
      const qty = Number(cellOf(r, 'stock_qty', 'qty')) || 0;
      const min = Number(cellOf(r, 'min_stock', 'min')) || 0;
      const s = qty <= 0 ? 'out' : qty <= min ? 'low' : 'ok';
      return { label: t(`rep.${s}`), tone: s === 'ok' ? 'green' : s === 'low' ? 'amber' : 'red' };
    };
    return rows.map((r, i) => {
      switch (activeId) {
        case 'daily':
          return {
            _key: i,
            d: fmtDate(cellOf(r, 'date', 'day')),
            r: fmtRs(cellOf(r, 'revenue', 'total')),
            o: fmtNum(cellOf(r, 'orders', 'count')),
          };
        case 'product':
          return {
            _key: i,
            p: String(cellOf(r, 'product', 'product_name', 'name')),
            q: fmtNum(cellOf(r, 'qty', 'quantity')),
            r: fmtRs(cellOf(r, 'revenue', 'total')),
          };
        case 'cashier':
          return {
            _key: i,
            c: String(cellOf(r, 'cashier', 'cashier_name', 'name')),
            o: fmtNum(cellOf(r, 'orders', 'count')),
            r: fmtRs(cellOf(r, 'sales', 'revenue', 'total')),
          };
        case 'tax':
          return {
            _key: i,
            d: fmtDate(cellOf(r, 'date', 'day')),
            r: fmtRs(cellOf(r, 'tax', 'tax_collected', 'amount')),
          };
        case 'stock': {
          const b = stockBadge(r);
          return {
            _key: i,
            p: String(cellOf(r, 'product', 'product_name', 'name')),
            q: fmtNum(cellOf(r, 'stock_qty', 'qty')),
            m: fmtNum(cellOf(r, 'min_stock', 'min')),
            s: b,
          };
        }
        case 'expiry':
          return {
            _key: i,
            p: String(cellOf(r, 'product', 'product_name', 'name')),
            e: fmtDate(cellOf(r, 'expiry_date', 'expiry', 'date')),
            q: fmtNum(cellOf(r, 'stock_qty', 'qty')),
          };
        case 'profitProduct':
          return {
            _key: i,
            p: String(cellOf(r, 'product_name', 'product', 'name')),
            c: String(cellOf(r, 'category')),
            q: fmtNum(cellOf(r, 'qty')),
            r: fmtRs(cellOf(r, 'revenue')),
            g: fmtRs(cellOf(r, 'cogs')),
            f: fmtRs(cellOf(r, 'profit')),
            m: `${fmtNum(cellOf(r, 'margin_pct'))}%`,
          };
        case 'profitCategory':
          return {
            _key: i,
            c: String(cellOf(r, 'category')),
            q: fmtNum(cellOf(r, 'qty')),
            r: fmtRs(cellOf(r, 'revenue')),
            g: fmtRs(cellOf(r, 'cogs')),
            f: fmtRs(cellOf(r, 'profit')),
            m: `${fmtNum(cellOf(r, 'margin_pct'))}%`,
          };
        case 'stockInsights': {
          const kind = r._insight || 'slow';
          return {
            _key: i,
            i: { label: t(`rep.${kind}`), tone: kind === 'dead' ? 'red' : kind === 'fast' ? 'amber' : 'green' },
            p: String(cellOf(r, 'product_name', 'product', 'name')),
            q: fmtNum(cellOf(r, 'stock_qty')),
            v: fmtRs(cellOf(r, 'stock_value')),
            vel: fmtNum(cellOf(r, 'velocity_per_day')),
            d: r.days_of_stock_left === null || r.days_of_stock_left === undefined ? '—' : fmtNum(r.days_of_stock_left),
          };
        }
        default:
          return { _key: i };
      }
    });
  }, [rows, activeId, t]);

  const exportCSV = () => {
    if (activeId === 'profit') {
      downloadCSV(
        `profit-${from}-to-${to}.csv`,
        [
          { key: 'k', label: 'Metric' },
          { key: 'v', label: 'Amount' },
        ],
        [
          { k: t('rep.revenue'), v: summary?.revenue ?? 0 },
          { k: lang === 'ur' ? 'پسائی آمدنی' : 'Peesai income', v: summary?.peesai_income ?? 0 },
          { k: t('rep.cogs'), v: summary?.cogs ?? 0 },
          { k: t('rep.expenses'), v: summary?.expenses ?? 0 },
          { k: t('rep.net'), v: summary?.net ?? 0 },
        ]
      );
    } else {
      downloadCSV(`${activeId}-${from}-to-${to}.csv`, columns, tableRows.map(({ _key, s, i, ...rest }) => ({
        ...rest,
        s: s?.label ?? s ?? '',
        i: i?.label ?? i ?? '',
      })));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
          {t('rep.title')}
        </h1>
      </div>

      <div className="grid lg:grid-cols-[220px_1fr] gap-6 items-start">
        {/* Left: report list */}
        <div className="card p-2.5 rounded-2xl print:hidden border border-line dark:border-white/10 flex gap-1.5 overflow-x-auto custom-scrollbar lg:block lg:space-y-1 lg:overflow-visible">
          {REPORTS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveId(r.id)}
              className={cx(
                'w-auto lg:w-full shrink-0 whitespace-nowrap text-start px-3.5 py-2.5 rounded-xl text-[14px] transition-all min-h-[44px] flex items-center justify-between gap-2 cursor-pointer',
                activeId === r.id
                  ? 'bg-gradient-to-r from-lime-400 to-emerald-400 text-slate-950 font-black shadow-md shadow-emerald-500/20'
                  : 'text-gray-700 dark:text-gray-300 font-semibold hover:bg-gray-100 dark:hover:bg-white/[0.06]'
              )}
            >
              <span className={fontCls}>{t(r.labelKey)}</span>
              {activeId === r.id && <span className="w-1.5 h-1.5 rounded-full bg-slate-950 shrink-0" />}
            </button>
          ))}
        </div>

        {/* Main */}
        <div className="space-y-5 min-w-0">
          {/* Filter bar */}
          <div className="card p-4 flex flex-wrap items-end gap-3 print:hidden">
            {active.dateRange && (
              <>
                <Field label={t('rep.from')} className="flex-1 min-w-[150px]">
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="font-mono" dir="ltr" />
                </Field>
                <Field label={t('rep.to')} className="flex-1 min-w-[150px]">
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="font-mono" dir="ltr" />
                </Field>
              </>
            )}
            {['product', 'profit', 'stock'].includes(active.id) && activePack !== 'all' && (
              <Field label={t('rep.scope')}>
                <div className="flex rounded-xl border border-line dark:border-white/10 overflow-hidden">
                  <button type="button" onClick={() => setScopePack(true)} className={cx('px-3 py-2 text-xs font-bold', scopePack ? 'bg-emerald-600 text-white' : 'text-gray-600 dark:text-gray-300')}>
                    <span className={fontCls}>{t('rep.scopePack')}</span>
                  </button>
                  <button type="button" onClick={() => setScopePack(false)} className={cx('px-3 py-2 text-xs font-bold', !scopePack ? 'bg-emerald-600 text-white' : 'text-gray-600 dark:text-gray-300')}>
                    <span className={fontCls}>{t('rep.scopeAll')}</span>
                  </button>
                </div>
              </Field>
            )}
            {active.days && (
              <Field label={t('rep.days')}>
                <Input
                  type="number" min="1" value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="font-mono w-28" dir="ltr"
                />
              </Field>
            )}
            <div className="ms-auto flex gap-2 w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button variant="secondary" onClick={exportCSV}>
                {t('rep.export')}
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                <IconPrint className="w-5 h-5" /> {t('rep.print')}
              </Button>
            </div>
          </div>

          {/* Printable document */}
          <div id="receipt-print-area" className="print-doc">
            <div className="card p-5">
              <h2 className={cx('text-lg font-bold text-[#111418] dark:text-gray-100 mb-1', fontCls)}>
                {t(active.labelKey)}
              </h2>
              <p className="text-xs text-muted mb-4 font-mono" dir="ltr">
                {active.dateRange ? `${from} → ${to}` : active.days ? `${t('rep.days')}: ${days}` : ''}
              </p>

              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-56" />
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                </div>
              ) : activeId === 'profit' && summary ? (
                <div>
                  <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-5">
                    <StatCard title={t('rep.revenue')} value={summary.revenue} format={(v) => fmtRs(v)} tone="accent" />
                    {Number(summary.peesai_income) > 0 && (
                      <StatCard title={lang === 'ur' ? 'پسائی آمدنی' : 'Peesai income'} value={summary.peesai_income} format={(v) => fmtRs(v)} tone="accent" />
                    )}
                    <StatCard title={t('rep.cogs')} value={summary.cogs} format={(v) => fmtRs(v)} tone="blue" />
                    <StatCard title={t('rep.expenses')} value={summary.expenses} format={(v) => fmtRs(v)} tone="amber" />
                    <StatCard title={t('rep.net')} value={summary.net} format={(v) => fmtRs(v)} tone={Number(summary.net) >= 0 ? 'accent' : 'red'} />
                  </div>
                </div>
              ) : (
                <>
                  {(activeId === 'profitProduct' || activeId === 'profitCategory') && summary && (
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-5">
                      <StatCard title={t('rep.revenue')} value={summary.revenue} format={(v) => fmtRs(v)} tone="accent" />
                      <StatCard title={t('rep.cogs')} value={summary.cogs} format={(v) => fmtRs(v)} tone="blue" />
                      <StatCard title={t('rep.profitCol')} value={summary.profit} format={(v) => fmtRs(v)} tone={Number(summary.profit) >= 0 ? 'accent' : 'red'} />
                      <StatCard title={t('rep.margin')} value={summary.margin_pct} format={(v) => `${v}%`} tone="amber" />
                    </div>
                  )}
                  {activeId === 'stockInsights' && summary && (
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-5">
                      <StatCard title={t('rep.dead')} value={summary.dead_count} format={(v) => fmtNum(v)} tone="red" />
                      <StatCard title={t('rep.stockValue')} value={summary.dead_value} format={(v) => fmtRs(v)} tone="amber" />
                      <StatCard title={t('rep.fast')} value={summary.fast_count} format={(v) => fmtNum(v)} tone="accent" />
                      <StatCard title={t('rep.slow')} value={summary.slow_count} format={(v) => fmtNum(v)} tone="blue" />
                    </div>
                  )}
                  {chartData.length > 0 && (
                    <div className="h-[260px] mb-5 overflow-hidden" dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 16 }} barCategoryGap="30%">
                          <defs>
                            <linearGradient id="shopRepCapGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#bdf246" />
                              <stop offset="100%" stopColor="#10b981" />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.12} />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={32} angle={-30} textAnchor="end" height={64} tickMargin={8} />
                          <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : v)} />
                          <Tooltip content={<ChartTooltip format={(v) => fmtRs(v)} />} />
                          <Bar dataKey="value" fill="url(#shopRepCapGrad)" radius={[10, 10, 4, 4]} maxBarSize={48} animationDuration={800} animationEasing="ease-out" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {tableRows.length === 0 ? (
                    <EmptyState
                      icon={<IconTrend className="w-7 h-7" />}
                      title={t('rep.noData')}
                      message={t('rep.noDataMsg')}
                    />
                  ) : (
                    <div className="table-scroll rounded-[10px] border border-[#E5E7EB] dark:border-white/10">
                      <table className="w-full min-w-[520px] text-sm table-sticky-first">
                        <thead>
                          <tr className="bg-gray-50 dark:bg-white/5">
                            {columns.map((c) => (
                              <th
                                key={c.key}
                                className={cx('text-start px-4 py-3 font-bold text-muted whitespace-nowrap', fontCls)}
                              >
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                          {tableRows.map((row) => (
                            <tr key={row._key} className="hover:bg-gray-50 dark:hover:bg-white/5">
                              {columns.map((c) => (
                                <td key={c.key} className="px-4 py-3 text-[#111418] dark:text-gray-100">
                                  {c.key === 's' ? (
                                    <Badge tone={row.s.tone}>{row.s.label}</Badge>
                                  ) : (
                                    <span className={cx((c.key === 'r' || c.key === 'q' || c.key === 'o' || c.key === 'm') && 'font-mono tabular-nums', fontCls)}>
                                      {row[c.key]}
                                    </span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
