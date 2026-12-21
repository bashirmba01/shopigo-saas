/* NAV: path=/pin-login labelKey=pin.nav roles=public packs=all */
/* I18N: {
  "en": {
    "pin.nav": "Counter login",
    "pin.title": "Counter login",
    "pin.subtitle": "Enter your 4-digit PIN",
    "pin.back": "Back to full login",
    "pin.error": "Wrong PIN — try again",
    "pin.networkError": "Cannot reach the server. Check your connection.",
    "pin.clear": "Clear",
    "pin.delete": "Delete"
  },
  "ur": {
    "pin.nav": "کاؤنٹر لاگ اِن",
    "pin.title": "کاؤنٹر لاگ اِن",
    "pin.subtitle": "اپنا 4 ہندسوں کا پن درج کریں",
    "pin.back": "مکمل لاگ اِن پر واپس جائیں",
    "pin.error": "غلط پن — دوبارہ کوشش کریں",
    "pin.networkError": "سرور سے رابطہ نہیں ہو سکا۔ اپنا کنکشن چیک کریں۔",
    "pin.clear": "صاف کریں",
    "pin.delete": "مٹائیں"
  }
} */
import { useState } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { api, assetUrl, TOKEN_KEY, USER_KEY } from '../api';
import { useLang } from '../lang';
import { useAuth } from '../auth';
import { AlertInline, cx } from '../components/ui';
import { IconUser } from '../components/icons';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function PinLogin() {
  const { isAuthed } = useAuth();
  const { t, lang } = useLang();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [storeName] = useState(() => localStorage.getItem('shopigo_store_name') || '');
  const [storeLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  if (isAuthed) return <Navigate to="/" replace />;

  const press = (digit) => {
    if (busy || pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) submitPin(next);
  };

  const backspace = () => {
    if (busy) return;
    setError('');
    setPin((p) => p.slice(0, -1));
  };

  const clear = () => {
    if (busy) return;
    setError('');
    setPin('');
  };

  const submitPin = async (value) => {
    setBusy(true);
    try {
      // PIN lookup is tenant-scoped server-side; send the tenant this
      // device last signed in to (installer installs resolve their single
      // tenant without it).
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
      } catch {
        /* noop */
      }
      // Full reload so AuthProvider re-reads stored session.
      window.location.href = '/pos';
    } catch (err) {
      const msg = err?.message === 'NETWORK_ERROR' ? t('pin.networkError') : err?.status === 429 ? t('pin.rateLimited') : t('pin.error');
      setError(msg);
      setPin('');
      setShakeKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh grid place-items-center bg-bg text-ink px-4 py-10 relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 start-1/4 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="absolute -bottom-40 end-1/5 w-96 h-96 rounded-full bg-[#d4af37]/10 blur-3xl" />
      </div>
      <div className="w-full max-w-[380px] relative z-10">
        <div key={shakeKey} className={cx('glass-card rounded-3xl p-8', shakeKey > 0 && 'animate-shake')}>
          <div className="flex flex-col items-center text-center mb-6">
            {storeLogo ? (
              <img src={assetUrl(storeLogo)} alt="Store Logo" className="w-14 h-14 rounded-2xl object-cover mb-3 shadow-md ring-1 ring-emerald-500/30" />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white font-black text-xl flex items-center justify-center mb-3 shadow-md ring-1 ring-[#d4af37]/40">
                ⚡
              </div>
            )}
            <h1 className={cx('font-display text-xl font-bold text-ink', fontCls)}>
              {storeName || t('pin.title')}
            </h1>
            <p className={cx('text-xs text-muted mt-0.5', fontCls)}>{t('pin.subtitle')}</p>
          </div>

          {/* PIN dots */}
          <div className="flex justify-center gap-4 mb-6" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={cx(
                  'w-5 h-5 rounded-full border-2 transition-colors',
                  pin.length > i
                    ? 'bg-[#d4af37] border-[#d4af37]'
                    : 'border-slate-400 dark:border-white/40 bg-slate-900/5 dark:bg-white/5'
                )}
              />
            ))}
          </div>

          {error && (
            <div className="mb-4">
              <AlertInline>{error}</AlertInline>
            </div>
          )}

          {/* Numpad */}
          <div className="grid grid-cols-3 gap-3" dir="ltr">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                disabled={busy}
                className="h-[64px] rounded-[12px] text-2xl font-bold font-mono bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 hover:border-emerald-500/40 active:scale-95 transition disabled:opacity-50 cursor-pointer"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={clear}
              disabled={busy}
              className="h-[64px] rounded-[12px] text-sm font-bold bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50 cursor-pointer"
            >
              {t('pin.clear')}
            </button>
            <button
              type="button"
              onClick={() => press('0')}
              disabled={busy}
              className="h-[64px] rounded-[12px] text-2xl font-bold font-mono bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 hover:border-emerald-500/40 active:scale-95 transition disabled:opacity-50 cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={backspace}
              disabled={busy}
              aria-label={t('pin.delete')}
              className="h-[64px] rounded-[12px] bg-slate-900/5 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-ink hover:bg-slate-900/10 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50 grid place-items-center cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 5H8l-5 7 5 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
                <line x1="12" y1="9" x2="18" y2="15" />
                <line x1="18" y1="9" x2="12" y2="15" />
              </svg>
            </button>
          </div>

          {busy && (
            <div className="flex items-center justify-center gap-2 mt-5 text-sm text-accent-strong font-semibold">
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>
          )}

          <div className="mt-6 text-center">
            <Link
              to="/login"
              className={cx('text-sm font-semibold text-amber-700 dark:text-[#e3c565] hover:underline inline-block py-3.5 px-3 -my-2', fontCls)}
            >
              {t('pin.back')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
