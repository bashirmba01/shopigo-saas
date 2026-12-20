/* NAV: path=/license labelKey=lic.title roles=admin,manager packs=all */
import { useEffect, useState } from 'react';
import { licenseApi, fmtDate } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { Button, Input, Field, Badge, Skeleton, cx } from '../components/ui';

const DEVICE_KEY = 'shopigo_device_id';

// Stable per-browser device id, used to enforce the license's device cap.
export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'unknown-device';
  }
}

const STATUS_TONE = { active: 'green', grace: 'amber', expired: 'red', suspended: 'red', no_license: 'red', inactive: 'red' };
const STATUS_LABEL = {
  active: 'Active',
  grace: 'Grace period',
  expired: 'Expired',
  suspended: 'Suspended',
  no_license: 'No license',
  inactive: 'Inactive',
};

// Effective license state: prefer the backend-computed `state`; fall
// back to deriving it from expires_at/grace_until so a past-grace
// license never renders as "Active".
export function licenseUiState(info, nowMs = Date.now()) {
  if (!info) return 'no_license';
  if (info.state) return info.state;
  if (info.status === 'suspended') return 'suspended';
  if (info.status === 'no_license' || !info.status) return 'no_license';
  const exp = info.expires_at ? new Date(info.expires_at).getTime() : NaN;
  const grace = info.grace_until ? new Date(info.grace_until).getTime() : NaN;
  if (!Number.isNaN(grace) && nowMs > grace) return 'expired';
  if (!Number.isNaN(exp) && nowMs > exp) return 'grace';
  return info.status;
}

function Row({ label, children, fontCls }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <span className={cx('text-sm text-muted', fontCls)}>{label}</span>
      <span className={cx('text-sm font-bold text-[#111418] dark:text-gray-100 text-end', fontCls)}>
        {children}
      </span>
    </div>
  );
}

export function ActivateLicenseForm({ onActivated }) {
  const { lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const [key, setKey] = useState('');
  const [activating, setActivating] = useState(false);

  const activate = async () => {
    if (!key.trim()) return;
    setActivating(true);
    try {
      const r = await licenseApi.activate(key.trim(), getDeviceId());
      setKey('');
      toast.success(
        r?.in_grace ? 'License activated (inside grace period)' : 'License activated'
      );
      if (onActivated) onActivated(r);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActivating(false);
    }
  };

  return (
    <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 p-4 space-y-3">
      <h3 className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>
        Activate license
      </h3>
      <Field label="License key">
        <Input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="MBA2.… (paste your license key)"
          className="font-mono uppercase font-bold"
          dir="ltr"
        />
      </Field>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted">
        <p>
          This device HWID: <span dir="ltr" className="font-mono font-bold text-amber-500">{getDeviceId().replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}</span>
        </p>
        <a
          href="https://wa.me/923037700067"
          target="_blank"
          rel="noreferrer"
          className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
        >
          💬 WhatsApp: +92 303 7700067
        </a>
      </div>
      <Button onClick={activate} disabled={activating || !key.trim()} className="w-full sm:w-auto">
        {activating ? 'Activating…' : 'Activate'}
      </Button>
    </div>
  );
}

export function LicenseCard() {
  const { lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const s = await licenseApi.status();
      setInfo(s || {});
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (info && info.mode === 'saas') {
    return (
      <p className={cx('text-sm text-muted', fontCls)}>
        SaaS mode — billing handled by subscription. License keys are only used on on-premise
        installer boxes (MODE=installer).
      </p>
    );
  }

  const uiState = licenseUiState(info);
  const tone = STATUS_TONE[uiState] || 'gray';
  const inGrace = uiState === 'grace';
  const pastGrace = uiState === 'expired';

  return (
    <div className="space-y-5">
      <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 divide-y divide-[#E5E7EB] dark:divide-white/10">
        <Row label="Mode" fontCls={fontCls}>
          Installer
        </Row>
        <Row label="License key" fontCls={fontCls}>
          <span dir="ltr">{info?.key_masked || '—'}</span>
        </Row>
        <Row label="Status" fontCls={fontCls}>
          <Badge tone={tone}>{STATUS_LABEL[uiState] || uiState || '—'}</Badge>
        </Row>
        <Row label="Expires" fontCls={fontCls}>
          {info?.expires_at ? fmtDate(info.expires_at) : '—'}
        </Row>
        <Row label="Grace until" fontCls={fontCls}>
          {info?.grace_until ? fmtDate(info.grace_until) : '—'}
        </Row>
        <Row label="Devices" fontCls={fontCls}>
          {info?.devices_used ?? 0} / {info?.max_devices ?? '—'}
        </Row>
        <Row label="Last check" fontCls={fontCls}>
          {info?.last_check_at ? fmtDate(info.last_check_at) : '—'}
        </Row>
      </div>

      {inGrace && (
        <p className={cx('text-sm text-amber-700 dark:text-amber-300', fontCls)}>
          Your license has expired but you are inside the 7-day grace period. Renew or activate a
          new key before it ends.
        </p>
      )}

      {pastGrace && (
        <p className={cx('text-sm text-rose-600 dark:text-rose-400', fontCls)}>
          Your license and its 7-day grace period have ended — logins are blocked. Your data is
          safe and untouched; activate a renewed key to continue.
        </p>
      )}

      {uiState === 'suspended' && (
        <p className={cx('text-sm text-rose-600 dark:text-rose-400', fontCls)}>
          This license is suspended — logins are blocked, but all data is kept. Contact support
          to reactivate.
        </p>
      )}

      <ActivateLicenseForm onActivated={load} />
    </div>
  );
}

export default function License() {
  const { lang } = useLang();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  return (
    <div className="max-w-[560px] mx-auto">
      <h1 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100 mb-4', fontCls)}>
        License
      </h1>
      <div className="card p-6">
        <LicenseCard />
      </div>
    </div>
  );
}
