import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

// Charts live in their own chunk (recharts) so KPI cards paint first.
const PaymentSplitChart = lazy(() =>
  import('../components/DashboardCharts').then((m) => ({ default: m.PaymentSplitChart }))
);
const TopProductsChart = lazy(() =>
  import('../components/DashboardCharts').then((m) => ({ default: m.TopProductsChart }))
);
import { api, dashboardApi, productsApi, fmtRs, fmtDate } from '../api';
import { useLang } from '../lang';
import { useTheme } from '../theme';
import { useToast } from '../toast';
import { liveSyncService } from '../services/liveSyncService';
import { CardSkeleton, Skeleton, StatCard, StockDot, cx } from '../components/ui';
import {
  IconTrend, IconReceipt, IconCash, IconAlert, IconBox, IconPOS, IconUsers, IconTruck,
} from '../components/icons';
import { getProductPack, packMatches, normalizeShopigoPack } from '../utils/packFilter';
import { loadDemoData, clearDemoData, isDemoLoaded } from '../offline/cloudFallback';

function fmtDayLabel(iso) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const PIE_COLORS_DARK = ['#10B981', '#60A5FA', '#F59E0B', '#A78BFA', '#94A3B8'];
const PIE_COLORS_LIGHT = ['#047857', '#2563EB', '#B45309', '#7C3AED', '#64748B'];
// (legend swatches only — chart fills live in DashboardCharts)
const REFRESH_MS = 30000;

// Tiny inline sparkline for KPI cards (real trend data only — flat line
// when there is no data, never fabricated movement).
function KpiSparkline({ values }) {
  const nums = (values || []).map((v) => Number(v) || 0);
  if (nums.length < 2) return null;
  const max = Math.max(...nums, 1);
  const w = 120;
  const h = 28;
  const pts = nums.map((v, i) => `${(i / (nums.length - 1)) * w},${h - 3 - (v / max) * (h - 6)}`).join(' ');
  return (
    <svg className="kpi-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polygon className="spark-fill" points={`0,${h} ${pts} ${w},${h}`} />
      <polyline points={pts} />
    </svg>
  );
}

