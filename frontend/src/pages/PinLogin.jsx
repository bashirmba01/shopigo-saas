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
      const data = await api('/api/auth/pin-login', { method: 'POST', body: { pin: value } });
      if (!data?.token) throw new Error('LOGIN_FAILED');
      try {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user || null));
      } catch {
        /* noop */
      }
      // Full reload so AuthProvider re-reads stored session.
      window.location.href = '/pos';
    } catch (err) {
      const msg = err?.message === 'NETWORK_ERROR' ? t('pin.networkError') : t('pin.error');
      setError(msg);
      setPin('');
      setShakeKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid place-items-center bg-[#F6F7F9] dark:bg-[#0d1117] px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div key={shakeKey} className={cx('card p-8', shakeKey > 0 && 'animate-shake')}>
          <div className="flex flex-col items-center text-center mb-6">
            {storeLogo ? (
              <img src={assetUrl(storeLogo)} alt="Store Logo" className="w-14 h-14 rounded-2xl object-cover mb-3 shadow-md ring-1 ring-emerald-500/30" />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-slate-950 font-black text-xl flex items-center justify-center mb-3 shadow-md">
                ⚡
              </div>
            )}
            <h1 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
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
                    ? 'bg-accent border-accent'
                    : 'border-[#D1D5DB] dark:border-white/25 bg-transparent'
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
                className="h-[64px] rounded-[12px] text-2xl font-bold font-mono bg-white dark:bg-white/5 border border-[#E5E7EB] dark:border-white/15 text-[#111418] dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={clear}
              disabled={busy}
              className="h-[64px] rounded-[12px] text-sm font-bold bg-white dark:bg-white/5 border border-[#E5E7EB] dark:border-white/15 text-muted hover:bg-gray-50 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50"
            >
              {t('pin.clear')}
            </button>
            <button
              type="button"
              onClick={() => press('0')}
              disabled={busy}
              className="h-[64px] rounded-[12px] text-2xl font-bold font-mono bg-white dark:bg-white/5 border border-[#E5E7EB] dark:border-white/15 text-[#111418] dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              onClick={backspace}
              disabled={busy}
              aria-label={t('pin.delete')}
              className="h-[64px] rounded-[12px] bg-white dark:bg-white/5 border border-[#E5E7EB] dark:border-white/15 text-[#111418] dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-white/10 active:scale-95 transition disabled:opacity-50 grid place-items-center"
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 5H8l-5 7 5 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
                <line x1="12" y1="9" x2="18" y2="15" />
                <line x1="18" y1="9" x2="12" y2="15" />
              </svg>
            </button>
          </div>

          {busy && (
            <div className="flex items-center justify-center gap-2 mt-5 text-sm text-accent font-semibold">
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>
          )}

          <div className="mt-6 text-center">
            <Link
              to="/login"
              className={cx('text-sm font-semibold text-accent hover:underline', fontCls)}
            >
              {t('pin.back')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
