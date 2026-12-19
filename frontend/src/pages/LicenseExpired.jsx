/* NAV: path=/license-expired labelKey=lic.expiredTitle roles=public packs=all */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { licenseApi, fmtDate, GRACE_KEY } from '../api';
import { useLang } from '../lang';
import { Skeleton, Badge, cx } from '../components/ui';
import { IconBell, IconCheck } from '../components/icons';
import { ActivateLicenseForm } from './License';

const REASON_LABEL = {
  suspended: 'License suspended',
  expired: 'License expired',
  no_license: 'No license activated',
  device_limit: 'Device limit reached',
};

function Row({ label, children, fontCls }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <span className={cx('text-sm text-muted', fontCls)}>{label}</span>
      <span className={cx('text-sm font-bold text-[#111418] dark:text-gray-100 text-end', fontCls)}>
        {children}
      </span>
    </div>
  );
}

export default function LicenseExpired() {
  const { lang } = useLang();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      // The box may be logged out entirely (login itself was blocked) — try
      // the authed status, but fall back to the reason the api() client
      // stashed in sessionStorage when it hit the 403.
      try {
        const s = await licenseApi.status();
        if (alive && s && s.mode === 'installer') return setInfo(s);
      } catch {
        /* unauthenticated or unreachable — fall back below */
      }
      let reason = null;
      try {
        const raw = sessionStorage.getItem(GRACE_KEY + '_license');
        if (raw) reason = JSON.parse(raw).reason || null;
      } catch {
        /* noop */
      }
      if (alive) setInfo({ mode: 'installer', status: reason || 'no_license' });
    })()
      .catch(() => alive && setInfo({ mode: 'installer', status: 'no_license' }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen grid place-items-center bg-[#F6F7F9] dark:bg-[#0d1117] px-4 py-10">
      <div className="w-full max-w-[440px] text-center">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-16 w-16 rounded-full mx-auto" />
            <Skeleton className="h-8 w-2/3 mx-auto" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <div className="card p-8">
            <div className="w-16 h-16 rounded-full bg-amber-50 dark:bg-amber-500/10 grid place-items-center text-amber-600 dark:text-amber-400 mx-auto mb-4">
              <IconBell className="w-8 h-8" />
            </div>
            <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
              License expired — contact support
            </h1>
            <p className={cx('text-sm text-muted mt-2 mb-6', fontCls)}>
              This Shopigo box cannot sign anyone in until a valid license key is activated.
            </p>

            <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 divide-y divide-[#E5E7EB] dark:divide-white/10 text-start mb-6">
              <Row label="Reason" fontCls={fontCls}>
                <Badge tone="red">{REASON_LABEL[info?.status] || 'License issue'}</Badge>
              </Row>
              {info?.expires_at && (
                <Row label="Expired on" fontCls={fontCls}>
                  {fmtDate(info.expires_at)}
                </Row>
              )}
              {info?.grace_until && (
                <Row label="Grace until" fontCls={fontCls}>
                  {fmtDate(info.grace_until)}
                </Row>
              )}
            </div>

            <div className="text-start mb-6">
              {/* Public activate form: works even when no login is possible
                  (the blocked box refuses new logins). */}
              <ActivateLicenseForm />
            </div>

            <div className="mb-6 p-3 rounded-[10px] bg-slate-900 border border-cyan-500/30 text-start text-xs space-y-1">
              <div className="font-bold text-white flex items-center justify-between">
                <span className="text-cyan-400">⚡ MBA Software Support</span>
                <span className="text-[10px] text-emerald-400 font-mono">Helpline</span>
              </div>
              <p className="text-[11px] text-slate-400">Send your HWID via WhatsApp to get your official key:</p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a href="https://wa.me/923037700067" target="_blank" rel="noreferrer" className="text-emerald-400 font-bold hover:underline font-mono">
                  💬 +92 303 7700067
                </a>
                <a href="mailto:mbasofthub@gmail.com" className="text-cyan-400 font-bold hover:underline font-mono">
                  📧 mbasofthub@gmail.com
                </a>
              </div>
            </div>

            <Link
              to="/login"
              className="text-sm font-bold text-accent-dark dark:text-accent-strong hover:underline"
            >
              ← Back to login
            </Link>

            <div className="flex items-start gap-2 mt-6 p-3 rounded-[10px] bg-green-50 dark:bg-green-500/10 text-start">
              <IconCheck className="w-5 h-5 shrink-0 text-success mt-0.5" />
              <p className={cx('text-sm text-green-800 dark:text-green-300', fontCls)}>
                Your data is safe — a blocked license never deletes anything. It only stops new
                logins until a valid key is activated.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