export default function Dashboard() {
  const { t, lang } = useLang();
  const { dark } = useTheme();
  const toast = useToast();
  const [pack, setPack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [stats, setStats] = useState(null);
  const [chakkiStats, setChakkiStats] = useState(null);
  const [productsList, setProductsList] = useState([]);
  const [customerList, setCustomerList] = useState([]);
  const [supplierList, setSupplierList] = useState([]);
  const [expenseList, setExpenseList] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [chartMode, setChartMode] = useState('trend'); // 'trend' | 'hourly'
  const [trendRange, setTrendRange] = useState(7); // 7 | 30 days
  const [chartVisual, setChartVisual] = useState('capsules'); // 'capsules' | 'spline'
  const [hoveredPointIndex, setHoveredPointIndex] = useState(null);
  const [demoLoaded, setDemoLoaded] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  useEffect(() => { isDemoLoaded().then(setDemoLoaded).catch(() => {}); }, [productsList.length]);
  // Warm the lazy chart chunk at mount so charts paint with the data
  // instead of leaving a blank area while the chunk downloads.
  useEffect(() => { import('../components/DashboardCharts').catch(() => {}); }, []);
  const handleDemo = async (loadIt) => {
    setDemoBusy(true);
    try {
      if (loadIt) { await loadDemoData(); toast.success(lang === 'ur-roman' ? 'Demo data load ho gaya — ye sirf demo hai, asal sale nahi' : 'Demo data loaded — sample only, not real sales'); }
      else { await clearDemoData(); toast.success(lang === 'ur-roman' ? 'Demo data saaf ho gaya' : 'Demo data cleared'); }
      setDemoLoaded(loadIt);
      await load(true);
      // Demo rows sync to the cloud snapshot async — refresh once more
      // after the push lands so server-backed lists catch up.
      setTimeout(() => load(true), 2200);
    } catch (err) {
      toast.error(err.message);
    } finally { setDemoBusy(false); }
  };
  // Narrow phones get a 380-wide chart viewBox so axis labels stay readable
  // instead of shrinking a 760-wide chart to ~5px text.
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e) => setIsNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [recentEvents, setRecentEvents] = useState([
    { id: '1', type: 'SYSTEM_ONLINE', desc: 'Live sync engine connected', time: 'Just now' },
  ]);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const settingsRes = await api('/api/settings').catch(() => ({}));
        const params = new URLSearchParams(window.location.search);
        const currentPack = normalizeShopigoPack(params.get('pack') || localStorage.getItem('shopigo_active_pack') || settingsRes?.business_pack || 'grocery');
        if (currentPack) localStorage.setItem('shopigo_active_pack', currentPack);
        setPack(currentPack);

        const isChakki = currentPack === 'chakki' || currentPack === 'all';

        const promises = [
          dashboardApi.stats().catch(() => ({})),
          productsApi.list().catch(() => []),
          api('/api/customers').catch(() => []),
          api('/api/suppliers').catch(() => []),
          api('/api/expenses').catch(() => []),
        ];
        if (isChakki) {
          promises.push(api('/api/chakki/stats').catch(() => null));
        }

        const results = await Promise.all(promises);
        const s = results[0];
        const products = results[1];
        const custs = results[2];
        const sups = results[3];
        const exps = results[4];
        const chStats = isChakki ? results[5] : null;

        setCustomerList(Array.isArray(custs) ? custs : custs?.data || []);
        setSupplierList(Array.isArray(sups) ? sups : sups?.data || []);
        setExpenseList(Array.isArray(exps) ? exps : exps?.data || []);

        const rawProds = Array.isArray(products) ? products : products?.data || [];
        const suiteProds = rawProds.filter((p) => {
          if (p.is_active === false) return false;
          return packMatches(getProductPack(p), currentPack);
        });

        setStats(s);
        setProductsList(suiteProds);
        setChakkiStats(chStats);
        setLowStock(
          suiteProds
            .filter((p) => Number(p.stock_qty) <= Number(p.min_stock || 0))
            .slice(0, 8)
        );
      } catch (err) {
        if (!silent && err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    let alive = true;
    load();
    const id = window.setInterval(() => {
      if (alive) load(true);
    }, REFRESH_MS);

    // Live sync subscription
    const unsub = liveSyncService.subscribe((event) => {
      if (alive) {
        load(true);
        let desc = 'Live system update';
        if (event.type === 'SALE_CREATED') desc = `New sale completed ${fmtRs(event.payload?.total || 0)}`;
        else if (event.type === 'ITEM_RESTOCKED') desc = `Stock updated: ${event.payload?.name || ''}`;

        setRecentEvents((prev) => [
          {
            id: event.id || String(Date.now()),
            type: event.type,
            desc,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev.slice(0, 6),
        ]);
      }
    });

    return () => {
      alive = false;
      window.clearInterval(id);
      unsub();
    };
  }, [load]);

  useEffect(() => {
    const handlePack = () => load(true);
    window.addEventListener('shopigo_pack_changed', handlePack);
    window.addEventListener('shopigo_settings_updated', handlePack);
    window.addEventListener('shopigo_sync_completed', handlePack);
    window.addEventListener('shopigo_products_updated', handlePack);
    window.addEventListener('shopigo_sale_created', handlePack);
    window.addEventListener('focus', handlePack);
    return () => {
      window.removeEventListener('shopigo_pack_changed', handlePack);
      window.removeEventListener('shopigo_settings_updated', handlePack);
      window.removeEventListener('shopigo_sync_completed', handlePack);
      window.removeEventListener('shopigo_products_updated', handlePack);
      window.removeEventListener('shopigo_sale_created', handlePack);
      window.removeEventListener('focus', handlePack);
    };
  }, [load]);

  const { costTotal, retailTotal, marginTotal } = useMemo(() => {
    let cost = 0;
    let retail = 0;
    productsList.forEach((p) => {
      if (p.is_service || String(p.category || '').toLowerCase().includes('service') || Number(p.stock_qty) >= 9000) return;
      const qty = Number(p.stock_qty) || 0;
      const pr = Number(p.purchase_rate) || (Number(p.sale_rate) * 0.75) || 0;
      const sr = Number(p.sale_rate) || 0;
      cost += qty * pr;
      retail += qty * sr;
    });
    return {
      costTotal: Math.round(cost),
      retailTotal: Math.round(retail),
      marginTotal: Math.max(0, Math.round(retail - cost)),
    };
  }, [productsList]);

  // Khata & Financial Scorecard Totals
  const totalReceivables = useMemo(() => {
    const list = Array.isArray(customerList) ? customerList : customerList?.data || [];
    return list.reduce((sum, c) => sum + Math.max(0, Number(c.balance || c.current_balance || 0)), 0);
  }, [customerList]);

  const totalPayables = useMemo(() => {
    const list = Array.isArray(supplierList) ? supplierList : supplierList?.data || [];
    return list.reduce((sum, s) => sum + Math.max(0, Number(s.balance || s.payable || 0)), 0);
  }, [supplierList]);

  const totalExpenses = useMemo(() => {
    const list = Array.isArray(expenseList) ? expenseList : expenseList?.data || [];
    return list.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  }, [expenseList]);

  const netProfitLoss = useMemo(() => {
    if (stats?.netProfit !== undefined) return Number(stats.netProfit) || 0;
    const todaySales = Number(stats?.todaySales) || 0;
    const todayCogs = Number(stats?.todayCogs) || 0;
    const todayExp = Number(stats?.todayExpenses) || 0;
    return Math.round((todaySales - todayCogs - todayExp) * 100) / 100;
  }, [stats]);

  // 1. Sales Trend Data (Live Sales Only — Zero Fabricated Fallback).
  // Labels are real calendar dates ("19 Dec") on both ranges.
  const trendData = useMemo(() => {
    const raw = trendRange === 30 ? (stats?.trend30 || stats?.trend || []) : (stats?.trend || []);
    if (raw.length > 0) {
      return raw.map((d, i) => {
        const rev = Number(d.total) || 0;
        const ords = Number(d.count ?? d.transactions ?? 0);
        const iso = String(d.isoDate || d.date || '');
        const isIso = /^\d{4}-\d{2}-\d{2}/.test(iso);
        return {
          id: i,
          label: isIso ? fmtDayLabel(iso.slice(0, 10)) : String(d.date || d.day || d.label || `Day ${i + 1}`),
          fullLabel: isIso ? fmtDayLabel(iso.slice(0, 10)) : String(d.date || ''),
          revenue: rev,
          orders: ords,
          avgBill: ords > 0 ? Math.round(rev / ords) : 0,
        };
      });
    }
    // No stats yet: real last-N calendar dates at zero (honest empty).
    const n = trendRange === 30 ? 30 : 7;
    return Array.from({ length: n }, (_, i) => {
      const dt = new Date();
      dt.setDate(dt.getDate() - (n - 1 - i));
      const iso = dt.toISOString().slice(0, 10);
      return { id: i, label: fmtDayLabel(iso), fullLabel: fmtDayLabel(iso), revenue: 0, orders: 0, avgBill: 0 };
    });
  }, [stats, trendRange]);

  // 2. Today Hourly Customer Rush — REAL sale timestamps from the
  // stats endpoint (stats.hourly). Hours without sales stay zero;
  // nothing is distributed or estimated.
  const hourlyData = useMemo(() => {
    const byHour = new Map((stats?.hourly || []).map((h) => [Number(h.hour), h]));
    const fmtHour = (h) => {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const hr = h % 12 === 0 ? 12 : h % 12;
      return `${hr} ${suffix}`;
    };
    // Shop window 6 AM – 11 PM.
    return Array.from({ length: 18 }, (_, i) => {
      const h = i + 6;
      const row = byHour.get(h) || {};
      const rev = Math.round((Number(row.total) || 0) * 100) / 100;
      const ords = Number(row.count) || 0;
      return {
        id: i,
        label: fmtHour(h),
        fullLabel: `${fmtHour(h)} Today`,
        revenue: rev,
        orders: ords,
        avgBill: ords > 0 ? Math.round(rev / ords) : 0,
        peak: null,
      };
    });
  }, [stats]);

  // Active dataset for Restaurant ERP style Area Curve
  const activeData = chartMode === 'trend' ? trendData : hourlyData;
  const rawMax = Math.max(...activeData.map((d) => d.revenue), 1000);
  const stepUnit = rawMax <= 1000 ? 250 : rawMax <= 5000 ? 1000 : rawMax <= 20000 ? 5000 : 10000;
  const maxRevenue = Math.ceil(rawMax / stepUnit) * stepUnit;
  const maxIdx = activeData.reduce((maxI, d, i, arr) => (d.revenue > arr[maxI].revenue ? i : maxI), 0);

  const chartW = isNarrow ? 380 : 760;
  const chartH = 200;
  const padL = isNarrow ? 34 : 52;
  const padR = isNarrow ? 14 : 25;
  const padT = 25;
  const padB = 35;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const hasChartData = activeData.some((d) => d.revenue > 0);
  const points = activeData.map((d, i) => {
    const x = padL + (activeData.length > 1 ? (i / (activeData.length - 1)) * plotW : plotW / 2);
    const y = padT + plotH - (d.revenue / maxRevenue) * plotH;
    const isPeak = hasChartData && d.revenue > 0 && i === maxIdx
      ? (chartMode === 'trend' ? 'Highest Sales 🔥' : 'Peak Traffic ⚡')
      : null;
    return { x, y, ...d, isPeak };
  });

  const pathD = points.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x},${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, '');

  const areaD = points.length > 0
    ? `${pathD} L ${points[points.length - 1].x},${padT + plotH} L ${points[0].x},${padT + plotH} Z`
    : '';

  const totalPeriodRevenue = activeData.reduce((s, d) => s + d.revenue, 0);
  const totalPeriodOrders = activeData.reduce((s, d) => s + d.orders, 0);
  const avgPeriodBill = totalPeriodOrders > 0 ? Math.round(totalPeriodRevenue / totalPeriodOrders) : 0;
  const peakPoint = points[maxIdx] || points[0];

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <CardSkeleton className="h-72" />
          <CardSkeleton className="h-72" />
        </div>
      </div>
    );
  }

  const s = stats || { todaySales: 0, transactions: 0, avgBill: 0, lowStockCount: 0 };
  const isEmpty = !s.transactions && !(stats?.trend || []).some((d) => Number(d.total) > 0);
  const liveSplit = (stats?.paymentSplit || [])
    .map((p) => ({
      method: p.method || p.payment_method || p.name || 'cash',
      total: Number(p.total ?? p.amount ?? 0),
    }))
    .filter((p) => p.total > 0);
  const chartPaymentSplit = liveSplit;
  // Cash/Bank liquidity = today's drawer cash (net cash sales + khata
  // cash received), matching the day-close expected figure before
  // expenses. Stats provides cashInHand/bankInHand; the sales payment
  // split is only a fallback for older payloads.
  const splitCash = liveSplit.filter((p) => p.method === 'cash').reduce((sum, p) => sum + p.total, 0);
  const splitBank = liveSplit.filter((p) => ['card', 'bank'].includes(p.method)).reduce((sum, p) => sum + p.total, 0);
  const walletCash = Number.isFinite(Number(stats?.cashInHand)) && stats?.cashInHand != null ? Number(stats.cashInHand) : splitCash;
  const walletBank = Number.isFinite(Number(stats?.bankInHand)) && stats?.bankInHand != null ? Number(stats.bankInHand) : splitBank;
  const khataCashToday = Number(stats?.khataCashToday || 0);
  const liveTop = (stats?.topProducts || [])
    .map((p) => ({
      name: p.name || p.product || p.product_name || 'Item',
      qty: Number(p.qty ?? p.quantity ?? 0),
    }))
    .filter((p) => p.qty > 0);
  const suiteProductsList = productsList.filter((p) => packMatches(getProductPack(p), pack));
  const suiteNameSet = new Set(suiteProductsList.map((p) => String(p.name || '').trim().toLowerCase()));
  const filteredLiveTop = liveTop.filter((item) => pack === 'all' || suiteNameSet.size === 0 || suiteNameSet.has(String(item.name || '').trim().toLowerCase()));
  // Zero sales -> empty state, never zero-height "top" bars.
  const chartTopProducts = filteredLiveTop;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <h1 className={cx('text-xl sm:text-2xl font-extrabold text-[#111418] dark:text-gray-100 min-w-0', fontCls)}>
            {pack === 'grocery' ? (lang === 'ur' ? 'گروسری و سپر اسٹور ڈیش بورڈ' : lang === 'ur-roman' ? 'Grocery & Supermarket Dashboard' : 'Grocery & Supermarket Dashboard') :
             pack === 'garments' ? (lang === 'ur' ? 'گارمنٹس و کلاتھ کینڈیلا ڈیش بورڈ' : 'Garments & Footwear RMS Dashboard') :
             pack === 'chakki' ? (lang === 'ur' ? 'آٹا چکی و غلہ منڈی ڈیش بورڈ' : lang === 'ur-roman' ? 'Atta Chakki & Ghalla Mandi Dashboard' : 'Atta Chakki & Flour Mill Dashboard') :
             pack === 'cosmetics' ? (lang === 'ur' ? 'کاسمیٹکس و بیوٹی اسٹور ڈیش بورڈ' : 'Cosmetics & Beauty Store Dashboard') :
             pack === 'hardware' ? (lang === 'ur' ? 'ہارڈویئر و سینیٹری اسٹور ڈیش بورڈ' : 'Hardware & Sanitary Store Dashboard') :
             pack === 'distribution' ? (lang === 'ur' ? 'ڈسٹری بیوشن و ہول سیل ڈیش بورڈ' : lang === 'ur-roman' ? 'Distribution & Wholesale Dashboard' : 'Distribution & Wholesale Dashboard') :
             t('dash.title')}
          </h1>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-accent-dark dark:text-accent-strong bg-accent-light dark:bg-accent/15 border border-accent/25 rounded-full px-2.5 py-1">
            <span className="live-dot" aria-hidden />
            {t('dash.live')}
          </span>
          {refreshing && (
            <span className="text-[11px] font-semibold text-muted" aria-live="polite">
              {lang === 'ur-roman' ? 'Update ho raha hai…' : 'Updating…'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-muted bg-surface dark:bg-[#12181f] border border-line dark:border-white/10 rounded-full px-4 py-2">
            {t('common.today')}
          </span>
        </div>
      </div>

      {/* ── 6-CARD EXECUTIVE KPI GRID (Pharmigo Executive Style - Clean & Uncluttered) ── */}
      <div className="grid gap-3 sm:gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr))]">
        {/* Card 1: Gross Sales / Today Revenue */}
        <Link
          to="/reports"
          className="glass-card kpi-card kpi-grad kpi-grad-emerald card-rise card-rise-1 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-emerald-500/50 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-emerald-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiSales')}
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 group-hover:scale-110 transition-transform shrink-0">
              <IconCash className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className="text-base xl:text-lg font-black whitespace-nowrap leading-tight tabular-nums text-slate-900 dark:text-white font-mono tracking-tight group-hover:scale-[1.02] transition-transform">
              {fmtRs(s.todaySales)}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] flex items-center gap-0.5 whitespace-nowrap shrink-0">
                ⚡ {t('dash.live')}
              </span>
              <span className="text-[11px] text-muted font-medium truncate">
                {s.transactions || 0} {t('dash.bills')}
              </span>
            </div>
            <KpiSparkline values={trendData.map((d) => d.revenue)} />
          </div>
        </Link>

        {/* Card 2: Net Profit & Loss */}
        <Link
          to="/reports"
          className="glass-card kpi-card kpi-grad kpi-grad-cyan card-rise card-rise-2 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-cyan-500/50 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-cyan-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiProfit')}
            </span>
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-500 dark:text-cyan-400 group-hover:scale-110 transition-transform shrink-0">
              <IconTrend className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className={cx(
              'text-base xl:text-lg font-black whitespace-nowrap leading-tight tabular-nums font-mono tracking-tight group-hover:scale-[1.02] transition-transform',
              netProfitLoss >= 0 ? 'text-cyan-600 dark:text-cyan-400' : 'text-rose-600 dark:text-rose-400'
            )}>
              {fmtRs(netProfitLoss)}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className={cx(
                'px-1.5 py-0.5 rounded font-bold text-[10px] whitespace-nowrap shrink-0',
                netProfitLoss >= 0
                  ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              )}>
                {netProfitLoss >= 0 ? t('dash.surplus') : t('dash.loss')}
              </span>
              <span className="text-[11px] text-muted font-medium truncate">
                {t('dash.plReport')}
              </span>
            </div>
            <KpiSparkline values={trendData.map((d) => d.revenue)} />
          </div>
        </Link>

        {/* Card 3: Stock Asset Value */}
        <Link
          to="/products"
          className="glass-card kpi-card kpi-grad kpi-grad-blue card-rise card-rise-3 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-blue-500/50 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-blue-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiStock')}
            </span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 dark:text-blue-400 group-hover:scale-110 transition-transform shrink-0">
              <IconBox className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className="text-base xl:text-lg font-black whitespace-nowrap leading-tight tabular-nums text-blue-600 dark:text-blue-400 font-mono tracking-tight group-hover:scale-[1.02] transition-transform">
              {fmtRs(retailTotal)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted font-medium mt-1.5">
              <span className="truncate">{`${t('dash.cost')}: ${fmtRs(costTotal)}`}</span>
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                {productsList.length} SKUs
              </span>
            </div>
          </div>
        </Link>

        {/* Card 4: Customer Khata Receivables (پیسے لینے ہیں) */}
        <Link
          to="/customers"
          className="glass-card kpi-card kpi-grad kpi-grad-gold card-rise card-rise-4 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-[#d4af37]/60 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-amber-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiKhataIn')}
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 dark:text-amber-400 group-hover:scale-110 transition-transform shrink-0">
              <IconUsers className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className="text-base xl:text-lg font-black whitespace-nowrap leading-tight tabular-nums text-amber-600 dark:text-amber-400 font-mono tracking-tight group-hover:scale-[1.02] transition-transform">
              {fmtRs(totalReceivables)}
            </div>
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1.5 flex items-center gap-1 group-hover:underline truncate">
              <span>{`${customerList.filter(c => Number(c.balance || c.current_balance) > 0).length} ${t('dash.debtors')}`}</span>
            </p>
          </div>
        </Link>

        {/* Card 5: Supplier Payables (پیسے دینے ہیں) */}
        <Link
          to="/suppliers"
          className="glass-card kpi-card kpi-grad kpi-grad-rose card-rise card-rise-5 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-rose-500/50 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-rose-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiKhataOut')}
            </span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500 dark:text-rose-400 group-hover:scale-110 transition-transform shrink-0">
              <IconTruck className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className="text-base xl:text-lg font-black whitespace-nowrap tabular-nums text-rose-700 dark:text-rose-400 tracking-tight group-hover:scale-[1.02] transition-transform">
              {fmtRs(totalPayables)}
            </div>
            <p className="text-[11px] text-rose-700 dark:text-rose-400 font-medium mt-1.5 flex items-center gap-1 group-hover:underline truncate">
              <span>{`${supplierList.filter(s => Number(s.balance || s.payable) > 0).length} ${t('dash.vendors')}`}</span>
            </p>
          </div>
        </Link>

        {/* Card 6: Counter Cash & Bank Liquidity */}
        <Link
          to="/day-close"
          className="glass-card kpi-card kpi-grad kpi-grad-violet card-rise card-rise-6 rounded-2xl p-4 lg:p-5 border min-w-0 border-line dark:border-white/10 hover:border-purple-500/50 transition-all group relative overflow-hidden shadow-xs hover:shadow-md cursor-pointer block space-y-3"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-purple-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight line-clamp-2 min-h-[2.2em]">
              {t('dash.kpiCash')}
            </span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500 dark:text-purple-400 group-hover:scale-110 transition-transform shrink-0">
              <IconPOS className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div>
            <div className="text-base xl:text-lg font-black whitespace-nowrap tabular-nums text-purple-600 dark:text-purple-400 tracking-tight group-hover:scale-[1.02] transition-transform">
              {fmtRs(walletCash + walletBank)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted font-medium mt-1.5">
              <span className="truncate">{`${t('dash.cashLabel')}: ${fmtRs(walletCash)}`}</span>
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-400 shrink-0 whitespace-nowrap">
                {t('dash.dayCloseLink')}
              </span>
            </div>
            <KpiSparkline values={trendData.reduce((acc, d) => { acc.push((acc[acc.length - 1] || 0) + d.revenue); return acc; }, [])} />
          </div>
        </Link>
      </div>

      {/* ── COMMERCIAL RETAIL ANALYTICS (Candela RMS Style) ── */}
      <div className="space-y-6 pt-1 pb-14">
        {/* Top Quick Actions Bar (Candela Style) */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-xl">🏪</span>
            <div>
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {pack === 'grocery' ? 'Grocery & Supermarket POS' :
                 pack === 'distribution' ? 'FMCG Distribution & Wholesale Agency' :
                 pack === 'garments' ? 'Garments & Footwear RMS (Candela Mode)' :
                 pack === 'chakki' ? 'Atta Chakki & Flour Mill Counter' :
                 pack === 'cosmetics' ? 'Cosmetics & Beauty Care Center' :
                 (pack === 'hardware' || pack === 'retail') ? 'Hardware & Sanitary Commercial Store' : 'Commercial Retail Management'}
              </span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                {lang === 'ur' ? 'کلاؤڈ اور آف لائن ہائبرڈ ہم آہنگی فعال ہے' : 'Hybrid Cloud & Local Dexie Sync Active'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to="/pos"
              className="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-black transition shadow-sm flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>⚡</span><span>{lang === 'ur' ? 'نیا بل بنائیں (POS)' : '+ New Sale (POS)'}</span>
            </Link>
            <Link
              to="/products"
              className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
            >
              <span>📦</span><span>{lang === 'ur' ? 'آئٹم شامل کریں' : '+ Add Item'}</span>
            </Link>
            {(pack === 'distribution' || pack === 'all') && (
              <>
                <Link
                  to="/order-booker"
                  className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
                >
                  <span>📋</span><span>{lang === 'ur' ? 'آرڈر بوکر' : lang === 'ur-roman' ? 'Order Booker DSR' : 'Order Booker'}</span>
                </Link>
                <Link
                  to="/distribution"
                  className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
                >
                  <span>🚚</span><span>{lang === 'ur' ? 'وین ڈسپچ' : 'Fleet Dispatch'}</span>
                </Link>
              </>
            )}
            {(pack === 'garments' || pack === 'all') && (
              <Link
                to="/uniform-matrix"
                className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
              >
                <span>👗</span><span>{lang === 'ur' ? 'سائز و کلر میٹرکس' : 'Size/Color Matrix'}</span>
              </Link>
            )}
            {(pack === 'grocery' || pack === 'cosmetics' || pack === 'distribution' || pack === 'all') && (
              <Link
                to="/expiry"
                className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
              >
                <span>⏰</span><span>{lang === 'ur' ? 'ایکسپائری الرٹس' : 'Expiry Tracker'}</span>
              </Link>
            )}
            <Link
              to={pack === 'chakki' ? '/chakki' : '/reports'}
              className="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
            >
              <span>📊</span>
              <span>
                {pack === 'chakki' ? (lang === 'ur' ? 'چکی رپورٹس' : 'Chakki Reports') :
                 pack === 'cosmetics' ? (lang === 'ur' ? 'کاسمیٹکس رپورٹس' : 'Cosmetics Reports') :
                 pack === 'grocery' ? (lang === 'ur' ? 'گروسری رپورٹس' : 'Grocery Reports') :
                 pack === 'distribution' ? (lang === 'ur' ? 'ڈسٹری بیوشن رپورٹس' : 'Distribution Reports') :
                 pack === 'garments' ? (lang === 'ur' ? 'کینڈیلا رپورٹس' : 'Candela Reports') :
                 (pack === 'hardware' || pack === 'retail') ? (lang === 'ur' ? 'ہارڈویئر رپورٹس' : 'Hardware Reports') :
                 (lang === 'ur' ? 'سیلز رپورٹس' : 'Sales Reports')}
              </span>
            </Link>
              <Link
                to="/day-close"
                className="px-3 py-2.5 min-h-[40px] rounded-xl bg-surface dark:bg-white/10 hover:bg-gray-100 dark:hover:bg-white/15 text-xs font-bold transition border border-line dark:border-white/10 flex items-center gap-1.5"
              >
                <span>📋</span><span>{lang === 'ur' ? 'ڈے کلوز' : 'Day Close'}</span>
              </Link>
            </div>
          </div>

          {/* Dedicated Atta Chakki Godown & Milling Live Engine */}
          {pack === 'chakki' && chakkiStats && (
            <div className="card p-5 space-y-4 bg-gradient-to-br from-amber-500/[0.04] via-emerald-500/[0.04] to-transparent border-amber-500/20">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line dark:border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl p-2 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">🌾</span>
                  <div>
                    <h3 className={cx('font-black text-sm text-gray-900 dark:text-gray-100', fontCls)}>
                      {lang === 'ur' ? 'آٹا چکی و غلہ منڈی لائیو انوینٹری و پسائی کاؤنٹر' : 'Atta Chakki & Flour Mill Godown & Milling Live Engine'}
                    </h3>
                    <p className="text-xs text-muted">
                      {lang === 'ur' ? 'گندم گودام، تازہ پسائی آٹا، چوکر سوجی اور آج کی پسائی اجرت' : 'Raw wheat godown stock, fresh flour, chokar by-product & milling runs'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to="/chakki"
                    className="px-3.5 py-2.5 min-h-[40px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition shadow-sm flex items-center gap-1.5"
                  >
                    <span>⚙️</span><span>{lang === 'ur' ? 'چکی مینجر کھولیں ←' : 'Open Chakki Operations →'}</span>
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      {lang === 'ur' ? 'گندم خام (گودام)' : 'Raw Wheat Stock'}
                    </span>
                    <span className="text-base">🌾</span>
                  </div>
                  <div className="text-xl font-black font-mono text-amber-700 dark:text-amber-300 mt-1">
                    {chakkiStats.raw_wheat_kg} <span className="text-xs font-normal">kg</span>
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">
                    ≈ {Math.round((chakkiStats.raw_wheat_kg || 0) / 40)} {lang === 'ur' ? 'من' : 'maunds'}
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {lang === 'ur' ? 'چکی آٹا و تھیلے' : 'Flour & Packaged Bags'}
                    </span>
                    <span className="text-base">🍚</span>
                  </div>
                  <div className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300 mt-1">
                    {chakkiStats.loose_flour_kg} <span className="text-xs font-normal">kg</span>
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">
                    + {chakkiStats.total_bags} {lang === 'ur' ? 'تیار تھیلے' : 'Packed Bags'}
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-orange-500/10 border border-orange-500/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
                      {lang === 'ur' ? 'چوکر بائے پراڈکٹ' : 'Wheat Bran (Chokar)'}
                    </span>
                    <span className="text-base">🌾</span>
                  </div>
                  <div className="text-xl font-black font-mono text-orange-700 dark:text-orange-300 mt-1">
                    {chakkiStats.chokar_kg} <span className="text-xs font-normal">kg</span>
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">
                    {lang === 'ur' ? 'چوکر و فیڈ اسٹاک' : 'By-product feed'}
                  </span>
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      {lang === 'ur' ? 'آج کی چکی پسائی' : "Today's Peesai"}
                    </span>
                    <span className="text-base">⚙️</span>
                  </div>
                  <div className="text-xl font-black font-mono text-blue-700 dark:text-blue-300 mt-1">
                    {fmtRs(chakkiStats.today_peesai?.income || 0)}
                  </div>
                  <span className="text-[10px] text-muted block mt-0.5">
                    {chakkiStats.today_peesai?.count || 0} {lang === 'ur' ? 'آرڈرز' : 'orders'} · {chakkiStats.today_peesai?.wheat_kg || 0} kg
                  </span>
                </div>
              </div>
            </div>
          )}

        </div>
      {/* ── COMMERCIAL VISUAL ANALYTICS & DASHBOARD GRAPHS ── */}
        <div className="space-y-6">
          {(isEmpty || demoLoaded) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-500/12 via-lime-400/10 to-teal-500/10 border border-emerald-500/25 shadow-2xs">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span>
                  {demoLoaded
                    ? (lang === 'ur-roman'
                      ? 'Demo data chal raha hai — ye sample products aur khata hai, asal sale nahi. Asal dukaan shuru karne se pehle saaf kar dein.'
                      : 'Demo data is loaded — sample products and khata, not real sales. Clear it before running the real shop.')
                    : productsList.length === 0
                      ? (lang === 'ur-roman'
                        ? 'Dukaan khaali hai — pehla product add karo, ya sirf dekhne ke liye demo data load karo.'
                        : 'Your shop is empty — add your first product, or load demo data just to explore.')
                      : (lang === 'ur-roman'
                        ? 'Store tayyar hai — pehli POS sale banao, graph aur wallet asal hisaab se bhar jayenge.'
                        : 'Store ready — make the first POS sale and the charts fill from real bills.')}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {demoLoaded ? (
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => handleDemo(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black shadow-xs hover:bg-rose-500 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {demoBusy ? '…' : (lang === 'ur-roman' ? 'Demo data saaf karo' : 'Clear demo data')}
                  </button>
                ) : productsList.length === 0 && (
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => handleDemo(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-white/10 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-black shadow-xs hover:bg-emerald-500/10 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {demoBusy ? '…' : (lang === 'ur-roman' ? 'Demo data load karo' : 'Load demo data')}
                  </button>
                )}
                <Link
                  to="/pos"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-lime-400 text-white dark:text-slate-950 text-xs font-black shadow-xs hover:opacity-90 transition"
                >
                  <IconPOS className="w-3.5 h-3.5" />
                  <span>{t('dash.makeFirstSale')}</span>
                </Link>
              </div>
            </div>
          )}
          {/* Top Analytics Row: Restaurant ERP Style Area Curve + Payment Donut */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            {/* Main Interactive SVG Area Curve Chart (xl:col-span-8) */}
            <div className="xl:col-span-8 p-5 rounded-2xl bg-surface dark:bg-[#12181f] border border-emerald-500/30 dark:border-emerald-500/25 shadow-sm space-y-4 flex flex-col justify-between">
              {/* Header with Dual Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line dark:border-white/10 pb-3">
                <div>
                  <h3 className="font-bold text-sm text-gray-900 dark:text-gray-100 flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs">⚡</span>
                    <span>
                      {chartMode === 'trend'
                        ? (lang === 'ur' ? `${trendRange} روزہ سیلز گراف و تجزیات (Sales Trend Curve)` : `${trendRange}-Day Sales Trend & Revenue Curve`)
                        : (lang === 'ur' ? 'آج کا گھنٹہ وار کسٹمر رش (Hourly Peak Rush)' : 'Hourly Peak Customer Rush & Bill Volume')}
                    </span>
                  </h3>
                  <p className="text-[11px] text-muted mt-0.5">
                    {chartMode === 'trend'
                      ? (lang === 'ur'
                          ? (trendRange === 30 ? 'پچھلے 30 دن کی یومیہ سیلز اور سب سے زیادہ فروخت کا دن' : 'ہفتہ وار یومیہ سیلز اور سب سے زیادہ فروخت کا دن')
                          : (trendRange === 30 ? 'Daily turnover over the past 30 days with peak revenue day marker' : '7-day daily turnover with peak revenue day marker'))
                      : (lang === 'ur' ? 'صبح تا رات گاہکوں کے رش، کاؤنٹر ٹریفک اور سیلز کا لائیو کرَو' : 'Real-time customer rush curve from morning opening to late night close')}
                  </p>
                </div>

                {/* Dual Mode Switcher Tabs + Capsules / Spline Switcher */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <div className="flex items-center p-0.5 bg-gray-100 dark:bg-white/[0.06] rounded-xl border border-line dark:border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={() => setChartVisual('capsules')}
                      className={cx(
                        'px-2.5 py-1 rounded-lg transition text-[11px] font-black',
                        chartVisual === 'capsules'
                          ? 'bg-slate-900 dark:bg-lime-400 text-white dark:text-slate-950 shadow-xs'
                          : 'text-muted hover:text-gray-900 dark:hover:text-gray-100'
                      )}
                    >
                      Capsules
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartVisual('spline')}
                      className={cx(
                        'px-2.5 py-1 rounded-lg transition text-[11px] font-black',
                        chartVisual === 'spline'
                          ? 'bg-slate-900 dark:bg-lime-400 text-white dark:text-slate-950 shadow-xs'
                          : 'text-muted hover:text-gray-900 dark:hover:text-gray-100'
                      )}
                    >
                      Spline
                    </button>
                  </div>

                  {chartMode === 'trend' && (
                  <div className="flex items-center p-0.5 bg-gray-100 dark:bg-white/[0.06] rounded-xl border border-line dark:border-white/10 text-xs" role="tablist" aria-label="Trend range">
                    {[7, 30].map((r) => (
                      <button
                        key={r}
                        type="button"
                        role="tab"
                        aria-selected={trendRange === r}
                        onClick={() => setTrendRange(r)}
                        className={cx('tab-pill px-2.5 py-1 rounded-lg text-[11px] font-black', trendRange === r ? 'bg-emerald-700 text-white shadow-xs' : 'text-muted hover:text-gray-900 dark:hover:text-gray-100')}
                      >
                        {r} {lang === 'ur-roman' ? 'Din' : 'Days'}
                      </button>
                    ))}
                  </div>
                  )}
                  <div className="flex items-center p-0.5 bg-gray-100 dark:bg-white/[0.06] rounded-xl border border-line dark:border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={() => setChartMode('trend')}
                      className={cx(
                        'px-3 py-1 rounded-lg transition text-xs flex items-center gap-1.5',
                        chartMode === 'trend'
                          ? 'bg-emerald-700 text-white shadow-xs font-bold'
                          : 'text-muted hover:text-gray-900 dark:hover:text-gray-100 font-medium'
                      )}
                    >
                      <span>📈</span>
                      <span>{lang === 'ur' ? `${trendRange} روزہ سیلز` : `${trendRange}-Day Trend`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMode('hourly')}
                      className={cx(
                        'px-3 py-1 rounded-lg transition text-xs flex items-center gap-1.5',
                        chartMode === 'hourly'
                          ? 'bg-emerald-700 text-white shadow-xs font-bold'
                          : 'text-muted hover:text-gray-900 dark:hover:text-gray-100 font-medium'
                      )}
                    >
                      <span>⚡</span>
                      <span>{lang === 'ur' ? 'آج کا رش' : 'Today Rush'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Interactive SVG Area Chart */}
              <div className="relative w-full overflow-hidden select-none py-1">
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-56 sm:h-64 overflow-hidden">
                  <defs>
                    <linearGradient id="shopigoCurveGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={dark ? '#10B981' : '#059669'} stopOpacity="0.45" />
                      <stop offset="60%" stopColor={dark ? '#10B981' : '#059669'} stopOpacity="0.12" />
                      <stop offset="100%" stopColor={dark ? '#10B981' : '#059669'} stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Grid Guidelines & Y-Axis Labels */}
                  {[0.25, 0.5, 0.75, 1.0].map((frac) => {
                    const val = Math.round(maxRevenue * frac);
                    const y = padT + plotH - (val / maxRevenue) * plotH;
                    return (
                      <g key={frac}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke={dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}
                          strokeDasharray="4 4"
                        />
                        <text
                          x={padL - 8}
                          y={y + 3}
                          fill={dark ? '#9ca3af' : '#475569'}
                          fontSize="10"
                          fontFamily="monospace"
                          textAnchor="end"
                        >
                          {val >= 1000 ? `${Math.round(val / 1000)}k` : val}
                        </text>
                      </g>
                    );
                  })}

                  {chartVisual === 'spline' ? (
                    <>
                      {/* Area Gradient Fill */}
                      {areaD && <path d={areaD} fill="url(#shopigoCurveGrad)" />}

                      {/* Glowing Curved Line */}
                      {pathD && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke={dark ? '#10B981' : '#059669'}
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />
                      )}
                    </>
                  ) : (
                    <g>
                      <defs>
                        <linearGradient id="shopCapGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={dark ? '#bdf246' : '#65a30d'} />
                          <stop offset="100%" stopColor={dark ? '#10b981' : '#059669'} />
                        </linearGradient>
                      </defs>
                      {points.map((pt, idx, arr) => {
                        const capW = Math.max(12, Math.min(28, (plotW / Math.max(1, arr.length)) * 0.56));
                        const rx = pt.x - capW / 2;
                        // Zero revenue = zero fill (track only). A
                        // minimum-height block would fake a sale.
                        const fillH = pt.revenue > 0 ? Math.max(capW, padT + plotH - pt.y) : 0;
                        return (
                          <g
                            key={`sh-cap-${idx}`}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredPointIndex(idx)}
                            onMouseLeave={() => setHoveredPointIndex(null)}
                          >
                            <rect
                              x={rx}
                              y={padT}
                              width={capW}
                              height={plotH}
                              rx={capW / 2}
                              fill={dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'}
                            />
                            <rect
                              x={rx}
                              y={padT + plotH - fillH}
                              width={capW}
                              height={fillH}
                              rx={capW / 2}
                              fill="url(#shopCapGrad)"
                              className="bento-capsule-bar"
                            />
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* Interactive Points & Vertical Scanning Line */}
                  {points.map((pt, idx) => {
                    const isHovered = hoveredPointIndex === idx;
                    const isPeak = !!pt.isPeak;
                    return (
                      <g
                        key={idx}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredPointIndex(idx)}
                        onMouseLeave={() => setHoveredPointIndex(null)}
                      >
                        {/* Hover Scanning Line */}
                        {isHovered && (
                          <line
                            x1={pt.x}
                            y1={padT}
                            x2={pt.x}
                            y2={padT + plotH}
                            stroke={dark ? '#10B981' : '#059669'}
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                            opacity="0.9"
                          />
                        )}

                        {/* Circle Dot Marker */}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHovered ? 6 : isPeak ? 4.5 : 3.5}
                          fill={isHovered ? '#FFFFFF' : isPeak ? '#10B981' : dark ? '#34d399' : '#059669'}
                          stroke={isHovered ? '#10B981' : isPeak ? '#064e3b' : dark ? '#111827' : '#FFFFFF'}
                          strokeWidth={isHovered ? 3 : 2}
                          className="transition-all duration-150"
                        />

                        {/* Animated Pulse Ring on Peak */}
                        {isPeak && !isHovered && (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="8"
                            fill="none"
                            stroke={dark ? '#10B981' : '#059669'}
                            strokeWidth="1"
                            opacity="0.5"
                            className="animate-ping"
                          />
                        )}

                        {/* X-Axis Labels: real dates, thinned on 30-day range and on narrow phones so they never overlap/clip */}
                        {(trendRange !== 30 || chartMode !== 'trend' || idx % 5 === 0 || idx === points.length - 1 || isHovered) && (!isNarrow || idx % 3 === 0 || idx === points.length - 1 || isPeak || isHovered) && (
                          <text
                            x={pt.x}
                            y={padT + plotH + 18}
                            fill={isHovered ? '#10B981' : dark ? '#9ca3af' : '#6b7280'}
                            fontSize={isHovered ? '11' : '10'}
                            fontFamily="monospace"
                            fontWeight={isHovered || isPeak ? 'bold' : 'normal'}
                            textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                          >
                            {pt.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Honest empty plot: axes + dates stay, no fake curve */}
                {!hasChartData && (
                  <div className="absolute inset-0 grid place-items-center pointer-events-none">
                    <div className="text-center px-4">
                      <div className="text-2xl mb-1">📉</div>
                      <p className="text-xs font-bold text-muted">
                        {chartMode === 'trend'
                          ? (lang === 'ur-roman' ? 'Is muddat me abhi koi sale nahi — pehli sale par graph yahan bane ga' : 'No sales in this period yet — the curve appears after the first sale')
                          : (lang === 'ur-roman' ? 'Aaj abhi koi sale nahi — rush asal billon ke waqt se bane ga' : 'No sales today yet — rush is built from real bill times')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Floating Glassmorphism Tooltip */}
                {hoveredPointIndex !== null && points[hoveredPointIndex] && (
                  <div
                    className="absolute z-20 pointer-events-none p-3 rounded-2xl bg-slate-950/95 dark:bg-gray-900/95 border border-emerald-500/60 shadow-2xl backdrop-blur-md text-xs font-mono -translate-x-1/2 -translate-y-full transition-transform"
                    style={{
                      left: `${Math.min(80, Math.max(20, (points[hoveredPointIndex].x / chartW) * 100))}%`,
                      top: `${Math.max(12, (points[hoveredPointIndex].y / chartH) * 100 - 8)}%`,
                    }}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                      <span>📅 {points[hoveredPointIndex].fullLabel || points[hoveredPointIndex].label}</span>
                      {points[hoveredPointIndex].isPeak && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-[10px] text-emerald-300 font-sans font-bold">
                          {points[hoveredPointIndex].isPeak}
                        </span>
                      )}
                    </div>
                    <div className="text-white mt-1.5 flex items-center justify-between gap-4">
                      <span className="text-gray-400">{lang === 'ur' ? 'سیلز ریونیو:' : lang === 'ur-roman' ? 'Kul Sale:' : 'Gross Sales:'}</span>
                      <span className="font-black text-emerald-300 text-sm">
                        {fmtRs(points[hoveredPointIndex].revenue)}
                      </span>
                    </div>
                    <div className="text-gray-300 mt-0.5 flex items-center justify-between gap-4 text-[11px]">
                      <span className="text-gray-400">{lang === 'ur' ? 'کل بل / رسیدیں:' : 'Counter Bills:'}</span>
                      <span className="font-bold text-blue-300">{points[hoveredPointIndex].orders} bills</span>
                    </div>
                    <div className="text-gray-400 mt-0.5 flex items-center justify-between gap-4 text-[10px]">
                      <span>{lang === 'ur' ? 'اوسط بل:' : 'Avg Bill:'}</span>
                      <span className="font-mono text-purple-300">{fmtRs(points[hoveredPointIndex].avgBill)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom 4-KPI Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-line dark:border-white/10 text-xs">
                <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-line dark:border-white/10">
                  <span className="text-[10px] text-muted block">
                    {chartMode === 'trend'
                      ? (lang === 'ur' ? 'سب سے زیادہ سیل کا دن' : 'Peak Sales Day')
                      : (lang === 'ur' ? 'سب سے زیادہ رش کا وقت' : 'Peak Rush Hour')}
                  </span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono text-xs flex items-center gap-1 mt-0.5 truncate">
                    <span>🔥</span>
                    <span>{hasChartData ? `${peakPoint?.label || '—'} (${fmtRs(peakPoint?.revenue || 0)})` : '—'}</span>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-line dark:border-white/10">
                  <span className="text-[10px] text-muted block">
                    {chartMode === 'trend'
                      ? (lang === 'ur' ? 'مدت کی کل سیل' : `${trendRange}-Day Total Sales`)
                      : (lang === 'ur' ? 'آج کی کل سیل' : 'Period Total Sales')}
                  </span>
                  <span className="font-bold text-gray-900 dark:text-gray-100 font-mono text-xs block mt-0.5">
                    {fmtRs(totalPeriodRevenue)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-line dark:border-white/10">
                  <span className="text-[10px] text-muted block">
                    {lang === 'ur' ? 'کل کاؤنٹر رسیدیں' : 'Total Bills Issued'}
                  </span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 font-mono text-xs block mt-0.5">
                    {totalPeriodOrders} bills
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-line dark:border-white/10">
                  <span className="text-[10px] text-muted block">
                    {lang === 'ur' ? 'اوسط بل سائز' : 'Avg Basket Value'}
                  </span>
                  <span className="font-bold text-purple-600 dark:text-purple-400 font-mono text-xs block mt-0.5">
                    {fmtRs(avgPeriodBill)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Stack: Radiant Store Treasury Wallet + Payment Methods Breakdown */}
            <div className="xl:col-span-4 space-y-5 flex flex-col">
              {/* Signature Tokari Store Liquidity Wallet Hero */}
              <div className="tokari-wallet-card preserve-dark rounded-3xl p-5 border border-lime-400/35 space-y-3.5 relative overflow-hidden">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider opacity-85">
                      {lang === 'ur' ? 'اسٹور کیش فلو والٹ' : 'Store Liquidity Wallet'}
                    </p>
                    <p className="text-[11px] opacity-75">
                      {lang === 'ur' ? 'آج کی سیلز و پی او ایس پلس' : 'Today Turnover & Stock Coverage'}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-black/20 border border-white/15">
                    {productsList.length} SKUs
                  </span>
                </div>

                <div>
                  <div className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums font-mono">
                    {fmtRs(Number(stats?.todaySales || totalPeriodRevenue || 0))}
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5 font-mono">
                    {`${totalPeriodOrders} Bills · Avg ${fmtRs(avgPeriodBill)}`}
                  </p>
                </div>

                {/* Real wallet summary: where today's money sits */}
                {(() => {
                  // Current positions, not the sales tender split: cash
                  // is drawer cash (incl. khata receipts), khata is the
                  // receivable still outstanding after payments.
                  const cashAmt = walletCash;
                  const bankAmt = walletBank;
                  const khataAmt = totalReceivables;
                  const walletTotal = Math.max(0, cashAmt) + Math.max(0, bankAmt) + Math.max(0, khataAmt);
                  const rows = [
                    { label: lang === 'ur-roman' ? 'Cash (naqd)' : 'Cash in hand', amt: cashAmt, bar: 'bg-emerald-500' },
                    { label: lang === 'ur-roman' ? 'Bank / Card' : 'Bank / Card', amt: bankAmt, bar: 'bg-sky-500' },
                    { label: lang === 'ur-roman' ? 'Khata (udhar)' : 'On khata (credit)', amt: khataAmt, bar: 'bg-amber-500' },
                  ];
                  if (!walletTotal && !khataCashToday) {
                    return (
                      <p className="text-[11px] opacity-80 font-semibold">
                        {lang === 'ur-roman' ? 'Abhi koi wasooli nahi — pehli sale ke baad cash, bank aur khata ka hisaab yahan ayega' : 'No collections yet — cash, bank and khata split appears after the first sale'}
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {rows.map((r) => (
                        <div key={r.label}>
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span>{r.label}</span>
                            <span className="font-mono">{fmtRs(r.amt)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-black/15 dark:bg-white/15 overflow-hidden mt-0.5">
                            <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${walletTotal ? Math.max(0, Math.min(100, Math.round((r.amt / walletTotal) * 100))) : 0}%` }} />
                          </div>
                        </div>
                      ))}
                      <div className="flex items-center justify-between text-[11px] font-bold pt-1 border-t border-black/10 dark:border-white/15">
                        <span>{lang === 'ur-roman' ? 'Aaj khata cash wasool' : 'Khata cash received today'}</span>
                        <span className="font-mono">{fmtRs(khataCashToday)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2 pt-0.5">
                  <Link
                    to="/pos"
                    className="w-8 h-8 rounded-full bg-slate-950 text-white hover:scale-105 transition grid place-items-center text-xs font-black"
                    title="Open POS"
                  >
                    +
                  </Link>
                  <Link
                    to="/expenses"
                    className="w-8 h-8 rounded-full bg-slate-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black"
                    title="Expenses"
                  >
                    $
                  </Link>
                  <Link
                    to="/reports"
                    className="w-8 h-8 rounded-full bg-slate-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black"
                    title="Reports"
                  >
                    ↗
                  </Link>
                  <span className="ms-auto text-[11px] font-mono font-bold opacity-85">
                    {lowStock.length} low stock
                  </span>
                </div>
              </div>

              {/* Payment Methods Breakdown (Side Donut Chart) */}
              <div className="p-5 rounded-2xl bg-surface dark:bg-[#12181f] border border-line dark:border-white/10 shadow-sm space-y-4 flex flex-col justify-between flex-1">
              <div className="border-b border-line dark:border-white/10 pb-3">
                <h3 className={cx('text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2', fontCls)}>
                  <span className="p-1 rounded-lg bg-blue-500/15 text-blue-500 text-xs">💳</span>
                  <span>{t('dash.payments')}</span>
                </h3>
                <p className="text-[11px] text-muted mt-0.5">
                  {lang === 'ur' ? 'نقد، بینک، کارڈ اور ادھار ادائیگیوں کا تناسب' : lang === 'ur-roman' ? 'Cash, bank, card aur khata adaiygi ka hisaab' : 'Cash, Bank/Card, Wallet & Credit Tender Distribution'}
                </p>
              </div>

              {chartPaymentSplit.length === 0 ? (
                <div className="h-56 grid place-items-center text-center px-4">
                  <div>
                    <div className="text-3xl mb-2">💳</div>
                    <p className="text-xs text-muted">{lang === 'ur-roman' ? 'Abhi koi payment nahi — pehli sale par cash/card/khata ka hisaab yahan ayega' : 'No payments yet — cash/card/credit split appears after the first sale'}</p>
                  </div>
                </div>
              ) : (
              <div className="h-56">
                <Suspense fallback={<Skeleton className="h-full w-full" />}>
                  <PaymentSplitChart data={chartPaymentSplit} dark={dark} />
                </Suspense>
              </div>
              )}

              <div className="flex flex-wrap gap-2 justify-center pt-2 border-t border-line dark:border-white/10">
                {chartPaymentSplit.map((p, i) => (
                  <span
                    key={p.method}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 px-2 py-1 rounded-lg bg-gray-50 dark:bg-white/[0.04] border border-line dark:border-white/10"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: (dark ? PIE_COLORS_DARK : PIE_COLORS_LIGHT)[i % PIE_COLORS_DARK.length] }} />
                    <span className="font-mono">{String(p.method).toUpperCase()}: {fmtRs(p.total)}</span>
                  </span>
                ))}
              </div>
            </div>

              {/* Khata Ageing (real FIFO buckets from backend) */}
              <div className="p-5 rounded-2xl bg-surface dark:bg-[#12181f] border border-line dark:border-white/10 shadow-sm space-y-4">
                <div className="border-b border-line dark:border-white/10 pb-3">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-amber-500/15 text-amber-500 text-xs">📒</span>
                    <span>{lang === 'ur-roman' ? 'Khata Ageing — Udhar Kitna Purana' : 'Khata Ageing — How Old Is The Credit'}</span>
                  </h3>
                  <p className="text-[11px] text-muted mt-0.5">
                    {lang === 'ur-roman' ? 'Sab se purani baqi entry se hisaab — 60+ din wala pehle wasool karo' : 'Aged from the oldest outstanding entry — chase 60+ days first'}
                  </p>
                </div>
                {(() => {
                  const ageing = stats?.khataAgeing || [];
                  const totalAge = ageing.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
                  if (!totalAge) {
                    // Never contradict the KPI: if receivables exist
                    // but ageing detail is missing, say so honestly.
                    if (totalReceivables > 0) {
                      return (
                        <div className="py-8 text-center">
                          <div className="text-3xl mb-2">📒</div>
                          <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                            {lang === 'ur-roman' ? `Khata baqaya ${fmtRs(totalReceivables)} hai — umar ki tafseel load nahi hui` : `Khata outstanding is ${fmtRs(totalReceivables)} — ageing detail did not load`}
                          </p>
                          <Link to="/customers" className="inline-block mt-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline">
                            {lang === 'ur-roman' ? 'Khata kholo ←' : 'Open khata →'}
                          </Link>
                        </div>
                      );
                    }
                    return (
                      <div className="py-8 text-center">
                        <div className="text-3xl mb-2">✅</div>
                        <p className="text-xs text-muted">{lang === 'ur-roman' ? 'Koi baqaya khata nahi — sab hisaab saaf hai' : 'No outstanding khata — all clear'}</p>
                      </div>
                    );
                  }
                  const maxAmt = Math.max(...ageing.map((b) => Number(b.amount) || 0), 1);
                  const colors = ['#10b981', '#84cc16', '#f59e0b', '#f43f5e'];
                  return (
                    <div className="space-y-3">
                      <svg viewBox="0 0 320 120" className="w-full h-28" role="img" aria-label="Khata ageing chart">
                        {ageing.map((b, i) => {
                          const amt = Number(b.amount) || 0;
                          const h = Math.max(3, (amt / maxAmt) * 84);
                          const x = 18 + i * 78;
                          return (
                            <g key={b.bucket}>
                              <rect x={x} y={100 - h} width="44" height={h} rx="8" fill={colors[i]} className="bar-grow" style={{ animationDelay: `${i * 90}ms` }} />
                              <text x={x + 22} y={94 - h} textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="bold" fill={dark ? '#e5e7eb' : '#111827'}>
                                {amt >= 1000 ? `${Math.round(amt / 1000)}k` : Math.round(amt)}
                              </text>
                              <text x={x + 22} y={114} textAnchor="middle" fontSize="9" fill={dark ? '#9ca3af' : '#475569'}>{b.label}</text>
                            </g>
                          );
                        })}
                      </svg>
                      <div className="grid grid-cols-2 gap-2">
                        {ageing.map((b, i) => (
                          <div key={b.bucket} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-gray-50 dark:bg-white/[0.04] border border-line dark:border-white/10 text-[11px]">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colors[i] }} />
                            <span className="font-bold">{b.label}</span>
                            <span className="ms-auto font-mono">{fmtRs(b.amount)}</span>
                            <span className="text-muted">· {b.customers}</span>
                          </div>
                        ))}
                      </div>
                      <Link to="/customers" className="block text-center text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline">
                        {lang === 'ur-roman' ? 'Khata kholo aur wasooli karo ←' : 'Open khata and collect →'}
                      </Link>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Row 2: Top Selling Products Leaderboard & Low Stock Alert List */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Top Products Bar Chart */}
            <div className="card p-5 space-y-4">
              <div className="border-b border-line dark:border-white/10 pb-3">
                <h2 className={cx('text-base font-bold text-[#111418] dark:text-gray-100 flex items-center gap-2', fontCls)}>
                  <span className="p-1 rounded-lg bg-amber-500/15 text-amber-500 text-xs">⭐</span>
                  <span>{t('dash.top')}</span>
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {lang === 'ur' ? 'سب سے زیادہ فروخت ہونے والے آئٹمز اور مقدار' : lang === 'ur-roman' ? 'Sab se zyada bikne wale items aur miqdar' : 'Highest volume products and sold units'}
                </p>
              </div>
              {chartTopProducts.length === 0 ? (
                <div className="h-64 grid place-items-center text-center px-4">
                  <div>
                    <div className="text-3xl mb-2">⭐</div>
                    <p className="text-xs text-muted">
                      {lang === 'ur-roman' ? 'Abhi koi sale nahi — sab se zyada bikne wale items pehli sales ke baad yahan ayenge' : 'No sales yet — top sellers appear here after the first sales'}
                    </p>
                    <Link to="/pos" className="inline-flex items-center mt-3 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-500 transition">
                      {t('dash.makeFirstSale')}
                    </Link>
                  </div>
                </div>
              ) : (
              <div className="h-64">
                <Suspense fallback={<Skeleton className="h-full w-full" />}>
                  <TopProductsChart data={chartTopProducts} dark={dark} isNarrow={isNarrow} soldLabel={t('dash.sold')} />
                </Suspense>
              </div>
              )}
            </div>

            {/* Low Stock Alert Widget */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-line dark:border-white/10 pb-3">
                <div>
                  <h2 className={cx('text-base font-bold text-[#111418] dark:text-gray-100 flex items-center gap-2', fontCls)}>
                    <span className="p-1 rounded-lg bg-red-500/15 text-red-500 text-xs">⚠️</span>
                    <span>{t('dash.lowStockList')}</span>
                  </h2>
                  <p className="text-xs text-muted mt-0.5">
                    {lang === 'ur' ? 'وہ اشیاء جو کم از کم حد تک پہنچ چکی ہیں' : 'Items that need immediate reordering'}
                  </p>
                </div>
                <Link to="/products" className="text-xs font-bold text-accent-strong hover:underline">
                  {t('dash.viewProducts')} →
                </Link>
              </div>

              {lowStock.length === 0 ? (
                <div className="flex items-center gap-3 text-sm text-muted py-10 justify-center">
                  <IconBox className="w-6 h-6 text-success" />
                  <span>{t('dash.allGood')}</span>
                </div>
              ) : (
                <ul className="divide-y divide-line dark:divide-white/10">
                  {lowStock.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2.5">
                      <StockDot product={p} />
                      <span className="flex-1 text-sm font-semibold truncate">{p.name}</span>
                      <span className="text-sm font-mono font-bold text-gray-700 dark:text-gray-200">
                        {p.stock_qty} <span className="text-muted font-normal">/ {p.unit || 'pcs'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
    </div>
  );
}
