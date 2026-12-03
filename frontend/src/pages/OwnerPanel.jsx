// Platform-owner console. Own minimal layout — intentionally NOT inside the
// tenant Shell/sidebar. Manages tenants, subscriptions and billing requests.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  ownerTenantsApi,
  ownerBillingApi,
  setOwnerToken,
  fmtRs,
  fmtDate,
} from '../api';
import {
  StatCard,
  Badge,
  Button,
  Modal,
  Input,
  Select,
  Field,
  ConfirmModal,
  EmptyState,
  Skeleton,
  cx,
} from '../components/ui';
import { IconCash, IconUser, IconBell, IconAlert, IconLogout } from '../components/icons';

function statusTone(s) {
  return s === 'active' ? 'green' : s === 'trial' ? 'accent' : s === 'suspended' ? 'red' : 'gray';
}

export default function OwnerPanel({ onLogout }) {
  const { t, lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [plans, setPlans] = useState([]);

  const [extendFor, setExtendFor] = useState(null);
  const [extendMonths, setExtendMonths] = useState(1);
  const [planFor, setPlanFor] = useState(null);
  const [planId, setPlanId] = useState('');
  const [suspendFor, setSuspendFor] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [s, tn, rq, pl] = await Promise.all([
        ownerTenantsApi.stats(),
        ownerTenantsApi.list(filter || undefined),
        ownerBillingApi.requests('pending'),
        ownerTenantsApi.plans(),
      ]);
      setStats(s);
      setTenants(tn || []);
      setRequests(rq || []);
      setPlans(pl || []);
    } catch (err) {
      if (err?.status === 401) {
        setOwnerToken(null);
        onLogout?.();
      } else {
        toast.error(err.message);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, toast, onLogout]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  const visibleTenants = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return tenants;
    return tenants.filter(
      (x) =>
        (x.business_name || '').toLowerCase().includes(needle) ||
        (x.business_type || '').toLowerCase().includes(needle)
    );
  }, [tenants, q]);

  const logout = () => {
    setOwnerToken(null);
    onLogout?.();
  };

  const doExtend = async () => {
    if (!extendFor) return;
    setBusy(true);
    try {
      await ownerTenantsApi.extend(extendFor.id, Number(extendMonths));
      toast.success(t('owner.extended'));
      setExtendFor(null);
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doChangePlan = async () => {
    if (!planFor || !planId) return;
    setBusy(true);
    try {
      await ownerTenantsApi.changePlan(planFor.id, Number(planId));
      toast.success(t('owner.planChanged'));
      setPlanFor(null);
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doSuspendToggle = async () => {
    if (!suspendFor) return;
    setBusy(true);
    try {
      if (suspendFor.status === 'suspended') await ownerTenantsApi.unsuspend(suspendFor.id);
      else await ownerTenantsApi.suspend(suspendFor.id);
      toast.success(t('owner.statusChanged'));
      setSuspendFor(null);
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doApprove = async (id) => {
    setBusy(true);
    try {
      await ownerBillingApi.approve(id);
      toast.success(t('owner.approved'));
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doReject = async (id) => {
    setBusy(true);
    try {
      await ownerBillingApi.reject(id);
      toast.success(t('owner.rejected'));
      refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0d1117]">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white dark:bg-[#151b22] border-b border-[#E5E7EB] dark:border-white/10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[10px] bg-[#0E9F6E] grid place-items-center text-white">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-4h6v4" />
              </svg>
            </div>
            <div>
              <p className={cx('font-extrabold text-[#111418] dark:text-gray-100 leading-tight', fontCls)}>
                {t('owner.title')}
              </p>
              <p className="text-xs text-muted">Shopigo · Platform console</p>
            </div>
          </div>
          <Button variant="secondary" onClick={logout} className="!py-2">
            <IconLogout className="w-4 h-4" />
            <span className={fontCls}>{t('common.logout')}</span>
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Stat cards */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[110px]" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title={t('owner.mrr')} value={stats?.mrr || 0} format={(v) => fmtRs(v)} sub={t('owner.mrrSub')} icon={<IconCash className="w-6 h-6" />} tone="accent" />
            <StatCard title={t('owner.trials')} value={stats?.activeTrials || 0} sub={t('owner.trialsSub')} icon={<IconUser className="w-6 h-6" />} tone="blue" />
            <StatCard title={t('owner.expiring')} value={stats?.expiringIn7Days || 0} sub={t('owner.expiringSub')} icon={<IconBell className="w-6 h-6" />} tone="amber" />
            <StatCard title={t('owner.suspended')} value={stats?.suspendedCount || 0} sub={t('owner.suspendedSub')} icon={<IconAlert className="w-6 h-6" />} tone="red" />
          </div>
        )}

        {/* Pending billing requests */}
        <section className="card p-5">
          <h2 className={cx('text-base font-extrabold text-[#111418] dark:text-gray-100 mb-4', fontCls)}>
            {t('owner.pendingRequests')}
            {requests.length > 0 && (
              <span className="ms-2 inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full bg-[#0E9F6E] text-white text-xs font-bold">
                {requests.length}
              </span>
            )}
          </h2>
          {loading ? (
            <Skeleton className="h-16" />
          ) : requests.length === 0 ? (
            <EmptyState title={t('owner.noRequests')} message={t('owner.noRequestsHint')} />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-white/10">
              {requests.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[180px]">
                    <p className="font-bold text-[#111418] dark:text-gray-100">{r.business_name}</p>
                    <p className="text-xs text-muted">
                      {r.months} {t('owner.months')} · {t('owner.ref')}: {r.ref || '—'} ·{' '}
                      {fmtDate(r.created_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button className="!py-1.5 !px-3 text-sm" onClick={() => doApprove(r.id)} disabled={busy}>
                      {t('owner.approve')}
                    </Button>
                    <Button variant="secondary" className="!py-1.5 !px-3 text-sm" onClick={() => doReject(r.id)} disabled={busy}>
                      {t('owner.reject')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Tenants */}
        <section className="card p-5">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <h2 className={cx('text-base font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
              {t('owner.tenants')}
            </h2>
            <div className="ms-auto flex gap-2">
              <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="!w-auto">
                <option value="">{t('common.all')}</option>
                <option value="trial">{t('owner.stTrial')}</option>
                <option value="active">{t('owner.stActive')}</option>
                <option value="suspended">{t('owner.stSuspended')}</option>
              </Select>
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('common.search')}
                className="!w-44"
              />
            </div>
          </div>

          {loading ? (
            <Skeleton className="h-48" />
          ) : visibleTenants.length === 0 ? (
            <EmptyState title={t('owner.noTenants')} message={t('owner.noTenantsHint')} />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="text-start text-xs text-muted border-b border-[#E5E7EB] dark:border-white/10">
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.name')}</th>
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.pack')}</th>
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.plan')}</th>
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.status')}</th>
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.expires')}</th>
                    <th className="text-start font-semibold py-2 pe-3">{t('owner.usersBranches')}</th>
                    <th className="text-start font-semibold py-2">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                  {visibleTenants.map((x) => (
                    <tr key={x.id}>
                      <td className="py-3 pe-3">
                        <p className="font-bold text-[#111418] dark:text-gray-100">{x.business_name}</p>
                        <p className="text-xs text-muted">{x.business_type || '—'}</p>
                      </td>
                      <td className="py-3 pe-3 text-muted">{x.pack || '—'}</td>
                      <td className="py-3 pe-3">
                        <Badge tone="accent">{x.plan_name || '—'}</Badge>
                      </td>
                      <td className="py-3 pe-3">
                        <Badge tone={statusTone(x.status)}>{t(`owner.st${x.status[0].toUpperCase()}${x.status.slice(1)}`)}</Badge>
                      </td>
                      <td className="py-3 pe-3 font-mono text-xs">{x.expires_at ? fmtDate(x.expires_at) : '—'}</td>
                      <td className="py-3 pe-3 text-muted font-mono text-xs">
                        {x.user_count}/{x.branch_count}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            variant="secondary"
                            className="!py-1 !px-2.5 text-xs"
                            onClick={() => setSuspendFor(x)}
                            disabled={busy}
                          >
                            {x.status === 'suspended' ? t('owner.unsuspend') : t('owner.suspend')}
                          </Button>
                          <Button
                            variant="secondary"
                            className="!py-1 !px-2.5 text-xs"
                            onClick={() => {
                              setExtendFor(x);
                              setExtendMonths(1);
                            }}
                            disabled={busy}
                          >
                            {t('owner.extend')}
                          </Button>
                          <Button
                            variant="secondary"
                            className="!py-1 !px-2.5 text-xs"
                            onClick={() => {
                              setPlanFor(x);
                              setPlanId(String(plans.find((p) => p.name === x.plan_name)?.id || ''));
                            }}
                            disabled={busy}
                          >
                            {t('owner.changePlan')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Extend modal */}
      <Modal
        open={!!extendFor}
        onClose={() => setExtendFor(null)}
        title={t('owner.extendTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setExtendFor(null)} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button onClick={doExtend} disabled={busy}>
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted mb-4">
          {extendFor?.business_name} — {t('owner.extendHint')}
        </p>
        <Field label={t('owner.months')}>
          <Input
            type="number"
            min={1}
            max={36}
            value={extendMonths}
            onChange={(e) => setExtendMonths(e.target.value)}
          />
        </Field>
      </Modal>

      {/* Change plan modal */}
      <Modal
        open={!!planFor}
        onClose={() => setPlanFor(null)}
        title={t('owner.changePlanTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPlanFor(null)} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button onClick={doChangePlan} disabled={busy || !planId}>
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted mb-4">
          {planFor?.business_name} — {t('owner.changePlanHint')}
        </p>
        <Field label={t('owner.plan')}>
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">{t('owner.choosePlan')}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {fmtRs(p.price_monthly)}/mo
              </option>
            ))}
          </Select>
        </Field>
      </Modal>

      {/* Suspend confirm */}
      <ConfirmModal
        open={!!suspendFor}
        title={suspendFor?.status === 'suspended' ? t('owner.unsuspendTitle') : t('owner.suspendTitle')}
        message={
          suspendFor?.status === 'suspended'
            ? t('owner.unsuspendMsg')
            : t('owner.suspendMsg')
        }
        confirmLabel={suspendFor?.status === 'suspended' ? t('owner.unsuspend') : t('owner.suspend')}
        danger={suspendFor?.status !== 'suspended'}
        onConfirm={doSuspendToggle}
        onClose={() => setSuspendFor(null)}
        busy={busy}
      />
    </div>
  );
}
