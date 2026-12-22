import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { prefetchProps } from '../utils/prefetch';
import { useAuth } from '../auth';
import { useLang, LANG_LABELS } from '../lang';
import { useTheme, THEMES } from '../theme';
import { liveSyncService } from '../services/liveSyncService';
import BarcodeScannerModal from './BarcodeScannerModal';
import AIAssistantWidget from './AIAssistantWidget';
import SyncBadge from './SyncBadge';
import NotificationBell from './NotificationBell';
import { cx } from './ui';
import { api, assetUrl } from '../api';
import { normalizeShopigoPack } from '../utils/packFilter';
import { PACK_REGISTRY } from '../utils/packs.js';
import { seedPackCategories } from '../offline/cloudFallback';
import { clampLogoScale, scaledLogoDims, LOGO_SCALE_STORAGE_KEY } from '../utils/logo.js';
import {
  resolveSidebarBg,
  sidebarBgStyleVars,
  SIDEBAR_BG_STORAGE_KEYS,
} from '../utils/sidebarBg.js';
import {
  IconDashboard, IconPOS, IconBox, IconReceipt, IconGear, IconSearch,
  IconGlobe, IconSun, IconMoon, IconLogout, IconUser,
  IconTruck, IconClipboard, IconUsers, IconCalendar, IconGrid,
  IconClock, IconTrend, IconCash, IconBell,
} from './icons';

export const SearchCtx = createContext({ q: '', setQ: () => {} });
export const useGlobalSearch = () => useContext(SearchCtx);

const ALL = ['admin', 'manager', 'cashier', 'chef', 'teacher', 'order_booker', 'distributor'];
const OPS = ['admin', 'manager', 'cashier'];
const MGT = ['admin', 'manager'];
const DIST = ['admin', 'manager', 'distributor'];

// Suites derive from the single pack registry (utils/packs.js) so the
// suite switcher, Settings and Onboarding can never disagree.
export const BUSINESS_SUITES = PACK_REGISTRY.map((p) => ({ ...p, pack: p.id }));

