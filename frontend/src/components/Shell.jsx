import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useTheme, THEMES } from '../theme';
import { liveSyncService } from '../services/liveSyncService';
import BarcodeScannerModal from './BarcodeScannerModal';
import AIAssistantWidget from './AIAssistantWidget';
import SyncBadge from './SyncBadge';
import NotificationBell from './NotificationBell';
import { cx } from './ui';
import { api, assetUrl, productsApi, salesApi, fmtRs } from '../api';
import { normalizeShopigoPack } from '../utils/packFilter';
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

export const BUSINESS_SUITES = [
  { id: 'grocery', pack: 'grocery', icon: '🛒', titleEn: 'Supermarket & Grocery', titleUr: 'سپر مارکیٹ و گروسری اسٹور', descEn: 'Fast Barcode POS, Digital Scales, Expiry Dates', descUr: 'بارکوڈ، وزنی کانٹا، بلک ریٹ' },
  { id: 'distribution', pack: 'distribution', icon: '🚚', titleEn: 'FMCG Distribution & Agency', titleUr: 'ایف ایم سی جی ڈسٹری بیوشن و ایجنسی', descEn: 'Order Booker App, Route Delivery, Brand Packs', descUr: 'آرڈر برکر ایپ، روٹ ڈلیوری چالان، کمپنی برانڈز' },
  { id: 'garments', pack: 'garments', icon: '👗', titleEn: 'Garments & Footwear', titleUr: 'گارمنٹس، کپڑا و جوتے', descEn: 'Size/Color Matrix, Barcode Printing', descUr: 'سائز و کلر میٹرکس، بارکوڈ' },
  { id: 'hardware', pack: 'hardware', icon: '🔧', titleEn: 'Hardware & Sanitary', titleUr: 'ہارڈویئر و سینیٹری', descEn: 'Multi-Unit Sales, Quotations, Barcode Labels, Contractor Khata', descUr: 'ملٹی یونٹ، کوٹیشن، بارکوڈ و کھاتہ' },
  { id: 'chakki', pack: 'chakki', icon: '🌾', titleEn: 'Atta Chakki & Flour Mill', titleUr: 'آٹا چکی و غلہ منڈی', descEn: 'Wheat Grinding, Peesai Ledger, 5-50kg Bags', descUr: 'گندم اسٹاک، پسائی کٹوتی' },
  { id: 'cosmetics', pack: 'cosmetics', icon: '💄', titleEn: 'Cosmetics & Beauty Store', titleUr: 'کاسمیٹکس، بیوٹی و میک اپ اسٹور', descEn: 'Skincare, Makeup Shades, Perfumes, Haircare', descUr: 'میک اپ، سکن کیئر، پرفیومز و کاسمیٹکس' },
  { id: 'all', pack: 'all', icon: '⚡', titleEn: 'General Retail & Superstore', titleUr: 'جنرل ریٹیل و سپر اسٹور', descEn: 'Grocery, Garments, Hardware, Chakki & Cosmetics', descUr: 'گروسری، گارمنٹس، ہارڈویئر، چکی اور کاسمیٹکس' },
];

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
      { to: '/expiry', icon: IconClock, label: 'nav.expiry', roles: MGT, packs: ['grocery', 'cosmetics', 'distribution'] },
      // Garments Size & Color Matrix
      { to: '/uniform-matrix', icon: IconGrid, label: 'nav.uniformMatrix', roles: ALL, packs: ['garments'] },
      // Hardware & Garments: Quotations & Barcode Labels
      { to: '/pos?mode=quotation', icon: IconReceipt, label: 'nav.quotation', labelEn: 'Quotations', labelUr: 'مٹیریل کوٹیشن', labelRoman: 'Quotation', roles: OPS, packs: ['hardware', 'all'] },
      { to: '/products?action=barcodes', icon: IconClipboard, label: 'nav.barcodes', labelEn: 'Barcode Labels', labelUr: 'بارکوڈ لیبلز', labelRoman: 'Barcode Labels', roles: MGT, packs: ['hardware', 'garments', 'grocery', 'cosmetics', 'all'] },
      // Atta Chakki & Flour Mill
      { to: '/chakki', icon: IconBox, label: 'nav.chakki', roles: ALL, packs: ['chakki'] },
    ],
  },
  {
    titleEn: 'Catalog & Inventory',
    titleUr: 'اسٹاک و انوینٹری',
    titleRoman: 'Stock aur Inventory',
    items: [
      { to: '/products', icon: IconBox, label: 'nav.products', roles: MGT, packs: ['retail', 'hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'all'] },
      { to: '/purchase-orders', icon: IconReceipt, label: 'nav.purchaseOrders', roles: MGT, packs: ['retail', 'hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'all'] },
      { to: '/suppliers', icon: IconTruck, label: 'nav.suppliers', roles: MGT, packs: ['retail', 'hardware', 'grocery', 'distribution', 'garments', 'chakki', 'cosmetics', 'all'] },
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
    titleRoman: 'System Settings',
    items: [
      { to: '/staff', icon: IconUsers, label: 'nav.staff', roles: MGT },
      { to: '/alerts', icon: IconBell, label: 'nav.alerts', roles: MGT },
      { to: '/settings', icon: IconGear, label: 'nav.settings', roles: MGT },
    ],
  },
];

function Logo({ storeName, storeLogo, currentSuite, lang, collapsed = false }) {
  return (
    <div className={cx('flex items-center gap-3 min-h-16 py-2 border-b border-line dark:border-slate-800/80 bg-white/50 dark:bg-slate-900/40', collapsed ? 'justify-center px-1' : 'px-4')}>
      {storeLogo ? (
        <img
          src={assetUrl(storeLogo)}
          alt="Logo"
          className="w-10 h-10 rounded-2xl object-cover shadow-md shadow-emerald-500/20 shrink-0 ring-1 ring-emerald-500/30"
        />
      ) : (
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-slate-950 font-black text-lg flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
          {currentSuite?.icon || '⚡'}
        </div>
      )}
      {!collapsed && (
      <div className="min-w-0 flex-1">
        <span
          title={storeName || 'Shopigo Enterprise'}
          className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white block leading-snug line-clamp-2 break-words"
        >
          {storeName || 'Shopigo Enterprise'}
        </span>
        <span
          title={currentSuite ? (lang === 'ur' ? currentSuite.titleUr : currentSuite.titleEn) : 'Cloud & Local POS'}
          className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider block font-mono leading-snug line-clamp-2 break-words"
        >
          {currentSuite ? (lang === 'ur' ? currentSuite.titleUr : currentSuite.titleEn) : 'Cloud & Local POS'}
        </span>
      </div>
      )}
    </div>
  );
}

export default function Shell() {
  const { user, logout } = useAuth();
  const { t, lang, setLang, cycleLang } = useLang();
  const { theme, setTheme, dark, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [q, setQ] = useState('');
  const [pack, setPack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [storeName, setStoreName] = useState(() => localStorage.getItem('shopigo_store_name') || '');
  const [storeLogo, setStoreLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');
  const [showScanner, setShowScanner] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const themeMenuRef = useRef(null);
  // Theme palette menu closes on navigation, Escape, and outside click —
  // never lingers over the next screen.
  useEffect(() => { setShowThemeMenu(false); setShowSuiteMenu(false); }, [pathname]);
  useEffect(() => {
    if (!showThemeMenu) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setShowThemeMenu(false); };
    const onDown = (e) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target)) setShowThemeMenu(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [showThemeMenu]);
  const [showSuiteMenu, setShowSuiteMenu] = useState(false);
  const suiteMenuRef = useRef(null);
  useEffect(() => {
    if (!showSuiteMenu) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setShowSuiteMenu(false); };
    const onDown = (e) => {
      if (suiteMenuRef.current && !suiteMenuRef.current.contains(e.target)) setShowSuiteMenu(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [showSuiteMenu]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('shopigo_sidebar_collapsed') === '1');
  const toggleCollapsed = () => setCollapsed((c) => {
    localStorage.setItem('shopigo_sidebar_collapsed', c ? '0' : '1');
    return !c;
  });
  // Global search dropdown (products / customers / invoices)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState({ products: [], customers: [], invoices: [] });
  const [searchIdx, setSearchIdx] = useState(0);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchTimer = useRef(null);
  useEffect(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) { setSearchOpen(false); return; }
    setSearchOpen(true);
    setSearchBusy(true);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      try {
        const [prods, custs, sales] = await Promise.all([
          productsApi.list({ q: needle }).catch(() => []),
          api('/api/customers').catch(() => []),
          salesApi.list({ page: 1, limit: 50 }).catch(() => []),
        ]);
        const pList = (Array.isArray(prods) ? prods : prods?.data || []).slice(0, 5);
        const cList = (Array.isArray(custs) ? custs : custs?.data || [])
          .filter((c) => String(c.name || '').toLowerCase().includes(needle) || String(c.phone || '').includes(needle)).slice(0, 4);
        const sRows = Array.isArray(sales) ? sales : sales?.data || sales?.rows || [];
        const sList = sRows.filter((x) => String(x.invoice_no || x.id || '').toLowerCase().includes(needle)
          || String(x.customer_name || '').toLowerCase().includes(needle)).slice(0, 4);
        setSearchResults({ products: pList, customers: cList, invoices: sList });
        setSearchIdx(0);
      } finally { setSearchBusy(false); }
    }, 250);
    return () => clearTimeout(searchTimer.current);
  }, [q]);
  const flatResults = [
    ...searchResults.products.map((p) => ({ kind: 'product', label: p.name, sub: p.barcode || p.category || '', to: '/products' })),
    ...searchResults.customers.map((c) => ({ kind: 'customer', label: c.name, sub: c.phone || '', to: '/customers' })),
    ...searchResults.invoices.map((x) => ({ kind: 'invoice', label: `Invoice ${x.invoice_no || x.id}`, sub: fmtRs(x.total || 0), to: '/sales' })),
  ];
  const goSearch = (item) => {
    if (!item) return;
    setSearchOpen(false);
    setQ('');
    navigate(item.to);
  };

  // Search state is scoped to the screen it was typed on: leaving the
  // screen closes the dropdown and clears the query, so a dashboard
  // search can never pre-fill POS (or any other screen's) search.
  useEffect(() => {
    setSearchOpen(false);
    setQ('');
    setSearchResults({ products: [], customers: [], invoices: [] });
  }, [pathname]);
  const [syncStatus, setSyncStatus] = useState('connected');
  // Sliding gold indicator for the desktop sidebar: one bar that glides
  // to the active item (transform transition in CSS; reduced-motion safe).
  const navRef = useRef(null);
  const itemRefs = useRef(new Map());
  const [indicator, setIndicator] = useState({ top: 0, height: 0, visible: false });
  const { search } = useLocation();

  // Single source of truth for the active sidebar item: derived from
  // the route (pathname + query) in ONE place, so the filled tab, the
  // sliding indicator and the mobile drawer can never disagree or
  // highlight two items at once. Query-targeted items (quotation,
  // barcodes) win over their plain-path siblings.
  const activeTo = (() => {
    const curSearch = (search || '').replace(/^\?/, '');
    const items = NAV_GROUPS.flatMap((g) => g.items);
    const withQuery = items.find((i) => {
      const [p, s = ''] = i.to.split('?');
      return s && pathname === p && curSearch === s;
    });
    if (withQuery) return withQuery.to;
    const plain = items.find((i) => {
      const [p, s = ''] = i.to.split('?');
      if (s) return false;
      return i.end ? pathname === p : pathname === p || pathname.startsWith(p + '/');
    });
    return plain ? plain.to : null;
  })();

  useEffect(() => {
    const measure = () => {
      const nav = navRef.current;
      if (!nav) return;
      const activeEl = activeTo ? itemRefs.current.get(activeTo) : null;
      if (!activeEl) { setIndicator((s) => ({ ...s, visible: false })); return; }
      const navBox = nav.getBoundingClientRect();
      const elBox = activeEl.getBoundingClientRect();
      setIndicator({
        top: elBox.top - navBox.top + nav.scrollTop + elBox.height * 0.14,
        height: elBox.height * 0.72,
        visible: true,
      });
    };
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure); };
  }, [activeTo, pack, lang, collapsed]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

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
        if (s.currency) {
          localStorage.setItem('shopigo_currency', s.currency);
        }
      })
      .catch(() => {});

    const handleSettingsUpdate = () => {
      setStoreName(localStorage.getItem('shopigo_store_name') || '');
      setStoreLogo(localStorage.getItem('shopigo_store_logo') || '');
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
    window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: np, suiteId: suite.id } }));
    setShowSuiteMenu(false);

    // Redirect away if current page belongs exclusively to a different business model
    const routePackRules = {
      '/chakki': ['chakki', 'all'],
      '/uniform-matrix': ['garments', 'all'],
      '/expiry': ['grocery', 'cosmetics', 'distribution', 'all'],
      '/order-booker': ['distribution', 'grocery', 'all'],
      '/distribution': ['distribution', 'grocery', 'all'],
    };
    const allowed = routePackRules[pathname];
    if (allowed && !allowed.includes(np)) {
      navigate('/');
    }
  };

  return (
    <SearchCtx.Provider value={{ q, setQ }}>
      <div className="flex h-screen overflow-hidden bg-bg dark:bg-[#0c1116] text-[#111418] dark:text-gray-100">
        {/* Desktop Sidebar */}
        <aside className={cx('glass-sidebar sidebar-rail hidden md:flex shrink-0 flex-col select-none shadow-sm', collapsed ? 'w-[68px]' : 'w-56 lg:w-64')}>
          <Logo storeName={storeName} storeLogo={storeLogo} currentSuite={currentSuite} lang={lang} collapsed={collapsed} />
          <nav ref={navRef} className={cx('relative flex-1 px-3 py-2.5 space-y-3 custom-scrollbar', collapsed ? 'overflow-visible' : 'overflow-y-auto overflow-x-hidden')}>
            <div
              aria-hidden
              className="sidebar-slide-indicator"
              style={{
                transform: `translateY(${indicator.top}px)`,
                height: `${indicator.height}px`,
                opacity: indicator.visible ? 1 : 0,
                top: 0,
              }}
            />
            {NAV_GROUPS.map((group, gi) => {
              const visible = group.items.filter(
                (item) =>
                  item.roles.includes(user?.role) &&
                  (!item.packs || pack === 'all' || item.packs.includes(pack))
              );
              if (!visible.length) return null;
              return (
                <div key={gi} className="space-y-1">
                  {collapsed ? (
                    <div className="mx-3 my-1 border-t border-slate-200/70 dark:border-white/10" aria-hidden />
                  ) : (
                  <div className="px-3 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 font-mono mb-1.5 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                    <span className="min-w-0 truncate">{lang === 'ur' ? group.titleUr : lang === 'ur-roman' ? (group.titleRoman || group.titleEn) : group.titleEn}</span>
                  </div>
                  )}
                  <div className="space-y-1">
                    {visible.map((item) => {
                      const isExactActive = item.to === activeTo;
                      return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        data-tip={collapsed ? (lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))) : undefined}
                        aria-label={lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))}
                        ref={(el) => {
                          if (el) itemRefs.current.set(item.to, el);
                          else itemRefs.current.delete(item.to);
                        }}
                        className={() =>
                          cx(
                            'sidebar-tab-item group relative flex items-center rounded-xl text-[13px] font-bold cursor-pointer border',
                            collapsed ? 'rail-tip justify-center px-0 py-2.5' : 'justify-between px-3 py-2',
                            isExactActive
                              ? 'sidebar-tab-active font-black border-emerald-500 shadow-md shadow-emerald-600/30'
                              : 'text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                          )
                        }
                      >
                        {() => (
                          <>
                            <div className={cx('flex items-center min-w-0', collapsed ? 'justify-center' : 'gap-3 ps-1.5')}>
                              <item.icon className={cx(
                                'w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110',
                                isExactActive ? 'text-white' : 'text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                              )} />
                              {!collapsed && (
                              <span className={cx('truncate font-bold', lang === 'ur' ? 'font-urdu text-sm' : '')}>
                                {lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))}
                              </span>
                              )}
                            </div>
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
          <div className="border-t border-slate-200 dark:border-slate-800/80 p-3 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5">
            {!collapsed && (
            <NavLink
              to="/reports"
              className="block p-3 rounded-2xl bg-gradient-to-br from-emerald-50 to-lime-50 dark:from-[#0e1b16] dark:to-[#08100d] border border-emerald-500/30 dark:border-lime-400/25 text-slate-900 dark:text-white hover:border-emerald-500/60 dark:hover:border-lime-400/55 transition-all shadow-sm dark:shadow-lg"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                <span>Cloud POS Vault</span>
                <span className="text-emerald-600 dark:text-lime-400 font-bold">● Sync Active</span>
              </div>
              <div className="mt-1 flex items-start justify-between gap-2">
                <span className="text-sm font-black tracking-tight leading-snug break-words min-w-0">
                  {lang === 'ur' ? (currentSuite?.titleUr || 'Shopigo') : (currentSuite?.titleEn || 'Shopigo Suite')}
                </span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 shrink-0">↗ Reports</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-emerald-900/10 dark:bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-lime-500 to-emerald-500 dark:from-lime-400 dark:to-emerald-400 w-5/6" />
              </div>
            </NavLink>
            )}

            {!collapsed && (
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
            )}

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-xs font-black text-slate-950 shadow shrink-0">
                  {(user?.username || 'SH').substring(0, 2).toUpperCase()}
                </div>
                {!collapsed && (
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.username || '—'}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-mono">{user?.role || ''}</div>
                </div>
                )}
              </div>
              <button
                onClick={doLogout}
                title={t('common.logout')}
                aria-label={t('common.logout')}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <IconLogout className="w-4 h-4" />
              </button>
            </div>

            {/* MBA Software Hub Branding Watermark */}
            {!collapsed && (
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
            )}
          </div>
        </aside>

        {/* Mobile Slide-Out Sidebar Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[100] md:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="glass-sidebar relative z-10 w-72 max-w-[85vw] h-full flex flex-col shadow-2xl select-none">
              <div className="flex items-center justify-between pe-2 border-b border-line dark:border-slate-800/80">
                <div className="flex-1 min-w-0">
                  <Logo storeName={storeName} storeLogo={storeLogo} currentSuite={currentSuite} lang={lang} />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close Menu"
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>
              <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto custom-scrollbar">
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
                        <span className="min-w-0 truncate">{lang === 'ur' ? group.titleUr : lang === 'ur-roman' ? (group.titleRoman || group.titleEn) : group.titleEn}</span>
                      </div>
                      <div className="space-y-1">
                        {visible.map((item) => (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            onClick={() => setMobileMenuOpen(false)}
                            className={() =>
                              cx(
                                'sidebar-tab-item flex items-center justify-between px-3 py-2.5 rounded-2xl text-[13px] font-bold border',
                                item.to === activeTo
                                  ? 'sidebar-tab-active font-black border-emerald-500'
                                  : 'text-slate-800 dark:text-slate-200 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/80'
                              )
                            }
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <item.icon className="w-5 h-5 shrink-0" />
                              <span className={cx('truncate', lang === 'ur' ? 'font-urdu text-sm' : '')}>
                                {lang === 'ur' && item.labelUr ? item.labelUr : lang === 'ur-roman' ? (item.labelRoman || t(item.label)) : (item.labelEn || t(item.label))}
                              </span>
                            </div>
                          </NavLink>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </nav>
              <div className="border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-2">
                <NavLink
                  to="/editions"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2 rounded-2xl text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30"
                >
                  <span>🛒 {lang === 'ur' ? 'ایڈیشنز و پرائسنگ' : lang === 'ur-roman' ? 'Editions aur Pricing' : 'Editions & Pricing'}</span>
                  <span className="text-[10px] font-mono">4 Editions</span>
                </NavLink>
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user?.username || '—'}</div>
                  <button
                    onClick={doLogout}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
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
              className="md:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Sidebar kholo' : 'Sidebar chhota karo'}
              className="hidden md:inline-flex p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              <svg viewBox="0 0 24 24" className={cx('w-5 h-5 transition-transform duration-300', collapsed && 'rotate-180')} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <line x1="9" y1="4" x2="9" y2="20" />
                <polyline points="16 9 13.5 12 16 15" />
              </svg>
            </button>

            <div className="relative flex-1 min-w-[110px] sm:min-w-[180px] max-w-sm">
              <IconSearch className="w-4 h-4 sm:w-5 sm:h-5 absolute start-2.5 sm:start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <input
                id="global-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => { if (q.trim().length >= 2) setSearchOpen(true); }}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setSearchIdx((i) => Math.min(i + 1, flatResults.length - 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setSearchIdx((i) => Math.max(i - 1, 0)); }
                  else if (e.key === 'Enter' && searchOpen) { e.preventDefault(); goSearch(flatResults[searchIdx]); }
                  else if (e.key === 'Escape') { setSearchOpen(false); }
                }}
                placeholder={`${t('common.search')} (⌘K)`}
                className="input !min-h-[38px] sm:!min-h-[42px] ps-8 sm:ps-10 pe-2.5 text-xs sm:text-sm"
                role="combobox"
                aria-expanded={searchOpen}
                aria-controls="global-search-results"
              />
              {searchOpen && (
                <div id="global-search-results" role="listbox" className="search-drop absolute start-0 top-full mt-2 w-[min(92vw,380px)] rounded-2xl bg-white dark:bg-[#151b22] border border-line dark:border-white/15 shadow-2xl p-2 z-[80] max-h-[70vh] overflow-y-auto custom-scrollbar">
                  {searchBusy && <div className="px-3 py-2.5 space-y-2"><div className="skel h-4" /><div className="skel h-4 w-2/3" /></div>}
                  {!searchBusy && flatResults.length === 0 && (
                    <p className="px-3 py-3 text-xs text-muted">{lang === 'ur-roman' ? 'Kuch nahi mila — product, grahak ya invoice number likho' : 'No results — try a product, customer or invoice number'}</p>
                  )}
                  {!searchBusy && flatResults.map((item, i) => (
                    <button
                      key={`${item.kind}-${i}`}
                      type="button"
                      role="option"
                      aria-selected={i === searchIdx}
                      onMouseEnter={() => setSearchIdx(i)}
                      onMouseDown={(e) => { e.preventDefault(); goSearch(item); }}
                      className={cx('w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-start cursor-pointer', i === searchIdx && 'search-item-active')}
                    >
                      <span className="text-sm shrink-0">{item.kind === 'product' ? '📦' : item.kind === 'customer' ? '👤' : '🧾'}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-bold truncate">{item.label}</span>
                        {item.sub && <span className="block text-[10px] text-muted truncate">{item.sub}</span>}
                      </span>
                      <span className="text-[9px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 shrink-0">{item.kind}</span>
                    </button>
                  ))}
                  <p className="px-3 pt-2 pb-1 text-[10px] text-muted border-t border-line dark:border-white/10 mt-1">↑↓ {lang === 'ur-roman' ? 'chuno' : 'navigate'} · Enter {lang === 'ur-roman' ? 'kholo' : 'open'} · Esc</p>
                </div>
              )}
            </div>

            <div className="ms-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
              {/* Prominent Business Suite Switcher Dropdown */}
              <div className="relative shrink-0" ref={suiteMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowSuiteMenu((m) => !m)}
                  aria-expanded={showSuiteMenu}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-slate-700 text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap"
                  title={lang === 'ur' ? 'کاروباری ماڈل تبدیل کریں' : 'Switch Business Suite'}
                >
                  <span className="text-base">{currentSuite.icon}</span>
                  <span className="hidden lg:inline font-bold text-slate-800 dark:text-slate-100 max-w-[140px] truncate">
                    {lang === 'ur' ? currentSuite.titleUr : currentSuite.titleEn}
                  </span>
                  <span className="text-[10px] text-slate-400">▾</span>
                </button>

                {showSuiteMenu && (
                  <div
                    className="absolute start-0 sm:start-auto sm:end-0 mt-2 w-72 sm:w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-2 z-50 space-y-1.5 animate-modal-pop"
                    onMouseLeave={() => setShowSuiteMenu(false)}
                  >
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 font-mono block">
                          {lang === 'ur' ? 'کاروبار کا انتخاب' : 'Select Business Mode'}
                        </span>
                        <p className="text-[10px] text-slate-500">
                          {lang === 'ur' ? 'سسٹم کے تمام ماڈیولز اور پی او ایس تبدیل کریں' : 'Instant 1-Click System Reconfiguration'}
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
                                  {lang === 'ur' ? suite.titleUr : suite.titleEn}
                                </span>
                                {isAct && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-700 text-white font-black">
                                    Active
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-normal">
                                {lang === 'ur' ? suite.descUr : suite.descEn}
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
                title={lang === 'ur' ? 'بارکوڈ و کیو آر اسکین کریں' : 'Scan Barcode / QR Code'}
              >
                <span>📷</span>
                <span className="hidden 2xl:inline">{lang === 'ur' ? 'بارکوڈ اسکینر' : 'Scan'}</span>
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

              {/* Language switcher */}
              <button
                onClick={cycleLang}
                className="min-h-[36px] px-2 rounded-[8px] text-xs font-bold text-muted hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-1 border border-transparent hover:border-line dark:hover:border-white/10 cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Language"
                title="English / Roman Urdu / اردو"
              >
                <IconGlobe className="w-4 h-4 shrink-0" />
                <span>{lang === 'en' ? 'Roman' : lang === 'ur-roman' ? 'اردو' : 'EN'}</span>
              </button>

              {/* 5-Theme Selector Menu */}
              <div className="relative shrink-0" ref={themeMenuRef}>
                <button
                  onClick={() => setShowThemeMenu((m) => !m)}
                  aria-expanded={showThemeMenu}
                  aria-haspopup="menu"
                  className="min-h-[36px] px-2 sm:px-2.5 rounded-[8px] text-xs font-bold text-muted hover:bg-gray-100 dark:hover:bg-white/10 flex items-center gap-1.5 border border-line dark:border-white/10 cursor-pointer whitespace-nowrap"
                  aria-label="Select theme"
                  title={`Change Theme (${THEMES.length} Themes)`}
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
                      {lang === 'ur' ? 'تھیم پیلیٹ' : 'Theme Palette'}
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
                            ? 'bg-accent/15 text-accent-dark dark:text-accent-strong'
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
          <nav className="md:hidden h-14 w-full bg-surface dark:bg-[#12181f] border-t border-line dark:border-white/10 grid grid-cols-5 items-center px-1 z-40 shrink-0">
            <NavLink to="/" className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0", isActive ? "text-accent-strong" : "text-muted")}>
              <IconDashboard className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.dashboard')}</span>
            </NavLink>
            <NavLink to="/pos" className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0", isActive ? "text-accent-strong" : "text-muted")}>
              <IconPOS className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.pos')}</span>
            </NavLink>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 mx-auto px-2.5 rounded-xl text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 -mt-2 shadow-md cursor-pointer"
            >
              <span className="text-sm leading-none">📷</span>
              <span>{lang === 'ur' ? 'اسکین' : 'Scan'}</span>
            </button>
            <NavLink to="/sales" className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0", isActive ? "text-accent-strong" : "text-muted")}>
              <IconReceipt className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t('nav.sales')}</span>
            </NavLink>
            <NavLink to="/settings" className={({ isActive }) => cx("flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold py-1 rounded-lg min-w-0", isActive ? "text-accent-strong" : "text-muted")}>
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
