import { useEffect, useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useTheme } from '../theme';
import { api, assetUrl, TOKEN_KEY, USER_KEY } from '../api';
import { classifySaasKey, getShopigoTenantDomain, SHOPIGO_GENERIC_DOMAIN, shopigoSaasService } from '../services/saasSubscriptionService';
import { RecoveryKeyGateOverlay } from '../components/RecoveryKeyGate';

const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const LANG_LABEL = { en: 'English', 'ur-roman': 'Roman Urdu', ur: 'اردو' };

function readLastUser() {
  try {
    const u = JSON.parse(localStorage.getItem('shopigo_last_user') || 'null');
    return u && u.username ? u : null;
  } catch {
    return null;
  }
}

export default function Login() {
  const { isAuthed, user, login } = useAuth();
  const { t, lang, cycleLang } = useLang();
  const { dark, setTheme } = useTheme();
  const navigate = useNavigate();
  const [mode, setModeState] = useState(() => { try { return sessionStorage.getItem('shopigo_login_mode') === 'pin' ? 'pin' : 'password'; } catch { return 'password'; } }); // 'password' | 'pin'
  const setMode = (m) => { setModeState(m); try { sessionStorage.setItem('shopigo_login_mode', m); } catch { /* noop */ } };
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [caps, setCaps] = useState(false);
  const [editionData, setEditionData] = useState(null);
  const [storeName, setStoreName] = useState(() => {
    try { getShopigoTenantDomain(); return localStorage.getItem('shopigo_store_name') || ''; } catch { return ''; }
  });
  const [storeLogo, setStoreLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');
  const [lastUser] = useState(readLastUser);
  const [pin, setPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryNewPwd, setRecoveryNewPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState(null);
  const [loginDomain, setLoginDomain] = useState('');
  const [showLoginDomain, setShowLoginDomain] = useState(false);
  const [recoveryDomain, setRecoveryDomain] = useState('');
  const [recoveryShop, setRecoveryShop] = useState(null);
  const [recoveryDomainUsed, setRecoveryDomainUsed] = useState('');

  const isUr = lang === 'ur';
  const fontCls = isUr ? 'font-urdu' : '';

  const doVerifyRecovery = async (val, domain) => {
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    const res = await shopigoSaasService.verifyRecoveryKey(val, { domain });
    setRecoveryBusy(false);
    setRecoveryVerified(res.verified);
    setRecoveryToken(res.recoveryToken || '');
    if (res.verified) {
      setRecoveryShop(null);
      setRecoveryDomainUsed(res.domain || domain || '');
      setRecoveryMsg({
        ok: true,
        text: res.shopName ? `Shop mil gayi: ${res.shopName} — ${res.message}` : res.message,
      });
    } else {
      // Recovery key without a usable domain: reveal the domain field.
      if (res.needsDomain && !recoveryDomain) {
        const cur = getShopigoTenantDomain();
        if (cur !== SHOPIGO_GENERIC_DOMAIN) setRecoveryDomain(cur);
      }
      setRecoveryMsg({ ok: false, text: res.message });
    }
  };

  const handleVerifyRecovery = async (e) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    // License key: identify the shop first and confirm it, so a correct
    // key on the wrong domain never reads as "key ghalat hai".
    if (classifySaasKey(val) === 'license' && !recoveryShop) {
      setRecoveryBusy(true);
      setRecoveryMsg(null);
      const found = await shopigoSaasService.resolveKey(val);
      setRecoveryBusy(false);
      if (found.found) {
        setRecoveryShop(found);
        return;
      }
      if (!found.offline) {
        setRecoveryMsg({ ok: false, text: found.message });
        return;
      }
      // Offline: server auto-detect on verify is the fallback.
    }
    await doVerifyRecovery(val, recoveryShop?.domain || recoveryDomain || undefined);
  };

  const handleSaveRecoveredPwd = async (e) => {
    e.preventDefault();
    const np = recoveryNewPwd.trim();
    if (!recoveryVerified || np.length < 4) {
      setRecoveryMsg({ ok: false, text: t('login.pwdShort') });
      return;
    }
    setRecoveryBusy(true);
    const up = await shopigoSaasService.updatePasswordWithRecovery({
      username: 'admin',
      newPassword: np,
      recoveryToken,
      domain: recoveryDomainUsed || undefined,
    });
    setRecoveryBusy(false);
    if (!up.ok) {
      setRecoveryMsg({ ok: false, text: up.message || 'Password tabdeel nahi ho saka — dobara koshish karein.' });
      return;
    }
    // The server confirmed the new password. The offline verifier is
    // provisioned on the next successful sign-in — plaintext passwords
    // are never stored locally.
    try { localStorage.removeItem('shopigo_admin_custom_pwd'); } catch { /* noop */ }
    const finishReset = () => {
      setUsername('admin');
      setPassword(np);
      setMode('password');
      setShowRecovery(false);
      setRecoveryToken('');
      setError('');
    };
    if (up.recoveryKey) {
      setPendingRecoveryKey({ key: up.recoveryKey, proceed: finishReset });
    } else {
      finishReset();
    }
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

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey.key}
        heading="Aap ki Nayi Recovery Key"
        proceedLabel="Login Par Jayein"
        onProceed={() => { const p = pendingRecoveryKey.proceed; setPendingRecoveryKey(null); p(); }}
      />
    );
  }

  if (isAuthed) {
    return <Navigate to={user?.role === 'order_booker' ? '/order-booker' : user?.role === 'distributor' ? '/distribution' : user?.role === 'cashier' ? '/pos' : '/'} replace />;
  }

  const goAfterLogin = (loggedUser) => {
    if (loggedUser?.role === 'order_booker') navigate('/order-booker', { replace: true });
    else if (loggedUser?.role === 'distributor') navigate('/distribution', { replace: true });
    else if (loggedUser?.role === 'cashier') navigate('/pos', { replace: true });
    else navigate('/', { replace: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const loggedUser = await login(username.trim(), password, showLoginDomain ? loginDomain.trim() : undefined);
      goAfterLogin(loggedUser);
    } catch (err) {
      if (err?.message === 'NETWORK_ERROR') setError(t('login.network'));
      else if (err?.needsDomain) {
        // Username+password match more than one shop: ask for the domain.
        setShowLoginDomain(true);
        setError(err.serverMessage || 'Ye username ek se zyada shop par hai — apni shop ka domain likhein, maslan merishop.mbasofthub.com');
      }
      else if (err?.status === 403 && err?.data?.suspended) setError(t('login.suspended'));
      // Server's Roman Urdu reason beats a generic "invalid" every time.
      else if (err?.serverMessage) setError(err.serverMessage);
      else if (err?.status === 429) setError(t('login.rateLimited'));
      else setError(t('login.invalid'));
      setShakeKey((k) => k + 1);
    } finally { setBusy(false); }
  };

  // Smart PIN login: server-verified 4-digit PIN, tenant-scoped (same
  // endpoint + rate limits as the standalone counter login page).
  const submitPin = async (value) => {
    setPinBusy(true);
    try {
      let tenantId = null;
      try { tenantId = localStorage.getItem('shopigo_tenant_id'); } catch { /* noop */ }
      const data = await api('/api/auth/pin-login', {
        method: 'POST',
        body: { pin: value, ...(tenantId ? { tenant_id: Number(tenantId) || tenantId } : {}) },
      });
      if (!data?.token) throw new Error('LOGIN_FAILED');
      try {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user || null));
        if (data.user?.tenant_id != null) localStorage.setItem('shopigo_tenant_id', String(data.user.tenant_id));
        if (data.user?.username) {
          localStorage.setItem('shopigo_last_user', JSON.stringify({
            username: data.user.username,
            name: data.user.name || data.user.username,
            role: data.user.role || '',
          }));
        }
      } catch { /* noop */ }
      window.location.href = data.user?.role === 'cashier' ? '/pos' : '/';
    } catch (err) {
      setPinError(err?.message === 'NETWORK_ERROR' ? t('pin.networkError') : err?.status === 429 ? t('pin.rateLimited') : t('pin.error'));
      setPin('');
      setShakeKey((k) => k + 1);
    } finally {
      setPinBusy(false);
    }
  };

  const pressPin = (digit) => {
    if (pinBusy || pin.length >= 4) return;
    setPinError('');
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) submitPin(next);
  };

  const trialShop = (() => {
    const qp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const customShop = qp?.get('shop') || sessionStorage.getItem('mba_shopigo_shop');
    const isTrialLink = qp?.get('trial') === '1' || sessionStorage.getItem('mba_shopigo_trial') === '1' || Boolean(customShop);
    return isTrialLink ? (customShop || storeName || 'Shoppigo Cloud Trial') : null;
  })();

  return (
    <div className="min-h-dvh w-full flex relative overflow-x-hidden bg-bg text-ink">
      {/* Awais art side panel (desktop) — dark wheat/grocery artwork with
          a glass brand card; hidden on small screens so the login card
          keeps the full width there. */}
      <div className="login-art-panel preserve-dark dark hidden lg:flex lg:w-[42%] xl:w-[46%] shrink-0 flex-col justify-end p-10">
        <div className="login-art-glass rounded-3xl p-6 max-w-md text-white shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center shadow-lg shadow-emerald-500/25 ring-1 ring-[#d4af37]/50 text-lg font-black shrink-0">
              ⚡
            </div>
            <div className="min-w-0">
              <div className={`text-lg font-extrabold tracking-tight truncate ${fontCls}`}>{storeName || 'Shopigo Enterprise POS'}</div>
              <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#e3c565]">MBA Software Hub</div>
            </div>
          </div>
          <p className={`mt-4 text-sm leading-relaxed text-emerald-50/90 ${fontCls}`}>{t('login.tagline')}</p>
          <div className="mt-5 space-y-3">
            {[
              [t('login.b1t'), t('login.b1d')],
              [t('login.b2t'), t('login.b2d')],
              [t('login.b3t'), t('login.b3d')],
            ].map(([title, desc]) => (
              <div key={title} className="flex items-start gap-3">
                <span className="mt-1.5 w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] shrink-0" />
                <div className="min-w-0">
                  <div className={`text-sm font-black ${fontCls}`}>{title}</div>
                  <div className={`text-xs text-slate-300 ${fontCls}`}>{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-w-0 flex items-center justify-center p-3 sm:p-4 relative">
      {/* Charcoal backdrop with emerald + gold glows (no heavy 3D — shop PCs) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-br from-[#0b0f0e] via-[#0e1713] to-[#0b0f0e]" />
        <div className="absolute -top-32 start-1/4 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="absolute -bottom-40 end-1/5 w-96 h-96 rounded-full bg-[#d4af37]/10 blur-3xl" />
      </div>

      {/* Trial Banner */}
      {editionData?.trial_active && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-r from-emerald-700 to-emerald-600 text-white text-xs font-bold py-2 px-4 text-center flex flex-wrap items-center justify-center gap-2 shadow-md">
          <span className={fontCls}>{t('login.trialActive')} ({editionData.trial_days_left} {t('login.daysLeft')})</span>
          <Link to="/editions" className="px-3 py-1.5 min-h-[32px] inline-flex items-center bg-white text-emerald-800 rounded-full font-black text-[11px] hover:bg-white/90 transition whitespace-nowrap">
            {t('login.trialBuy')}
          </Link>
        </div>
      )}

      {/* Single glass card */}
      <div key={shakeKey} className={`relative z-10 w-full max-w-md rounded-3xl glass-card p-5 sm:p-7 shadow-2xl ${shakeKey > 0 ? 'animate-shake' : ''}`}>
        {/* Theme & language */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={() => setTheme(dark ? 'light' : 'awais')}
            className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-900/5 dark:bg-white/5 hover:bg-slate-900/10 dark:hover:bg-white/10 border border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <span aria-hidden>{dark ? '☀️' : '🌙'}</span>
            <span className={fontCls}>{dark ? t('login.light') : t('login.dark')}</span>
          </button>
          <button
            type="button"
            onClick={cycleLang}
            className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-900/5 dark:bg-white/5 hover:bg-slate-900/10 dark:hover:bg-white/10 border border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            🌐 <span>{LANG_LABEL[lang] || 'English'}</span>
          </button>
        </div>

        {/* Remembered shop identity */}
        <div className="text-center space-y-2 mb-5">
          {storeLogo ? (
            <div className="w-16 h-16 mx-auto rounded-2xl overflow-hidden shadow-lg shadow-emerald-500/20 ring-1 ring-[#d4af37]/40 bg-slate-900/5 dark:bg-white/5 flex items-center justify-center p-1">
              <img src={assetUrl(storeLogo)} alt="Store Logo" className="w-full h-full object-contain rounded-xl" />
            </div>
          ) : (
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center shadow-lg shadow-emerald-500/25 ring-1 ring-[#d4af37]/40">
              <svg viewBox="0 0 24 24" className="w-7 h-7 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 9l1.5-5h15L21 9" /><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /><path d="M5 12v8h14v-8" />
              </svg>
            </div>
          )}
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink break-words">
            {storeName || 'Shopigo Enterprise POS'}
          </h1>
          <div className={`inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider ${fontCls}`}>
            {t('login.authorized')}
          </div>
          <h2 className={`text-base font-bold text-slate-700 dark:text-slate-200 ${fontCls}`}>{t('login.title')}</h2>
        </div>

        {trialShop && (
          <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-[#d4af37]/10 border border-[#d4af37]/35 text-xs flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-ink truncate">{trialShop}</div>
              <div className={`text-[10px] text-amber-700 dark:text-[#e3c565] mt-0.5 ${fontCls}`}>
                {isUr ? 'سائن اپ کے وقت بنایا گیا پاس ورڈ استعمال کریں · Settings میں بدل سکتے ہیں' : lang === 'ur-roman' ? 'Signup wala password use karein · Settings me badal sakte hain' : 'Use the password you set at signup · Change it in Settings'}
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#d4af37] text-slate-950 font-black text-[10px] shrink-0">30D ACTIVE</span>
          </div>
        )}

        {/* Mode tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-900/5 dark:bg-black/30 border border-slate-900/10 dark:border-white/10 mb-5" role="tablist">
          {[
            { id: 'password', label: t('login.passwordMode') },
            { id: 'pin', label: t('login.pinMode') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              onClick={() => { setMode(tab.id); setError(''); setPinError(''); setPin(''); }}
              className={`py-3 min-h-[44px] rounded-xl text-xs font-black tracking-wide transition-all cursor-pointer ${fontCls} ${
                mode === tab.id
                  ? 'bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-lg shadow-emerald-600/25'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === 'password' ? (
          <>
            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2" role="alert">
                <span className="leading-tight">{error}</span>
              </div>
            )}
            <form onSubmit={submit} className="space-y-4 text-xs">
              <div>
                <label htmlFor="login-username" className={`block text-slate-700 dark:text-slate-300 font-bold mb-1.5 ${fontCls}`}>{t('login.username')}</label>
                <input
                  id="login-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  placeholder={t('login.usernamePh')}
                  className="w-full py-3 px-3.5 rounded-xl bg-white dark:bg-black/30 border border-slate-300 dark:border-white/10 text-ink placeholder:text-muted font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className={`block text-slate-700 dark:text-slate-300 font-bold ${fontCls}`}>{t('login.password')}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecovery(true);
                      setRecoveryInput('');
                      setRecoveryVerified(false);
                      setRecoveryNewPwd('');
                      setRecoveryMsg(null);
                    }}
                    className={`text-[11px] font-bold text-amber-700 dark:text-[#e3c565] hover:underline cursor-pointer py-4 px-2 -my-3.5 ${fontCls}`}>
                  >
                    {t('login.forgot')}
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={(e) => setCaps(e.getModifierState && e.getModifierState('CapsLock'))}
                    autoComplete="current-password"
                    placeholder={t('login.passwordPh')}
                    className="w-full py-3 ps-3.5 pe-10 rounded-xl bg-white dark:bg-black/30 border border-slate-300 dark:border-white/10 text-ink placeholder:text-muted font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 end-0 pe-3 flex items-center text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
                {caps && <p className={`text-amber-700 dark:text-amber-400 text-[11px] mt-1 font-semibold ${fontCls}`}>{t('login.caps')}</p>}
              </div>
              {showLoginDomain && (
                <div>
                  <label htmlFor="login-domain" className={`block text-slate-700 dark:text-slate-300 font-bold mb-1.5 ${fontCls}`}>Shop ka Domain</label>
                  <input
                    id="login-domain"
                    type="text"
                    value={loginDomain}
                    onChange={(e) => setLoginDomain(e.target.value)}
                    autoComplete="off"
                    placeholder="merishop.mbasofthub.com"
                    className="w-full py-3 px-3.5 rounded-xl bg-white dark:bg-black/30 border border-amber-400/60 text-ink placeholder:text-muted font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                  />
                  <p className="text-[11px] text-muted mt-1">Apni shop ka domain likhein taake sahi shop khule.</p>
                </div>
              )}
              <button
                type="submit"
                disabled={busy || !username || !password || (showLoginDomain && !loginDomain.trim())}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-500 dark:disabled:from-slate-700 dark:disabled:to-slate-700 dark:disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed disabled:opacity-70 text-white font-black text-xs tracking-wider uppercase shadow-xl shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    <span className={fontCls}>{t('login.verifying')}</span>
                  </>
                ) : (
                  <span className={fontCls}>{t('login.signin')}</span>
                )}
              </button>
            </form>
          </>
        ) : (
          <div>
            {/* Remembered staff tile */}
            {lastUser && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 mb-4">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center text-sm font-black text-white shrink-0 ring-1 ring-[#d4af37]/40">
                  {(lastUser.name || lastUser.username).substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className={`text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 ${fontCls}`}>{t('login.welcomeBack')}</div>
                  <div className="text-sm font-black text-ink truncate">{lastUser.name || lastUser.username}</div>
                  {lastUser.role && <div className="text-[10px] text-muted uppercase tracking-wider font-mono">{lastUser.role}</div>}
                </div>
              </div>
            )}
            <p className={`text-center text-xs text-slate-600 dark:text-slate-300 mb-1 ${fontCls}`}>{t('login.pinHint')}</p>
            <p className={`text-center text-[11px] text-muted mb-4 ${fontCls}`}>{t('login.pinAuto')}</p>

            {/* PIN dots */}
            <div className="flex justify-center gap-4 mb-5" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`w-4 h-4 rounded-full border-2 transition-colors ${pin.length > i ? 'bg-[#d4af37] border-[#d4af37]' : 'border-slate-400 dark:border-white/40 bg-slate-900/5 dark:bg-white/5'}`}
                />
              ))}
            </div>

            {pinError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs text-center" role="alert">{pinError}</div>
            )}

            <div className="grid grid-cols-3 gap-2.5" dir="ltr">
              {PIN_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => pressPin(k)}
                  disabled={pinBusy}
                  className="h-[60px] rounded-xl text-2xl font-bold font-mono bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 hover:border-emerald-500/40 active:scale-95 transition disabled:opacity-50 cursor-pointer"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onClick={() => { setPin(''); setPinError(''); }}
                disabled={pinBusy}
                className={`h-[60px] rounded-xl text-sm font-bold bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50 cursor-pointer ${fontCls}`}>
              >
                {t('pin.clear')}
              </button>
              <button
                type="button"
                onClick={() => pressPin('0')}
                disabled={pinBusy}
                className="h-[60px] rounded-xl text-2xl font-bold font-mono bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 hover:border-emerald-500/40 active:scale-95 transition disabled:opacity-50 cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => { setPin((p) => p.slice(0, -1)); setPinError(''); }}
                disabled={pinBusy}
                aria-label={t('pin.delete')}
                className="h-[60px] rounded-xl bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50 grid place-items-center cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 5H8l-5 7 5 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
                  <line x1="12" y1="9" x2="18" y2="15" />
                  <line x1="18" y1="9" x2="12" y2="15" />
                </svg>
              </button>
            </div>

            {pinBusy && (
              <div className="flex items-center justify-center mt-4">
                <svg className="w-5 h-5 animate-spin text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                  <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </div>
            )}

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setMode('password')}
                className={`text-xs font-bold text-amber-700 dark:text-[#e3c565] hover:underline cursor-pointer ${fontCls}`}
              >
                {t('login.otherUser')}
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-white/10 text-center space-y-2">
          <div className="flex items-center justify-center gap-2 text-xs">
            <span className="font-extrabold text-ink">MBA SoftHub</span>
            <span className="text-slate-600">•</span>
            <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:text-emerald-300 font-black font-mono underline underline-offset-4 decoration-emerald-500/50 cursor-pointer inline-block py-4 px-1 -my-3.5">mbasofthub.com</a>
          </div>
          <div className="flex items-center justify-center flex-wrap gap-2 text-[10px] text-muted font-medium" dir="ltr">
            <span>WhatsApp: <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-mono font-bold hover:underline inline-block py-4 px-1 -my-3.5" dir="ltr">+92 303 7700067</a></span>
            <span>•</span>
            <span><a href="mailto:support@mbasofthub.com" className="text-emerald-700 dark:text-emerald-400 hover:underline inline-block py-4 px-1 -my-3.5" dir="ltr">support@mbasofthub.com</a></span>
          </div>
          <Link to="/editions" className={`inline-block text-[11px] font-bold text-slate-400 hover:text-amber-700 dark:hover:text-[#e3c565] transition-colors cursor-pointer py-4 px-2 -my-3.5 ${fontCls}`}>
            {t('login.editions')}
          </Link>
        </div>
      </div>
      </div>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl bg-surface border border-emerald-500/30 p-5 shadow-2xl space-y-3.5 text-xs text-ink">
            <div className="flex items-center justify-between border-b border-line pb-2.5">
              <h3 className={`font-black text-sm text-ink ${fontCls}`}>{t('login.recoveryTitle')}</h3>
              <button type="button" onClick={() => setShowRecovery(false)} className="px-2 py-1 rounded-lg text-muted hover:text-ink hover:bg-slate-900/5 dark:hover:bg-white/10 font-bold cursor-pointer" aria-label={t('common.close')}>×</button>
            </div>
            <p className={`text-[11px] text-muted leading-relaxed ${fontCls}`}>{t('login.recoveryHint')}</p>
            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <label htmlFor="recovery-key" className={`block font-bold text-slate-700 dark:text-slate-300 ${fontCls}`}>{t('login.recoveryKeyLabel')}</label>
                <input
                  id="recovery-key"
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={(e) => {
                    setRecoveryInput(e.target.value);
                    setRecoveryShop(null);
                    // Prefill the known shop domain for recovery keys.
                    if (classifySaasKey(e.target.value) === 'recovery' && !recoveryDomain) {
                      const cur = getShopigoTenantDomain();
                      if (cur !== SHOPIGO_GENERIC_DOMAIN) setRecoveryDomain(cur);
                    }
                  }}
                  placeholder="MBA-REC-... or MBA-SAAS-SHP-..."
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-ink placeholder:text-muted font-mono"
                />
                {classifySaasKey(recoveryInput) === 'license' && !recoveryShop && (
                  <p className="text-[11px] text-muted">License Key par domain likhne ki zaroorat nahi — shop key se khud pehchan li jayegi.</p>
                )}
                {classifySaasKey(recoveryInput) === 'recovery' && (
                  <div className="space-y-1.5">
                    <label htmlFor="recovery-domain" className="block font-bold text-slate-700 dark:text-slate-300">Shop ka Domain (lazmi)</label>
                    <input
                      id="recovery-domain"
                      type="text"
                      required
                      value={recoveryDomain}
                      onChange={(e) => setRecoveryDomain(e.target.value)}
                      placeholder="merishop.mbasofthub.com"
                      className="w-full bg-white dark:bg-black/40 border border-amber-400/60 rounded-xl px-3 py-2.5 text-ink placeholder:text-muted font-mono"
                    />
                    <p className="text-[11px] text-muted">Recovery Key ke liye apni shop ka domain lazmi hai. License Key (MBA-SAAS-) par domain ki zaroorat nahi hoti.</p>
                  </div>
                )}
                {recoveryShop && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 space-y-1" data-testid="recovery-resolved-shop">
                    <p className="font-black text-emerald-700 dark:text-emerald-300">Shop mil gayi: {recoveryShop.shopName || recoveryShop.domain}</p>
                    <p className="text-[11px] text-muted">Domain: <span className="font-mono font-bold">{recoveryShop.domain}</span> — aage barhein?</p>
                  </div>
                )}
                <button type="submit" disabled={recoveryBusy || !recoveryInput.trim() || (classifySaasKey(recoveryInput) === 'recovery' && !recoveryDomain.trim())} className={`w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400 disabled:cursor-not-allowed disabled:opacity-70 ${fontCls}`}>
                  {recoveryBusy ? t('login.verifying') : recoveryShop ? 'Han, Aage Barhein' : t('login.verifyContinue')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                  <span className={`text-slate-600 dark:text-slate-300 ${fontCls}`}>{t('login.adminId')}</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-300 text-sm">admin</strong>
                </div>
                <label htmlFor="recovery-new-pwd" className={`block font-bold text-slate-700 dark:text-slate-300 ${fontCls}`}>{t('login.newPwdLabel')}</label>
                <input
                  id="recovery-new-pwd"
                  type="password"
                  required
                  minLength={4}
                  value={recoveryNewPwd}
                  onChange={(e) => setRecoveryNewPwd(e.target.value)}
                  placeholder={t('login.newPwdPh')}
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-ink placeholder:text-muted font-mono"
                />
                <button type="submit" className={`w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer ${fontCls}`}>
                  {t('login.saveNewPwd')}
                </button>
              </form>
            )}
            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}
            <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
              <span className={fontCls}>{t('login.support')}</span>
              <div className="flex items-center gap-2 font-bold">
                <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-700 dark:text-emerald-400 hover:underline">+92 303 7700067</a>
                <a href="mailto:support@mbasofthub.com" className="text-emerald-700 dark:text-emerald-400 hover:underline">support@mbasofthub.com</a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