export const NAV_GROUPS = [
  {
    titleEn: 'Core Operations',
    titleUr: 'بنیادی آپریشنز',
    titleRoman: 'Roz Ka Kaam',
    items: [
      { to: '/', end: true, icon: IconDashboard, label: 'nav.dashboard', roles: ALL },
      { to: '/pos', icon: IconPOS, label: 'nav.pos', roles: OPS },
    ],
  },
  {
    titleEn: 'Industry Workflow',
    titleUr: 'کاروباری ماڈیولز',
    titleRoman: 'Karobari Modules',
    items: [
      // Multi-Industry Distribution & Order Booker
      { to: '/order-booker', icon: IconClipboard, label: 'nav.orderBooker', roles: ALL, packs: ['distribution', 'grocery', 'all'] },
      { to: '/distribution', icon: IconTruck, label: 'nav.distribution', roles: DIST, packs: ['distribution', 'grocery', 'all'] },
      // Grocery, Cosmetics & Distribution Expiry
      { to: '/expiry', icon: IconClock, label: 'nav.expiry', roles: MGT, packs: ['grocery', 'cosmetics', 'distribution', 'all'] },
      // Garments Size & Color Matrix
      { to: '/uniform-matrix', icon: IconGrid, label: 'nav.uniformMatrix', roles: ALL, packs: ['garments', 'all'] },
      // Hardware, Garments & Electronics: Quotations & Barcode Labels
      { to: '/pos?mode=quotation', icon: IconReceipt, label: 'nav.quotation', labelEn: 'Quotations', labelUr: 'مٹیریل کوٹیشن', labelRoman: 'Quotation (Rate)', roles: OPS, packs: ['hardware', 'garments', 'electronics', 'all'] },
      { to: '/products?action=barcodes', icon: IconClipboard, label: 'nav.barcodes', labelEn: 'Barcode Labels', labelUr: 'بارکوڈ لیبلز', labelRoman: 'Barcode Labels (Sticker)', roles: MGT, packs: ['hardware', 'garments', 'grocery', 'cosmetics', 'distribution', 'chakki', 'electronics', 'services', 'all'] },
      // Atta Chakki & Flour Mill
      { to: '/chakki', icon: IconBox, label: 'nav.chakki', roles: ALL, packs: ['chakki', 'all'] },
      // Services & Salon: Appointments
      { to: '/appointments', icon: IconCalendar, label: 'nav.appt', labelEn: 'Appointments', labelUr: 'اپائنٹمنٹس', labelRoman: 'Appointments (Booking)', roles: OPS, packs: ['services', 'all'] },
    ],
  },
  {
    titleEn: 'Catalog & Inventory',
    titleUr: 'اسٹاک و انوینٹری',
    titleRoman: 'Samaan aur Stock',
    items: [
      { to: '/products', icon: IconBox, label: 'nav.products', roles: MGT, packs: ['hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'electronics', 'services', 'all'] },
      { to: '/purchase-orders', icon: IconReceipt, label: 'nav.purchaseOrders', roles: MGT, packs: ['hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'electronics', 'services', 'all'] },
      { to: '/suppliers', icon: IconTruck, label: 'nav.suppliers', roles: MGT, packs: ['hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'electronics', 'services', 'all'] },
    ],
  },
  {
    titleEn: 'Ledgers & Accounts',
    titleUr: 'کھاتہ و رپورٹنگ',
    titleRoman: 'Khata aur Reports',
    items: [
      { to: '/sales', icon: IconReceipt, label: 'nav.sales', roles: MGT },
      { to: '/customers', icon: IconUsers, label: 'nav.customers', roles: ALL },
      { to: '/expenses', icon: IconCash, label: 'nav.expenses', roles: ALL },
      { to: '/reports', icon: IconTrend, label: 'rep.nav', roles: MGT },
      { to: '/day-close', icon: IconClock, label: 'dc.nav', roles: MGT },
    ],
  },
  {
    titleEn: 'System & Configuration',
    titleUr: 'سسٹم ترتیبات',
    titleRoman: 'Intizamia (System)',
    items: [
      { to: '/staff', icon: IconUsers, label: 'nav.staff', roles: MGT },
      { to: '/alerts', icon: IconBell, label: 'nav.alerts', roles: MGT },
      { to: '/settings', icon: IconGear, label: 'nav.settings', roles: MGT },
    ],
  },
];

function Logo({ storeName, storeLogo, logoScale = 100, currentSuite, lang }) {
  const dims = scaledLogoDims(40, 40, logoScale);
  return (
    <div className="sidebar-glass-strip flex items-center gap-3 px-4 h-16 border-b border-line dark:border-slate-800/80 bg-white/50 dark:bg-slate-900/40">
      {storeLogo ? (
        <img
          src={assetUrl(storeLogo)}
          alt="Logo"
          className="rounded-2xl object-contain shadow-md shadow-emerald-500/20 shrink-0 ring-1 ring-emerald-500/30 bg-white"
          style={{ height: Math.min(56, dims.height), width: Math.min(140, scaledLogoDims(120, 40, logoScale).width) }}
        />
      ) : (
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-slate-950 font-black text-lg flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
          {currentSuite?.icon || '⚡'}
        </div>
      )}
      <div className="min-w-0">
        <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white block truncate leading-tight">
          {storeName || 'Shopigo Enterprise'}
        </span>
        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider block font-mono truncate">
          {currentSuite ? (lang === 'ur' ? currentSuite.titleUr : lang === 'ur-roman' ? (currentSuite.titleRoman || currentSuite.titleEn) : currentSuite.titleEn) : 'Cloud & Local POS'}
        </span>
      </div>
    </div>
  );
}

export default function Shell() {
  const { user, logout } = useAuth();
  const { t, lang, cycleLang } = useLang();
  const { theme, setTheme, dark, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  // Single source of truth for nav active state: the router location only.
  // Items with a query string (e.g. /pos?mode=quotation) match exactly;
  // plain items match their path (prefix for nested routes) with no query,
  // so /pos and Quotations can never highlight at the same time.
  const isNavActive = (item) => {
    const [targetPath, targetSearch = ''] = item.to.split('?');
    const curSearch = (search || '').replace(/^\?/, '');
    if (targetSearch) return pathname === targetPath && curSearch === targetSearch;
    if (curSearch !== '') return false;
    return item.end ? pathname === targetPath : pathname === targetPath || pathname.startsWith(targetPath + '/');
  };
  const [q, setQ] = useState('');
  const [pack, setPack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [storeName, setStoreName] = useState(() => localStorage.getItem('shopigo_store_name') || '');
  const [storeLogo, setStoreLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');
  const [logoScale, setLogoScale] = useState(() => clampLogoScale(localStorage.getItem(LOGO_SCALE_STORAGE_KEY)));
  const [sidebarBg, setSidebarBg] = useState(() => resolveSidebarBg(null, {
    storeLogo: localStorage.getItem('shopigo_store_logo') || '',
    storeName: localStorage.getItem('shopigo_store_name') || '',
  }));
  const [showScanner, setShowScanner] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showSuiteMenu, setShowSuiteMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState('connected');

  useEffect(() => {
    setMobileMenuOpen(false);
    setShowSuiteMenu(false);
    setShowThemeMenu(false);
  }, [pathname]);

  // Esc closes the mobile drawer and topbar menus.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setMobileMenuOpen(false);
      setShowSuiteMenu(false);
      setShowThemeMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Initialize live sync
  useEffect(() => {
    liveSyncService.init();
    const handleStatus = (e) => {
      if (e.detail?.status) setSyncStatus(e.detail.status);
    };
    window.addEventListener('academic:live_sync_status', handleStatus);
    return () => {
      window.removeEventListener('academic:live_sync_status', handleStatus);
    };
  }, []);

  // Fetch initial settings from API and keep localStorage synchronized
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams(window.location.search);
    const qPack = params.get('pack') || localStorage.getItem('shopigo_active_pack');
    if (qPack) {
      const np = normalizeShopigoPack(qPack);
      setPack(np);
      localStorage.setItem('shopigo_active_pack', np);
    }
    api('/api/settings')
      .then((s) => {
        if (!alive) return;
        const finalPack = normalizeShopigoPack(qPack || s.business_pack || 'grocery');
        setPack(finalPack);
        localStorage.setItem('shopigo_active_pack', finalPack);
        if (s.store_name) {
          setStoreName(s.store_name);
          localStorage.setItem('shopigo_store_name', s.store_name);
        }
        if (s.logo_url) {
          setStoreLogo(s.logo_url);
          localStorage.setItem('shopigo_store_logo', s.logo_url);
        }
        if (s.logo_scale !== undefined && s.logo_scale !== null && s.logo_scale !== '') {
          const scale = clampLogoScale(s.logo_scale);
          setLogoScale(scale);
          localStorage.setItem(LOGO_SCALE_STORAGE_KEY, String(scale));
        }
        // Sidebar background (Settings -> Appearance): resolve from the
        // server settings and mirror to localStorage for instant paint.
        const bg = resolveSidebarBg(s, {
          storeLogo: s.logo_url || localStorage.getItem('shopigo_store_logo') || '',
          storeName: s.store_name || localStorage.getItem('shopigo_store_name') || '',
        });
        setSidebarBg(bg);
        localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.mode, bg.requestedMode);
        localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.visibility, String(bg.visibility));
        if (bg.customImage) localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.image, bg.customImage);
        else if (Object.prototype.hasOwnProperty.call(s, 'sidebar_bg_image')) localStorage.removeItem(SIDEBAR_BG_STORAGE_KEYS.image);
        if (s.currency) {
          localStorage.setItem('shopigo_currency', s.currency);
        }
      })
      .catch(() => {});

    const handleSettingsUpdate = () => {
      setStoreName(localStorage.getItem('shopigo_store_name') || '');
      setStoreLogo(localStorage.getItem('shopigo_store_logo') || '');
      setLogoScale(clampLogoScale(localStorage.getItem(LOGO_SCALE_STORAGE_KEY)));
      setSidebarBg(resolveSidebarBg(null, {
        storeLogo: localStorage.getItem('shopigo_store_logo') || '',
        storeName: localStorage.getItem('shopigo_store_name') || '',
      }));
    };
    const handlePackChange = (e) => {
      const raw = e.detail?.pack || localStorage.getItem('shopigo_active_pack');
      if (raw) setPack(normalizeShopigoPack(raw));
    };

    window.addEventListener('shopigo_settings_updated', handleSettingsUpdate);
    window.addEventListener('shopigo_pack_changed', handlePackChange);
    return () => {
      alive = false;
      window.removeEventListener('shopigo_settings_updated', handleSettingsUpdate);
      window.removeEventListener('shopigo_pack_changed', handlePackChange);
    };
  }, []);

  // ⌘K / Ctrl+K focuses global search
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('global-search')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const raw = localStorage.getItem('shopigo_active_pack');
    if (['pharmacy', 'restaurant', 'hotel', 'campus', 'academic', 'school', 'madrasa'].includes(raw)) {
      localStorage.setItem('shopigo_active_pack', 'grocery');
      localStorage.setItem('shopigo_business_model', 'grocery');
      setPack('grocery');
    }
  }, []);

  const today = new Date().toLocaleDateString('en-PK', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  });

  const doLogout = () => {
    logout();
    navigate('/login');
  };

  const normalizedPack = normalizeShopigoPack(pack);
  const currentSuite = BUSINESS_SUITES.find((s) => s.pack === normalizedPack) || BUSINESS_SUITES[0];
  const sidebarBgStyle = sidebarBgStyleVars(sidebarBg, assetUrl(sidebarBg.imageUrl));
  const sidebarBrandWatermark = sidebarBg.showBrand ? (
    <div className="sidebar-brand-watermark" style={{ opacity: sidebarBg.brandOpacity }} aria-hidden="true">
      {sidebarBg.brandName}
    </div>
  ) : null;

  const handleSuiteSelect = async (suite) => {
    const np = normalizeShopigoPack(suite.pack);
    setQ('');
    setPack(np);
    localStorage.setItem('shopigo_active_pack', np);
    localStorage.setItem('shopigo_business_model', suite.id);
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: { business_pack: np, business_model: suite.id },
      });
    } catch {}
    // Switching suites seeds the new pack's default categories
    // (idempotent upsert — existing data is never removed).
    seedPackCategories(np).catch(() => {});
    window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: np, suiteId: suite.id } }));
    setShowSuiteMenu(false);

    // Redirect away if current page belongs exclusively to a different business model
    const routePackRules = {
      '/chakki': ['chakki', 'all'],
      '/uniform-matrix': ['garments', 'all'],
      '/expiry': ['grocery', 'cosmetics', 'distribution', 'all'],
      '/order-booker': ['distribution', 'grocery', 'all'],
      '/distribution': ['distribution', 'grocery', 'all'],
      '/appointments': ['services', 'all'],
    };
    const allowed = routePackRules[pathname];
    if (allowed && !allowed.includes(np)) {
      navigate('/');
    }
  };

  return (
    <SearchCtx.Provider value={{ q, setQ }}>
      <div className="flex h-dvh overflow-hidden bg-bg dark:bg-[#0c1116] text-[#111418] dark:text-gray-100">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex w-56 lg:w-64 shrink-0 sidebar-art preserve-dark dark flex-col select-none shadow-sm" data-sidebar-bg-mode={sidebarBg.effectiveMode} style={sidebarBgStyle}>
          {sidebarBrandWatermark}
          <Logo storeName={storeName} storeLogo={storeLogo} logoScale={logoScale} currentSuite={currentSuite} lang={lang} />
          <nav className="flex-1 min-h-0 px-3 py-2.5 space-y-3 overflow-y-auto overscroll-contain custom-scrollbar">
            {NAV_GROUPS.map((group, gi) => {
              const visible = group.items.filter(
                (item) =>
                  item.roles.includes(user?.role) &&
                  (!item.packs || pack === 'all' || item.packs.includes(pack))
              );
              if (!visible.length) return null;
              return (
                <div key={gi} className="space-y-1">
                  <div className="px-3 text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 font-mono mb-1.5 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                    <span>{lang === 'ur' ? group.titleUr : lang === 'ur-roman' ? (group.titleRoman || group.titleEn) : group.titleEn}</span>
                  </div>
                  <div className="space-y-1">
                    {visible.map((item) => {
                      const isExactActive = isNavActive(item);
                      return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        {...prefetchProps(item.to)}
                        className={() =>
                          cx(
                            'sidebar-tab-item group relative flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-bold cursor-pointer border',
                            isExactActive
                              ? 'sidebar-tab-active font-black border-emerald-500 shadow-md shadow-emerald-600/30'
                              : 'nav-item-inactive border-transparent'
                          )
                        }
                      >
                        {() => (
                          <>
                            {isExactActive && <div className="sidebar-indicator-bar" />}
                            <div className="flex items-center gap-3 min-w-0 ps-1.5">
                              <item.icon className={cx(
                                'w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110',
                                isExactActive ? 'text-white' : 'text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                              )} />
                              <span className={cx(
                                'truncate font-bold',
                                isExactActive ? 'text-white' : 'text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white',
                                lang === 'ur' ? 'font-urdu text-sm' : ''
                              )}>
                                {lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))}
                              </span>
                            </div>
                            {isExactActive && (
                              <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0 ms-2" />
                            )}
                          </>
                        )}
                      </NavLink>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          {/* Footer Profile & MBA Software Hub Watermark */}
          <div className="sidebar-glass-strip shrink-0 border-t border-slate-200 dark:border-slate-800/80 p-3 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5">
            <NavLink
              to="/reports"
              className="preserve-dark block p-3 rounded-2xl bg-gradient-to-br from-[#0e1b16] to-[#08100d] border border-lime-400/25 text-white hover:border-lime-400/55 transition-all shadow-lg"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>Cloud POS Vault</span>
                <span className="text-lime-400 font-bold">● Sync Active</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-sm font-black tracking-tight truncate">
                  {lang === 'ur' ? (currentSuite?.titleUr || 'Shopigo') : lang === 'ur-roman' ? (currentSuite?.titleRoman || 'Shopigo Suite') : (currentSuite?.titleEn || 'Shopigo Suite')}
                </span>
                <span className="text-[10px] font-mono text-emerald-300">↗ Reports</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 w-5/6" />
              </div>
            </NavLink>

            <NavLink
              to="/editions"
              className="flex items-center justify-between px-3 py-2 rounded-2xl text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition shadow-xs"
            >
              <span className="flex items-center gap-2">
                <span>🛒</span>
                <span className={lang === 'ur' ? 'font-urdu' : ''}>{lang === 'ur' ? 'ایڈیشنز و پرائسنگ کیٹلاگ' : lang === 'ur-roman' ? 'Editions aur Pricing' : 'Editions & Pricing'}</span>
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-300">4 Editions</span>
            </NavLink>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-xs font-black text-slate-950 shadow shrink-0">
                  {(user?.username || 'SH').substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.username || '—'}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-mono">{user?.role || ''}</div>
                </div>
              </div>
              <button
                onClick={doLogout}
                title={t('common.logout')}
                aria-label={t('common.logout')}
                className="w-11 h-11 grid place-items-center rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <IconLogout className="w-4 h-4" />
              </button>
            </div>

            {/* MBA Software Hub Branding Watermark */}
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[9.5px] text-slate-400 dark:text-slate-500 font-mono">
              <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
                <span className="text-emerald-500">⚡</span>
                <span>MBA Software Hub</span>
              </span>
              <a
                href="https://mbasofthub.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold transition-colors cursor-pointer"
              >
                mbasofthub.com
              </a>
            </div>
          </div>
        </aside>

        {/* Mobile Slide-Out Sidebar Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[100] md:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full sidebar-art preserve-dark dark flex flex-col shadow-2xl select-none" data-sidebar-bg-mode={sidebarBg.effectiveMode} style={sidebarBgStyle}>
              {sidebarBrandWatermark}
              <div className="sidebar-glass-strip flex items-center justify-between pe-2 border-b border-line dark:border-slate-800/80">
                <div className="flex-1 min-w-0">
                  <Logo storeName={storeName} storeLogo={storeLogo} logoScale={logoScale} currentSuite={currentSuite} lang={lang} />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close Menu"
                  className="w-11 h-11 grid place-items-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>
              <nav className="flex-1 min-h-0 px-3 py-3 space-y-4 overflow-y-auto overscroll-contain custom-scrollbar">
                {NAV_GROUPS.map((group, gi) => {
                  const visible = group.items.filter(
                    (item) =>
                      item.roles.includes(user?.role) &&
                      (!item.packs || pack === 'all' || item.packs.includes(pack))
                  );
                  if (!visible.length) return null;
                  return (
                    <div key={gi} className="space-y-1">
                      <div className="px-3 text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 font-mono mb-1 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        <span>{lang === 'ur' ? group.titleUr : lang === 'ur-roman' ? (group.titleRoman || group.titleEn) : group.titleEn}</span>
                      </div>
                      <div className="space-y-1">
                        {visible.map((item) => {
                          const isExactActive = isNavActive(item);
                          return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            {...prefetchProps(item.to)}
                            onClick={() => setMobileMenuOpen(false)}
                            className={() =>
                              cx(
                                'sidebar-tab-item flex items-center justify-between px-3 py-2.5 rounded-2xl text-[13px] font-bold border',
                                isExactActive
                                  ? 'sidebar-tab-active font-black border-emerald-500'
                                  : 'nav-item-inactive border-transparent'
                              )
                            }
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <item.icon className={cx('w-5 h-5 shrink-0', isExactActive ? 'text-white' : 'text-slate-500 dark:text-slate-400')} />
                              <span className={cx(
                                'truncate',
                                isExactActive ? 'text-white' : 'text-slate-700 dark:text-slate-300',
                                lang === 'ur' ? 'font-urdu text-sm' : ''
                              )}>
                                {lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))}
                              </span>
                            </div>
                          </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </nav>
              <div className="sidebar-glass-strip shrink-0 border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-2 bg-slate-50/70 dark:bg-slate-900/40">
                <NavLink
                  to="/editions"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2 min-h-[44px] rounded-2xl text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30"
                >
                  <span>🛒 {lang === 'ur' ? 'ایڈیشنز و پرائسنگ' : lang === 'ur-roman' ? 'Editions aur Pricing' : 'Editions & Pricing'}</span>
                  <span className="text-[10px] font-mono">4 Editions</span>
                </NavLink>
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.username || '—'}</div>
                  <button
                    onClick={doLogout}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
                  >
                    {t('common.logout')}
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Main column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Topbar */}
          <header className="h-16 shrink-0 bg-surface dark:bg-[#12181f] border-b border-line dark:border-white/10 flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-4">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open Navigation Menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-11 h-11 grid place-items-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <div className="relative flex-1 min-w-0 sm:min-w-[180px] max-w-sm">
              <IconSearch className="w-4 h-4 sm:w-5 sm:h-5 absolute start-2.5 sm:start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <input
                id="global-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`${t('common.search')} (⌘K)`}
                className="input !min-h-[40px] sm:!min-h-[42px] ps-8 sm:ps-10 pe-2.5 text-xs sm:text-sm"
              />
            </div>

            <div className="ms-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
              {/* Prominent Business Suite Switcher Dropdown */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSuiteMenu((m) => !m)}
                  aria-expanded={showSuiteMenu}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-slate-700 text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap"
                  title={lang === 'ur' ? 'کاروباری ماڈل تبدیل کریں' : lang === 'ur-roman' ? 'Karobar ka Model Badlein' : 'Switch Business Suite'}
                >
                  <span className="text-base">{currentSuite.icon}</span>
                  <span className="hidden lg:inline font-bold text-slate-800 dark:text-slate-100 max-w-[140px] truncate">
                    {lang === 'ur' ? currentSuite.titleUr : lang === 'ur-roman' ? (currentSuite.titleRoman || currentSuite.titleEn) : currentSuite.titleEn}
                  </span>
                  <span className="text-[10px] text-slate-400">▾</span>
                </button>

                {showSuiteMenu && (
                  <div
                    className="absolute end-0 mt-2 w-[calc(100vw-2rem)] max-w-80 sm:w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-2 z-50 space-y-1.5 animate-modal-pop"
                    onMouseLeave={() => setShowSuiteMenu(false)}
                  >
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 font-mono block">
                          {lang === 'ur' ? 'کاروبار کا انتخاب' : lang === 'ur-roman' ? 'Karobar Chunein' : 'Select Business Mode'}
                        </span>
                        <p className="text-[10px] text-slate-500">
                          {lang === 'ur' ? 'سسٹم کے تمام ماڈیولز اور پی او ایس تبدیل کریں' : lang === 'ur-roman' ? '1-Click me poora system badlein' : 'Instant 1-Click System Reconfiguration'}
                        </p>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-mono font-bold">
                        {BUSINESS_SUITES.length} Suites
                      </span>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-1 custom-scrollbar p-1">
                      {BUSINESS_SUITES.map((suite) => {
                        const isAct = suite.pack === normalizedPack;
                        return (
                          <button
                            key={suite.id}
                            type="button"
                            onClick={() => handleSuiteSelect(suite)}
                            className={cx(
                              'w-full flex items-center gap-3 p-2 rounded-xl text-xs font-bold transition text-start cursor-pointer border',
                              isAct
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 shadow-xs'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 border-transparent'
                            )}
                          >
                            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg shrink-0">
                              {suite.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="font-extrabold truncate">
                                  {lang === 'ur' ? suite.titleUr : lang === 'ur-roman' ? (suite.titleRoman || suite.titleEn) : suite.titleEn}
                                </span>
                                {isAct && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500 text-white font-black">
                                    Active
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-normal">
                                {lang === 'ur' ? suite.descUr : lang === 'ur-roman' ? (suite.descRoman || suite.descEn) : suite.descEn}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Barcode / QR Scanner Button */}
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold transition shadow-sm cursor-pointer whitespace-nowrap"
                title={lang === 'ur' ? 'بارکوڈ و کیو آر اسکین کریں' : lang === 'ur-roman' ? 'Barcode / QR Scan Karein' : 'Scan Barcode / QR Code'}
              >
                <span>📷</span>
                <span className="hidden 2xl:inline">{lang === 'ur' ? 'بارکوڈ اسکینر' : lang === 'ur-roman' ? 'Scan Karo' : 'Scan'}</span>
              </button>

              {/* Live Sync Status Indicator */}
              <div
                className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-bold whitespace-nowrap"
                title={`Live Sync: ${syncStatus}`}
              >
                <span className="live-dot" />
                <span className="text-[11px]">Live Sync</span>
              </div>

              {/* Connectivity + offline sync status */}
              <div className="hidden xl:block">
                <SyncBadge />
              </div>
              <span className="hidden 2xl:block text-xs text-muted whitespace-nowrap">{today}</span>
              <NotificationBell />

              {/* Language switcher: English -> Roman Urdu -> Urdu script */}
              <button
                onClick={cycleLang}
                className="min-h-[40px] px-2 rounded-[8px] text-xs font-bold text-muted hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-1 border border-transparent hover:border-line dark:hover:border-white/10 cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Language"
                title={`Language: ${LANG_LABELS[lang]} — tap to change`}
              >
                <IconGlobe className="w-4 h-4 shrink-0" />
                <span>{lang === 'en' ? 'EN' : lang === 'ur-roman' ? 'Roman Urdu' : 'اردو'}</span>
              </button>

              {/* 5-Theme Selector Menu (secondary: hidden on phones, theme stays in Settings) */}
              <div className="relative shrink-0 hidden sm:block">
                <button
                  onClick={() => setShowThemeMenu((m) => !m)}
                  aria-expanded={showThemeMenu}
                  className="min-h-[40px] px-2 sm:px-2.5 rounded-[8px] text-xs font-bold text-muted hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-1.5 border border-line dark:border-white/10 cursor-pointer whitespace-nowrap"
                  aria-label="Select theme"
                  title="Change Theme (5 Themes)"
                >
                  <span>{THEMES.find((x) => x.id === theme)?.icon || '🎨'}</span>
                  <span className="hidden lg:inline capitalize">{theme}</span>
                </button>

                {showThemeMenu && (
                  <div
                    className="absolute right-0 mt-2 w-48 rounded-xl bg-surface dark:bg-[#151b22] border border-line dark:border-white/15 shadow-2xl p-2 z-50 space-y-1 animate-modal-pop"
                    onMouseLeave={() => setShowThemeMenu(false)}
                  >
                    <div className="px-2 py-1 text-[11px] font-bold text-muted uppercase tracking-wider">
                      {lang === 'ur' ? 'تھیم پیلیٹ' : lang === 'ur-roman' ? 'Theme Palette (Rang)' : 'Theme Palette'}
                    </div>
                    {THEMES.map((th) => (
                      <button
                        key={th.id}
                        onClick={() => {
                          setTheme(th.id);
                          setShowThemeMenu(false);
                        }}
                        className={cx(
                          'w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition text-start cursor-pointer',
                          theme === th.id
                            ? 'bg-accent/15 text-accent-dark dark:text-accent'
                            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span>{th.icon}</span>
                          <span>{th.label}</span>
                        </span>
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/20"
                          style={{ backgroundColor: th.color }}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Barcode Scanner Modal */}
          <BarcodeScannerModal isOpen={showScanner} onClose={() => setShowScanner(false)} />

          {/* Page — keyed so the enter animation replays on every navigation */}
          <main className={cx(
            "flex-1 min-h-0 overflow-x-hidden",
            pathname === '/pos'
              ? "p-2 sm:p-3 pb-16 md:pb-3 overflow-y-auto md:overflow-hidden flex flex-col"
              : "overflow-y-auto p-3.5 sm:p-6 lg:p-7 pb-24 md:pb-12"
          )}>
            <div key={pathname} className={cx("page-enter", pathname === '/pos' && "flex-1 flex flex-col min-h-0 md:h-full")}>
              <Outlet />
            </div>
          </main>

          {/* Mobile Bottom Navigation Bar */}
          <nav className="md:hidden min-h-14 pb-[env(safe-area-inset-bottom)] w-full bg-surface dark:bg-[#12181f] border-t border-line dark:border-white/10 grid grid-cols-5 items-center px-1 z-40 shrink-0" aria-label="Mobile">
            <NavLink to="/" className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0 min-h-[44px]", isActive ? "text-accent-dark dark:text-accent-strong" : "text-muted")}>
              <IconDashboard className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.dashboard')}</span>
            </NavLink>
            <NavLink to="/pos" {...prefetchProps("/pos")} className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0 min-h-[44px]", isActive ? "text-accent-dark dark:text-accent-strong" : "text-muted")}>
              <IconPOS className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.pos')}</span>
            </NavLink>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 mx-auto px-2.5 rounded-xl min-h-[44px] min-w-[52px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 -mt-2 shadow-md cursor-pointer"
            >
              <span className="text-sm leading-none">📷</span>
              <span>{lang === 'ur' ? 'اسکین' : lang === 'ur-roman' ? 'Scan Karo' : 'Scan'}</span>
            </button>
            <NavLink to="/sales" {...prefetchProps("/sales")} className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0 min-h-[44px]", isActive ? "text-accent-dark dark:text-accent-strong" : "text-muted")}>
              <IconReceipt className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.sales')}</span>
            </NavLink>
            <NavLink to="/settings" {...prefetchProps("/settings")} className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0 min-h-[44px]", isActive ? "text-accent-dark dark:text-accent-strong" : "text-muted")}>
              <IconGear className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.settings')}</span>
            </NavLink>
          </nav>

          {/* Global AI Assistant & Copilot Widget */}
          <AIAssistantWidget />
        </div>
      </div>
    </SearchCtx.Provider>
  );
}
