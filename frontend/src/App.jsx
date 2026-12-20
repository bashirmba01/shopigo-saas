import { Component, Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { ToastProvider, useToast } from './toast';
import { LangProvider } from './lang';
import { ThemeProvider } from './theme';
import { api, billingApi, getOwnerToken } from './api';
import { subscriptionCardState, subscriptionGateState } from './utils/subscriptionRenew';
import { syncNow } from './offline/sync';
import Shell from './components/Shell';
import Login from './pages/Login';
import PinLogin from './pages/PinLogin';
import Onboarding from './pages/Onboarding';
import SubscriptionExpired from './pages/SubscriptionExpired';
import LicenseExpired from './pages/LicenseExpired';
import OwnerLogin from './pages/OwnerLogin';
import Dashboard from './pages/Dashboard';
import { autoBackupService } from './services/autoBackupService';
import SaasLockModal from './components/SaasLockModal';
import { getShopigoTenantDomain, isShopigoCloudSaasMode, shopigoSaasService } from './services/saasSubscriptionService';

// Only the landing screen (Dashboard) ships in the first bundle — every
// other route (POS included) is code-split and prefetched on nav hover, so
// a cashier on a slow connection reaches the till fast and heavy chunks
// (Reports/recharts, Settings, print docs) load on demand.
const POS = lazy(() => import('./pages/POS'));
const Products = lazy(() => import('./pages/Products'));
const Sales = lazy(() => import('./pages/Sales'));
const Settings = lazy(() => import('./pages/Settings'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const PurchaseOrders = lazy(() => import('./pages/PurchaseOrders'));
const Customers = lazy(() => import('./pages/Customers'));
const Staff = lazy(() => import('./pages/Staff'));
const Reports = lazy(() => import('./pages/Reports'));
const DayClose = lazy(() => import('./pages/DayClose'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Expiry = lazy(() => import('./pages/Expiry'));
const Alerts = lazy(() => import('./pages/Alerts'));
const License = lazy(() => import('./pages/License'));
const OwnerPanel = lazy(() => import('./pages/OwnerPanel'));
const InvoicePrint = lazy(() => import('./pages/print/InvoicePrint'));
const VoucherPrint = lazy(() => import('./pages/print/VoucherPrint'));
const UniformMatrix = lazy(() => import('./pages/UniformMatrix'));
const Chakki = lazy(() => import('./pages/Chakki'));
const Editions = lazy(() => import('./pages/Editions'));
const FieldOrderBooker = lazy(() => import('./pages/FieldOrderBooker'));
const DistributionManager = lazy(() => import('./pages/DistributionManager'));
const DeliveryChallanPrint = lazy(() => import('./pages/print/DeliveryChallanPrint'));

// Lazy-load secondary/legacy routes to keep Shopigo Commercial bundle lightweight & fast
const Tables = lazy(() => import('./pages/Tables'));
const KDS = lazy(() => import('./pages/KDS'));
const Rooms = lazy(() => import('./pages/Rooms'));
const Appointments = lazy(() => import('./pages/Appointments'));
const IdCards = lazy(() => import('./pages/IdCards'));
const IdCardsPrint = lazy(() => import('./pages/print/IdCardsPrint'));
const Classrooms = lazy(() => import('./pages/Classrooms'));
const Timetable = lazy(() => import('./pages/Timetable'));
const Students = lazy(() => import('./pages/Students'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Exams = lazy(() => import('./pages/Exams'));
const Fees = lazy(() => import('./pages/Fees'));
const HifzDiary = lazy(() => import('./pages/HifzDiary'));
const TeacherPortal = lazy(() => import('./pages/TeacherPortal'));
const ParentPortal = lazy(() => import('./pages/ParentPortal'));
const PublicFoodMenu = lazy(() => import('./pages/PublicFoodMenu'));
const LiveOrderTracker = lazy(() => import('./pages/LiveOrderTracker'));
const RiderConsole = lazy(() => import('./pages/RiderConsole'));

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('AppErrorBoundary caught an unhandled render error:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[#090d16] text-white flex flex-col items-center justify-center p-6 text-center select-none font-sans">
          <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-4xl mb-4 shadow-xl shadow-amber-500/10">
            ⚠️
          </div>
          <h2 className="text-xl font-black mb-2 text-white">
            سسٹم میں مسئلہ پیش آیا (System Error Safeguard)
          </h2>
          <p className="text-xs text-slate-400 max-w-md mb-6 leading-relaxed">
            {this.state.error?.message || 'An unexpected rendering error occurred. Your database records and offline data remain completely safe.'}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={this.handleReload}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs transition shadow-lg shadow-emerald-500/20 cursor-pointer"
            >
              🔄 ری لوڈ کریں (Reload POS)
            </button>
            <a
              href="/"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition border border-slate-700 cursor-pointer"
            >
              📊 ڈیش بورڈ پر جائیں (Dashboard)
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ALL = ['admin', 'manager', 'cashier', 'chef', 'teacher', 'order_booker', 'distributor'];

// Content-shaped placeholder shown while a lazy route chunk (or the first
// gate decision) loads — keeps layout stable instead of a blank screen.
function RouteSkeleton() {
  return (
    <div className="min-h-dvh p-4 sm:p-6" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-8 w-56 mb-5 rounded-[8px]" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-4">
            <div className="skeleton h-3.5 w-1/2 mb-3 rounded" />
            <div className="skeleton h-7 w-3/4 rounded" />
          </div>
        ))}
      </div>
      <div className="card p-4 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-4 rounded" style={{ width: `${92 - i * 7}%` }} />
        ))}
      </div>
    </div>
  );
}

// First-run + subscription gates. Re-checks on every navigation so finishing
// onboarding (or renewing) immediately unlocks the app without a reload.
// Offline sync boot: pushes queued offline sales and pulls fresh snapshots
// on login, when the browser comes back online, and every 60s while online.
function OfflineSyncBoot() {
  const { isAuthed } = useAuth();
  const toast = useToast();

  useEffect(() => {
    if (!isAuthed) return;
    let alive = true;
    const run = async () => {
      try {
        const r = await syncNow();
        if (alive && r && !r.offline && r.pushed > 0) {
          toast.success(`${r.pushed} offline sale${r.pushed === 1 ? '' : 's'} synced`);
        }
      } catch {
        /* silent — the topbar badge still shows the pending count */
      }
    };
    run(); // on login / app boot
    const onOnline = () => run();
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine) run();
    }, 60000);
    // Initialize academic auto-backup engine (Pharmigo style)
    autoBackupService.init();

    return () => {
      alive = false;
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [isAuthed]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

function Gate() {
  const location = useLocation();
  const [gate, setGate] = useState(null);
  const [saasLocked, setSaasLocked] = useState(() => shopigoSaasService.isPortalLocked());
  const [saasCache, setSaasCache] = useState(() => shopigoSaasService.getSaasCache());

  useEffect(() => {
    if (!isShopigoCloudSaasMode()) return undefined;
    const refreshSaas = () => {
      setSaasCache(shopigoSaasService.getSaasCache());
      setSaasLocked(shopigoSaasService.isPortalLocked());
    };
    void shopigoSaasService.syncSaasDomainStatus().then(refreshSaas);
    window.addEventListener('shopigo_subscription_changed', refreshSaas);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void shopigoSaasService.syncSaasDomainStatus().then(refreshSaas);
      }
    }, 45000);
    return () => {
      window.removeEventListener('shopigo_subscription_changed', refreshSaas);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const settings = await api('/api/settings');
        // SaaS tenants: the billing status (backed by the MBA SoftHub SaaS
        // record) is the source of truth and re-mirrors into settings, so a
        // stale mirrored status self-heals here. Installer mode decides
        // from settings alone; the backend 402 remains its authority.
        let billing = null;
        if (isShopigoCloudSaasMode()) {
          billing = await billingApi.status().catch(() => null);
        }
        if (!alive) return;
        const card = subscriptionCardState(billing, settings);
        setGate({ onboarded: true, ...subscriptionGateState(card) });
      } catch (err) {
        if (!alive) return;
        // 402 from the subscription gate: show the expired screen instead of
        // the fail-open default (the api() client also redirects there).
        if (err && err.status === 402) return setGate({ onboarded: true, gated: true, reason: 'expired' });
        setGate({ onboarded: true, gated: false, reason: 'active' });
      }
    })();
    return () => {
      alive = false;
    };
    // Re-decide when the SaaS record changes (renewal approved, lock state)
    // so healing applies without waiting for a navigation.
  }, [location.pathname, saasCache?.status, saasCache?.expiresAt, saasCache?.isLocked]);

  if (!gate) return <RouteSkeleton />;
  const p = location.pathname;

  // Public pages that are ALWAYS accessible regardless of subscription state.
  const PUBLIC_BYPASS = [
    '/editions', '/login', '/onboarding', '/pin-login', '/license-expired', '/subscription-expired',
    '/parent-portal', '/food-menu', '/order', '/track', '/rider'
  ];
  if (PUBLIC_BYPASS.some(bp => p === bp || p.startsWith(bp + '/'))) return <Shell />;

  if (saasLocked) {
    return (
      <SaasLockModal
        cache={saasCache}
        onUnlocked={() => {
          setSaasCache(shopigoSaasService.getSaasCache());
          setSaasLocked(shopigoSaasService.isPortalLocked());
        }}
      />
    );
  }

  // Gated tenants keep Settings (subscription card + renewal request) and
  // the expired screen; business routes bounce to the expired screen. The
  // session itself is never trapped: the expired screen offers Log out.
  const gateExempt = p === '/subscription-expired' || p === '/settings' || p.startsWith('/settings/');
  if (gate.gated && !gateExempt) {
    return <Navigate to="/subscription-expired" replace />;
  }
  return <Shell />;
}

