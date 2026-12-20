/* NAV: path=/subscription-expired labelKey=sub.nav roles=public packs=all */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { billingApi, fmtDate } from '../api';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { renewOutcome, subscriptionCardState, subscriptionGateState } from '../utils/subscriptionRenew';
import { Button, Skeleton, Badge, Input, Field, Select, cx } from '../components/ui';
import { IconBell, IconCheck } from '../components/icons';

export default function SubscriptionExpired() {
  const { t, lang } = useLang();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [sub, setSub] = useState(null);
  const [months, setMonths] = useState(1);
  const [ref, setRef] = useState('');
  const [sending, setSending] = useState(false);
  const [sentOutcome, setSentOutcome] = useState(null);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // Exempt from the subscription gate so this page works when expired.
        const s = await billingApi.status();
        if (alive) setSub(s || {});
      } catch (err) {
        if (alive && err?.message !== 'UNAUTHORIZED' && err?.status !== 402) toast.error(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sendRequest = async () => {
    setSending(true);
    try {
      // Also gate-exempt: expired tenants must be able to file payment claims.
      const result = await billingApi.renewRequest(Number(months), ref.trim() || undefined);
      const kind = renewOutcome(result);
      setSentOutcome(kind);
      toast.success(t(
        kind === 'already-pending' ? 'sub.requestAlreadyPending'
          : kind === 'queued-auth' ? 'sub.requestQueuedAuth'
            : kind === 'queued-retry' ? 'sub.requestQueuedRetry'
              : kind === 'queued' ? 'sub.requestQueued'
                : 'sub.requestSent'
      ));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED' && err?.status !== 402) toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  const plan = sub?.plan_name || t('sub.freePlan');
  const expiry = sub?.expires_at || sub?.trial_ends_at || null;
  // Date-aware: a tenant can land here from a stale gate decision while
  // the subscription is actually fine (future expiry). Show the truth and
  // a way back in instead of a false "expired" verdict.
  const gateState = subscriptionGateState(subscriptionCardState(sub, null));
  const isGated = gateState.gated;

  const doLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-dvh grid place-items-center bg-[#F6F7F9] dark:bg-[#0d1117] px-4 py-10">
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
              {isGated ? t('sub.title') : t('sub.activeTitle')}
            </h1>
            <p className={cx('text-sm text-muted mt-2 mb-6', fontCls)}>
              {isGated ? t('sub.subtitle') : t('sub.activeHint')}
            </p>

            <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 divide-y divide-[#E5E7EB] dark:divide-white/10 text-start mb-6">
              <div className="flex items-center justify-between px-4 py-3">
                <span className={cx('text-sm text-muted', fontCls)}>{t('sub.plan')}</span>
                <Badge tone="accent">{plan}</Badge>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className={cx('text-sm text-muted', fontCls)}>
                  {isGated ? t('sub.expiredOn') : t('sub.validUntil')}
                </span>
                <span className={cx('text-sm font-bold text-[#111418] dark:text-gray-100', fontCls)}>
                  {expiry ? fmtDate(expiry) : '—'}
                </span>
              </div>
            </div>

            {!isGated ? (
              <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
                {t('sub.goDashboard')}
              </Button>
            ) : sentOutcome ? (
              <div className="flex items-start gap-2 p-3 rounded-[10px] bg-green-50 dark:bg-green-500/10 text-start">
                <IconCheck className="w-5 h-5 shrink-0 text-success mt-0.5" />
                <p className={cx('text-sm text-green-800 dark:text-green-300', fontCls)}>
                  {t(
                    sentOutcome === 'already-pending' ? 'sub.requestAlreadyPending'
                      : sentOutcome === 'queued-auth' ? 'sub.requestQueuedAuth'
                        : sentOutcome === 'queued-retry' ? 'sub.requestQueuedRetry'
                          : sentOutcome === 'queued' ? 'sub.requestQueued'
                            : 'sub.requestSent'
                  )}
                </p>
              </div>
            ) : (
              <div className="text-start space-y-4">
                <p className={cx('text-sm text-muted', fontCls)}>{t('sub.renewHint')}</p>
                <Field label={t('sub.months')}>
                  <Select value={months} onChange={(e) => setMonths(e.target.value)}>
                    {[1, 3, 6, 12].map((m) => (
                      <option key={m} value={m}>
                        {m} {t('sub.monthsUnit')}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('sub.paymentRef')} hint={t('sub.refHint')}>
                  <Input
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder={t('sub.refPh')}
                    dir="ltr"
                  />
                </Field>
                <Button className="w-full" onClick={sendRequest} disabled={sending}>
                  {sending ? t('sub.sending') : t('sub.requestRenewal')}
                </Button>
              </div>
            )}

            <div className="flex items-start gap-2 mt-6 p-3 rounded-[10px] bg-green-50 dark:bg-green-500/10 text-start">
              <IconCheck className="w-5 h-5 shrink-0 text-success mt-0.5" />
              <p className={cx('text-sm text-green-800 dark:text-green-300', fontCls)}>
                {t('sub.dataSafe')}
              </p>
            </div>

            {/* The session is never trapped on this screen: Settings
                (subscription card) stays reachable and Log out always
                works, expired or not. */}
            <div className="flex gap-3 mt-6">
              <Button variant="secondary" className="flex-1" onClick={() => navigate('/settings')}>
                {t('nav.settings')}
              </Button>
              <Button variant="secondary" className="flex-1" onClick={doLogout}>
                {t('common.logout')}
              </Button>
            </div>

            <p className={cx('text-sm text-muted mt-5', fontCls)}>
              {t('sub.support')}{' '}
              <span className="font-bold text-[#111418] dark:text-gray-100" dir="ltr">
                {t('sub.supportNumber')}
              </span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
