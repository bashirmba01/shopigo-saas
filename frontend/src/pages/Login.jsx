import { useEffect, useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useTheme } from '../theme';
import { api, assetUrl } from '../api';
import { EDITIONS } from './Editions';
import { getShopigoTenantDomain, shopigoSaasService } from '../services/saasSubscriptionService';

export default function Login() {
  const { isAuthed, user, login } = useAuth();
  const { t, lang, setLang } = useLang();
  const { dark, setTheme } = useTheme();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [caps, setCaps] = useState(false);
  const [editionData, setEditionData] = useState(null);
  const [storeName, setStoreName] = useState(() => {
    try { getShopigoTenantDomain(); return sessionStorage.getItem('mba_shopigo_shop') || localStorage.getItem('shopigo_store_name') || ''; } catch { return ''; }
  });
  const [storeLogo, setStoreLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryNewPwd, setRecoveryNewPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const handleVerifyRecovery = async (e) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    if (/^MBA-SAAS-/i.test(val)) {
      const res = await shopigoSaasService.verifyRecoveryKey(val);
      setRecoveryBusy(false);
      setRecoveryVerified(res.verified);
      setRecoveryMsg({ ok: res.verified, text: res.message });
      return;
    }
    const saas = shopigoSaasService.getSaasCache();
    if (saas && saas.licenseKey && !saas.isTrial && !saas.isLocked) {
      setRecoveryBusy(false);
      setRecoveryMsg({ ok: false, text: isUr ? 'براہ کرم MBA-SAAS-SHP-... کلاؤڈ لائسنس کی درج کریں۔' : 'Please enter your Portal Cloud License Key (MBA-SAAS-SHP-...).' });
      return;
    }
    setRecoveryBusy(false);
    const savedPhone = (localStorage.getItem('shopigo_store_phone') || '').replace(/[\s-]/g, '').toLowerCase();
    const normVal = val.replace(/[\s-]/g, '').toLowerCase();
    if (savedPhone.length >= 6 && normVal === savedPhone) {
      setRecoveryVerified(true);
      setRecoveryMsg({ ok: true, text: isUr ? 'اسٹور فون کی تصدیق ہو گئی۔ نیا پاس ورڈ سیٹ کریں۔' : 'Store phone verified! Set a new Admin password below.' });
    } else {
      setRecoveryMsg({ ok: false, text: isUr ? 'غلط لائسنس کی۔ مدد کے لیے MBA SoftHub سپورٹ سے رابطہ کریں۔' : 'Invalid Cloud Key. Contact MBA SoftHub support if needed.' });
    }
  };

  const handleSaveRecoveredPwd = (e) => {
    e.preventDefault();
    if (!recoveryVerified || recoveryNewPwd.trim().length < 4) {
      setRecoveryMsg({ ok: false, text: 'Password must be at least 4 characters.' });
      return;
    }
    localStorage.setItem('shopigo_admin_custom_pwd', recoveryNewPwd.trim());
    setUsername('admin');
    setPassword(recoveryNewPwd.trim());
    setShowRecovery(false);
    setError('');
  };

  useEffect(() => {
    let alive = true;
    getShopigoTenantDomain();
    api('/api/license/edition-info').then((res) => { if (alive && res && res.ok) setEditionData(res); }).catch(() => {});
    api('/api/settings').then((s) => {
      if (!alive) return;
      if (s?.store_name) {
        setStoreName(s.store_name);
        localStorage.setItem('shopigo_store_name', s.store_name);
      }
      const lgo = s?.logo_url || s?.school_logo;
      if (lgo) {
        setStoreLogo(lgo);
        localStorage.setItem('shopigo_store_logo', lgo);
      }
      if (s?.business_pack) {
        localStorage.setItem('shopigo_active_pack', s.business_pack);
      }
      if (s?.currency) {
        localStorage.setItem('shopigo_currency', s.currency);
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (isAuthed) {
    return <Navigate to={user?.role === 'order_booker' ? '/order-booker' : user?.role === 'distributor' ? '/distribution' : user?.role === 'cashier' ? '/pos' : '/'} replace />;
  }

  const activePack = editionData?.active_pack || localStorage.getItem('shopigo_active_pack') || 'grocery';
  const packMeta = EDITIONS.find((e) => e.id === activePack) || EDITIONS.find((e) => e.id === 'retail') || EDITIONS[EDITIONS.length - 1];
  const isUr = lang === 'ur';
  const fontCls = isUr ? 'font-urdu' : '';
  const brandTitle = isUr ? packMeta.titleUr : packMeta.titleEn;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const loggedUser = await login(username.trim(), password);
      if (loggedUser?.role === 'order_booker') {
        navigate('/order-booker', { replace: true });
      } else if (loggedUser?.role === 'distributor') {
        navigate('/distribution', { replace: true });
      } else if (loggedUser?.role === 'cashier') {
        navigate('/pos', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err?.message === 'NETWORK_ERROR') setError(isUr ? 'سرور سے رابطہ ناممکن۔ انٹرنیٹ چیک کریں۔' : 'Cannot reach server. Check your connection.');
      else if (err?.status === 403 && err?.data?.suspended) setError(isUr ? 'یہ اکاؤنٹ معطل ہے۔' : 'Account is suspended.');
      else setError(isUr ? 'غلط یوزر نام یا پاس ورڈ' : 'Invalid username or password');
      setShakeKey((k) => k + 1);
    } finally { setBusy(false); }
  };

  return (
    <div className={`preserve-dark min-h-screen w-full flex items-center justify-center p-3 sm:p-4 lg:p-6 relative overflow-x-hidden ${
      dark
        ? 'bg-gradient-to-br from-[#0c1e3f] via-[#132c57] to-[#0a1833]'
        : 'bg-gradient-to-br from-slate-100 via-emerald-50/70 to-sky-100/70'
    }`}>
      {/* Trial Banner */}
      {editionData?.trial_active && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold py-2.5 px-4 text-center flex flex-wrap items-center justify-center gap-2 sm:gap-3 shadow-md">
          <span>✨ {isUr ? `مفت 7 دن کا ٹرائل فعال ہے (${editionData.trial_days_left} دن باقی)` : `7-Day Free Trial Active (${editionData.trial_days_left} days left)`}</span>
          <Link to="/editions" className="px-3 py-0.5 bg-white text-emerald-800 rounded-full font-black text-[11px] hover:bg-white/90 transition whitespace-nowrap">
            {isUr ? 'مستقل لائسنس خریدیں ←' : 'Activate Lifetime License →'}
          </Link>
        </div>
      )}

      {/* Two-card layout */}
      <div className="relative z-10 w-full max-w-5xl flex flex-col md:flex-row items-stretch gap-4 md:gap-6 min-w-0">

        {/* LEFT: Brand Hero Card */}
        <div className="w-full min-w-0 flex-1 rounded-3xl bg-gradient-to-b from-[#061533] to-[#0f2a55] border border-blue-200/20 p-4 sm:p-6 lg:p-8 flex flex-col justify-between shadow-2xl">
          <div className="space-y-2 sm:space-y-3 text-center">
            {/* Brand pill */}
            <div className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full bg-white/10 border border-blue-200/30 text-[10px] sm:text-[11px] font-extrabold tracking-widest text-blue-100">
              <span>✦</span><span>{isUr ? 'ایم بی اے سافٹ ہب — اسمارٹ ای آر پی' : 'MBA SOFTHUB — SMART ERP'}</span><span>✦</span>
            </div>
            {/* Custom Logo or Business Suite Icon */}
            {storeLogo ? (
              <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto rounded-2xl overflow-hidden shadow-lg shadow-emerald-500/25 ring-2 ring-emerald-500/40 bg-white/10 flex items-center justify-center p-1">
                <img src={assetUrl(storeLogo)} alt="Store Logo" className="w-full h-full object-contain rounded-xl" />
              </div>
            ) : (
              <div className="w-11 h-11 sm:w-14 sm:h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-2xl sm:text-3xl shadow-lg shadow-emerald-500/25">
                {packMeta.icon}
              </div>
            )}
            {/* Title */}
            <div>
              <h1 className="text-xl sm:text-3xl font-black tracking-wide text-white break-words">
                {storeName || (isUr ? 'شوپیگو کمرشل ای آر پی' : 'Shopigo ERP')}
              </h1>
              <p className="text-[11px] font-bold tracking-wider text-emerald-300 mt-0.5">
                {isUr ? `${packMeta.code} ایڈیشن` : `${packMeta.code} Edition`}
              </p>
              <p className="text-[11px] text-blue-200/90 mt-1 font-medium">
                {isUr ? 'تیار کردہ ایم بی اے سافٹ ہب · mbasofthub.com' : 'Powered by MBA SoftHub · mbasofthub.com'}
              </p>
            </div>
          </div>

          {/* Edition name & features (features hidden on narrow phones to keep Login CTA above fold) */}
          <div className="mt-3 sm:mt-6 space-y-3 sm:space-y-4">
            <div className="text-center">
              <h2 className={`text-base sm:text-lg font-black text-white leading-relaxed ${fontCls}`}>{brandTitle}</h2>
            </div>
            <ul className="hidden sm:block space-y-2">
              {(isUr ? packMeta.features : (packMeta.featuresEn || packMeta.features)).slice(0, 3).map((feat, idx) => (
                <li key={idx} className={`flex items-center gap-2.5 text-xs font-semibold bg-white/5 border border-white/10 p-2.5 rounded-xl text-slate-100 leading-relaxed ${fontCls}`}>
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0 text-[10px]">✓</span>
                  <span className="min-w-0 break-words">{feat}</span>
                </li>
              ))}
            </ul>
            <div className={`hidden sm:block text-center text-[10px] text-blue-200/80 font-medium tracking-wide border-t border-white/10 pt-4 ${fontCls}`}>
              {isUr ? 'ملٹی برانچ انٹرپرائز • آل ان ون سپورٹ • v2026 پرو' : 'Multi-Branch Enterprise · Nationwide Support · v2026 PRO'}
            </div>
          </div>
        </div>

        {/* RIGHT: Login Form Card */}
        <div className="w-full min-w-0 md:w-[420px] lg:w-[460px] rounded-3xl bg-slate-900 border border-slate-700/80 p-5 sm:p-6 lg:p-7 flex flex-col justify-between shadow-2xl relative">
          {/* Theme & Language top flex bar (never overlaps centered lock icon) */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setTheme(dark ? 'light' : 'navy')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <span>{dark ? '☀️' : '🌙'}</span>
              <span>{dark ? (isUr ? 'روشن' : 'Light') : (isUr ? 'تاریک' : 'Dark')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang(isUr ? 'en' : 'ur')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              🌐 <span className="font-mono uppercase">{isUr ? 'English' : 'اردو'}</span>
            </button>
          </div>

          <div>
            {(() => {
              const qp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
              const customShop = qp?.get('shop') || sessionStorage.getItem('mba_shopigo_shop');
              const isTrialLink = qp?.get('trial') === '1' || sessionStorage.getItem('mba_shopigo_trial') === '1' || Boolean(customShop);
              if (!isTrialLink) return null;
              return (
                <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-lime-400/15 to-emerald-400/15 border border-lime-400/35 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className={`text-[10px] font-black uppercase tracking-wider text-lime-300 ${fontCls}`}>
                      ⚡ {isUr ? '1 ماہ کا شاپنگو ٹرائل پورٹل' : '1-Month Shoppigo Trial Workspace'}
                    </div>
                    <div className="font-bold text-white truncate">
                      {customShop || storeName || 'Shoppigo Cloud Trial'}
                    </div>
                    <div className="text-[10px] font-mono text-lime-200/90 mt-0.5">
                      {isUr
                        ? 'ڈیفالٹ ایڈمن: admin / admin123 (یا ٹرائل پاس ورڈ · Settings میں بدل سکتے ہیں)'
                        : 'Default Admin: admin / admin123 (or signup password · Change in Settings)'}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-lime-400 text-slate-950 font-black text-[10px] shrink-0">
                    {isUr ? '30 دن فعال' : '30D ACTIVE'}
                  </span>
                </div>
              );
            })()}
            {/* Icon & Title */}
            <div className="text-center space-y-1 mb-6">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl text-emerald-400 mb-2 shadow-md shadow-emerald-500/15">
                🔑
              </div>
              <div className={`inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400 uppercase tracking-wider ${fontCls}`}>
                {isUr ? 'صرف مجاز عملے کے لیے' : 'Authorized Personnel Only'}
              </div>
              <h2 className={`text-xl font-black text-white ${fontCls}`}>
                {isUr ? 'پورٹل سائن اِن' : 'Portal Sign-In'}
              </h2>
            </div>

            {/* Error */}
            {error && (
              <div key={shakeKey} className="mb-4 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2">
                <span className="shrink-0 mt-0.5">⚠️</span>
                <span className="leading-tight">{error}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={submit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center gap-1.5">
                  <span className="text-emerald-400">👤</span>
                  <span>{isUr ? 'یوزر نام / صارف شناخت' : 'Username / User ID'}</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  placeholder={isUr ? 'صارف نام (مثلاً admin یا cashier)' : 'admin or cashier'}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-800/90 border border-slate-700 text-white placeholder-slate-500 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-300 font-bold flex items-center gap-1.5">
                    <span className="text-emerald-400">🔒</span>
                    <span className={fontCls}>{isUr ? 'پاس ورڈ' : 'Password'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecovery(true);
                      setRecoveryInput('');
                      setRecoveryVerified(false);
                      setRecoveryNewPwd('');
                      setRecoveryMsg(null);
                    }}
                    className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
                  >
                    {isUr ? 'آئی ڈی / پاس ورڈ بھول گئے؟' : 'Forgot ID / Password?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCaps(e.getModifierState && e.getModifierState('CapsLock'))}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="w-full py-2.5 ps-3.5 pe-10 rounded-xl bg-slate-800/90 border border-slate-700 text-white placeholder-slate-400 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 end-0 pe-3 flex items-center text-slate-300 hover:text-white cursor-pointer"
                  >
                    {showPwd ? (
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
                {caps && <p className={`text-amber-400 text-[11px] mt-1 font-semibold ${fontCls}`}>⚠️ {isUr ? 'کیپس لاک آن ہے' : 'Caps Lock is ON'}</p>}
              </div>

              <button
                type="submit"
                disabled={busy || !username || !password}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-300 disabled:shadow-none disabled:cursor-not-allowed text-slate-950 font-black text-xs tracking-wider uppercase shadow-xl shadow-emerald-500/25 transition-all hover:scale-[1.01] flex items-center justify-center gap-2 mt-2 cursor-pointer leading-normal"
              >
                {busy ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    {isUr ? 'تصدیق ہو رہی ہے...' : 'Verifying...'}
                  </>
                ) : (
                  <span className={fontCls}>{isUr ? 'پورٹل میں لاگ ان کریں' : 'Sign In to Portal'}</span>
                )}
              </button>

              {/* Quick Fill Demo Role Logins */}
              <div className="space-y-1.5 pt-2">
                <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider text-center">
                  {isUr ? '⚡ ایک کلک ڈیمو لاگ ان (آزادی سے ٹیسٹ کریں)' : '⚡ Quick Test Logins by Business Role'}
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => { setUsername('admin'); setPassword('admin123'); }}
                    className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-bold flex items-center justify-center gap-1.5 transition cursor-pointer leading-relaxed"
                  >
                    <span>👑</span>
                    <span className={`truncate ${fontCls}`}>{isUr ? 'ایڈمن' : 'Admin / Owner'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setUsername('cashier'); setPassword('cashier123'); }}
                    className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-blue-300 font-bold flex items-center justify-center gap-1.5 transition cursor-pointer leading-relaxed"
                  >
                    <span>🛒</span>
                    <span className={`truncate ${fontCls}`}>{isUr ? 'کیشئر' : 'Cashier Desk'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setUsername('booker'); setPassword('booker123'); }}
                    className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold flex items-center justify-center gap-1.5 transition cursor-pointer leading-relaxed"
                  >
                    <span>📋</span>
                    <span className={`truncate ${fontCls}`}>{isUr ? 'آرڈر بوکر' : 'Order Booker'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setUsername('rider'); setPassword('rider123'); }}
                    className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-teal-300 font-bold flex items-center justify-center gap-1.5 transition cursor-pointer leading-relaxed"
                  >
                    <span>🛵</span>
                    <span className={`truncate ${fontCls}`}>{isUr ? 'ڈسٹری بیوشن' : 'Rider / Dispatch'}</span>
                  </button>
                </div>
              </div>

              {/* MBA Software Hub branding */}
              <div className="pt-3.5 border-t border-slate-700/60 text-center space-y-1.5">
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="font-extrabold text-white flex items-center gap-1"><span className="text-emerald-400">⚡</span><span>MBA SoftHub</span></span>
                  <span className="text-slate-600">•</span>
                  <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:text-emerald-300 font-black font-mono underline underline-offset-4 decoration-emerald-500/50 cursor-pointer">mbasofthub.com</a>
                </div>
                <div className="flex items-center justify-center flex-wrap gap-2 text-[9.5px] text-slate-400 font-medium" dir="ltr">
                  <span className={fontCls}>🛡️ {isUr ? '100% محفوظ ڈیٹا گارنٹی' : '100% Data Guarantee'}</span>
                  <span>•</span>
                  <span>WhatsApp: <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-mono font-bold hover:underline" dir="ltr">+92 303 7700067</a></span>
                  <span>•</span>
                  <span><a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline" dir="ltr">support@mbasofthub.com</a></span>
                </div>
              </div>
            </form>
          </div>

          {/* Edition switcher link */}
          <div className="mt-4 pt-3 border-t border-slate-800 text-center">
            <Link to="/editions" className="text-xs font-bold text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer">
              🛒 {isUr ? 'سافٹ ویئر ایڈیشن تبدیل کریں یا پرائسنگ دیکھیں' : 'Change Edition / View Pricing Catalog'}
            </Link>
          </div>
        </div>
      </div>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-emerald-500/35 p-5 shadow-2xl space-y-3.5 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="font-black text-sm text-white">🔑 {isUr ? 'یوزر آئی ڈی اور پاس ورڈ بحالی' : 'Recover User ID & Reset Password'}</h3>
              <button type="button" onClick={() => setShowRecovery(false)} className="px-2 py-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 font-bold cursor-pointer">×</button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isUr
                ? 'ایڈمن / اونر: اپنا کلاؤڈ لائسنس کی (MBA-SAAS-SHP-...) درج کر کے ایڈمن یوزر آئی ڈی دیکھیں اور نیا پاس ورڈ سیٹ کریں۔ کیشئر و اسٹاف اپنے ایڈمن سے رابطہ کریں۔'
                : 'Admin / Owner: Enter your Portal Cloud License Key (MBA-SAAS-SHP-...) to view your Admin User ID and reset your password. Staff/Cashiers should ask their Admin.'}
            </p>
            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="MBA-SAAS-SHP-..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button type="submit" disabled={recoveryBusy || !recoveryInput.trim()} className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-50 ${fontCls}`}>
                  {recoveryBusy ? (isUr ? 'تصدیق ہو رہی ہے...' : 'Verifying...') : (isUr ? 'تصدیق کریں اور آگے بڑھیں' : 'Verify & Continue')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/30 flex items-center justify-between">
                  <span className={`text-slate-300 ${fontCls}`}>{isUr ? 'ایڈمن یوزر آئی ڈی:' : 'Admin User ID:'}</span>
                  <strong className="font-mono text-emerald-300 text-sm">admin</strong>
                </div>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={recoveryNewPwd}
                  onChange={(e) => setRecoveryNewPwd(e.target.value)}
                  placeholder={isUr ? 'نیا ایڈمن پاس ورڈ (کم از کم 4 حروف)' : 'New Admin Password (min 4 chars)'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button type="submit" className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer ${fontCls}`}>
                  {isUr ? 'نیا پاس ورڈ محفوظ کریں' : 'Save New Password & Fill Login'}
                </button>
              </form>
            )}
            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/50 border-rose-500/40 text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}
            <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className={fontCls}>{isUr ? 'ایم بی اے سافٹ ہب سپورٹ:' : 'MBA SoftHub Support:'}</span>
              <div className="flex items-center gap-2 font-bold">
                <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">+92 303 7700067</a>
                <a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline">support@mbasofthub.com</a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