function RequireAuth() {
  const { isAuthed } = useAuth();
  getShopigoTenantDomain();
  if (!isAuthed) return <Navigate to="/login" replace />;
  return <Gate />;
}

// Same auth check as RequireAuth but WITHOUT the app Shell — used for the
// standalone print routes (/print/*) so the printed document has no sidebar.
function RequireAuthPlain({ children }) {
  const { isAuthed } = useAuth();
  if (!isAuthed) return <Navigate to="/login" replace />;
  return children;
}

// Hides routes from roles that shouldn't see them (nav hides them too;
// the backend still enforces the real permissions).
function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (user && roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

const R = (roles, el) => <RequireRole roles={roles}>{el}</RequireRole>;

// Platform-owner console entry: shows OwnerLogin when no platform token is
// stored, OwnerPanel otherwise. Deliberately outside RequireAuth — it uses the
// separate shopigo_owner_token session, not the tenant session.
function OwnerRoot() {
  const [token, setToken] = useState(() => getOwnerToken());
  if (!token) return <OwnerLogin onAuthed={setToken} />;
  return <OwnerPanel onLogout={() => setToken(null)} />;
}

export default function App() {
  getShopigoTenantDomain();
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <OfflineSyncBoot />
          <LangProvider>
            <ThemeProvider>
              <BrowserRouter>
                <Suspense fallback={<RouteSkeleton />}>
                <Routes>
                  <Route path="/login" element={<Login />} />
                  <Route path="/editions" element={<Editions />} />
                  <Route path="/pin-login" element={<PinLogin />} />
                  <Route path="/onboarding" element={<Onboarding />} />
                  <Route path="/subscription-expired" element={<SubscriptionExpired />} />
                  <Route path="/license-expired" element={<LicenseExpired />} />
                  <Route path="/owner" element={<OwnerRoot />} />
                  {/* Parent & Student Online Portal (Public with Admission No Lookup) */}
                  <Route path="/parent-portal" element={<ParentPortal />} />
                  {/* Online Food Ordering, Live GPS Tracking & Rider Mobile Console (Foodpanda style) */}
                  <Route path="/food-menu" element={<PublicFoodMenu />} />
                  <Route path="/order" element={<PublicFoodMenu />} />
                  <Route path="/track/:token" element={<LiveOrderTracker />} />
                  <Route path="/track" element={<LiveOrderTracker />} />
                  <Route path="/rider" element={<RiderConsole />} />
                  {/* Standalone print documents — no app Shell */}
                  <Route path="/print/invoice/:saleId" element={<RequireAuthPlain><InvoicePrint /></RequireAuthPlain>} />
                  <Route path="/print/voucher/:type/:id" element={<RequireAuthPlain><VoucherPrint /></RequireAuthPlain>} />
                  <Route path="/print/id-cards" element={<RequireAuthPlain><IdCardsPrint /></RequireAuthPlain>} />
                  <Route path="/print/delivery-challan/:id" element={<RequireAuthPlain><DeliveryChallanPrint /></RequireAuthPlain>} />
                  <Route element={<RequireAuth />}>
                    <Route path="/" element={R(ALL, <Dashboard />)} />
                    <Route path="/pos" element={R(ALL, <POS />)} />
                    {/* Multi-Industry Distribution & Field Order Booker (DSR) */}
                    <Route path="/order-booker" element={R(ALL, <FieldOrderBooker />)} />
                    <Route path="/distribution" element={R(['admin', 'manager', 'distributor'], <DistributionManager />)} />
                    <Route path="/chakki" element={R(ALL, <Chakki />)} />
                    <Route path="/tables" element={R(['admin', 'manager', 'cashier', 'chef'], <Tables />)} />
                    <Route path="/kds" element={R(['admin', 'manager', 'cashier', 'chef'], <KDS />)} />
                    <Route path="/rooms" element={R(['admin', 'manager'], <Rooms />)} />
                    <Route path="/appointments" element={R(ALL, <Appointments />)} />
                    <Route path="/expiry" element={R(['admin', 'manager'], <Expiry />)} />
                    <Route path="/products" element={R(['admin', 'manager'], <Products />)} />
                    <Route path="/purchase-orders" element={R(['admin', 'manager'], <PurchaseOrders />)} />
                    <Route path="/suppliers" element={R(['admin', 'manager'], <Suppliers />)} />
                    <Route path="/customers" element={R(ALL, <Customers />)} />
                    <Route path="/staff" element={R(['admin', 'manager'], <Staff />)} />
                    <Route path="/id-cards" element={R(['admin', 'manager'], <IdCards />)} />
                    <Route path="/sales" element={R(['admin', 'manager'], <Sales />)} />
                    <Route path="/expenses" element={R(ALL, <Expenses />)} />
                    <Route path="/reports" element={R(['admin', 'manager'], <Reports />)} />
                    <Route path="/day-close" element={R(['admin', 'manager'], <DayClose />)} />
                    <Route path="/settings" element={R(['admin', 'manager'], <Settings />)} />
                    <Route path="/alerts" element={R(['admin', 'manager'], <Alerts />)} />
                    {/* Academic School & Madrasa Routes */}
                    <Route path="/classes" element={R(ALL, <Classrooms />)} />
                    <Route path="/timetable" element={R(ALL, <Timetable />)} />
                    <Route path="/students" element={R(ALL, <Students />)} />
                    <Route path="/attendance" element={R(ALL, <Attendance />)} />
                    <Route path="/exams" element={R(ALL, <Exams />)} />
                    <Route path="/fees" element={R(ALL, <Fees />)} />
                    <Route path="/hifz-diary" element={R(ALL, <HifzDiary />)} />
                    <Route path="/uniform-matrix" element={R(ALL, <UniformMatrix />)} />
                    <Route path="/teacher-portal" element={R(ALL, <TeacherPortal />)} />
                    {/* Installer license page (MODE=installer); in SaaS mode it
                        just notes that billing is handled by subscription. */}
                    <Route path="/license" element={R(['admin', 'manager'], <License />)} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
                </Suspense>
              </BrowserRouter>
            </ThemeProvider>
          </LangProvider>
        </ToastProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
