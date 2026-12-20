/* NAV: path=/expiry labelKey=nav.expiry roles=admin,manager packs=grocery */
/* I18N: {"en": {"nav.expiry": "Expiry", "expiry.title": "Expiry dashboard", "expiry.expired": "Expired", "expiry.within30": "Expiring ≤ 30 days", "expiry.within90": "Expiring ≤ 90 days", "expiry.product": "Product", "expiry.batch": "Batch", "expiry.expiry": "Expiry", "expiry.qty": "Qty", "expiry.value": "Value", "expiry.writeOff": "Write off", "expiry.confirmWriteOffTitle": "Write off this batch?", "expiry.confirmWriteOff": "The batch quantity will be set to zero. This cannot be undone.", "expiry.writtenOff": "Batch written off", "expiry.discountPush": "Discount & push", "expiry.discountPct": "Discount %", "expiry.newRate": "New sale rate", "expiry.apply": "Apply discount", "expiry.discounted": "Discount applied", "expiry.expiredValue": "Expired stock value", "expiry.soonValue": "≤ 30 days value", "expiry.expiringBatches": "Batches expiring (90d)", "expiry.blocked": "Hard-blocked from sale", "expiry.onlyManager": "Only a manager or admin can write off stock.", "expiry.empty": "Nothing expiring", "expiry.emptyHint": "No batches expiring in the next 90 days.", "expiry.enablePack": "Grocery pack is not enabled. Enable it in Settings → Pack.", "expiry.daysLeft": "days left", "expiry.overdue": "days overdue"}, "ur": {"nav.expiry": "ایکسپائری", "expiry.title": "ایکسپائری ڈیش بورڈ", "expiry.expired": "میعاد ختم شدہ", "expiry.within30": "≤ 30 دن میں ختم ہونے والا", "expiry.within90": "≤ 90 دن میں ختم ہونے والا", "expiry.product": "پروڈکٹ", "expiry.batch": "بیچ", "expiry.expiry": "میعاد", "expiry.qty": "مقدار", "expiry.value": "مالیت", "expiry.writeOff": "رائٹ آف", "expiry.confirmWriteOffTitle": "اس بیچ کو رائٹ آف کریں؟", "expiry.confirmWriteOff": "اس بیچ کی مقدار صفر کر دی جائے گی۔ یہ عمل واپس نہیں ہوگا۔", "expiry.writtenOff": "بیچ رائٹ آف کر دیا گیا", "expiry.discountPush": "رعایت اور فروغ", "expiry.discountPct": "رعایت %", "expiry.newRate": "نئی قیمتِ فروخت", "expiry.apply": "رعایت لگائیں", "expiry.discounted": "رعایت لگا دی گئی", "expiry.expiredValue": "ختم شدہ اسٹاک کی مالیت", "expiry.soonValue": "≤ 30 دن کی مالیت", "expiry.expiringBatches": "ختم ہونے والے بیچز (90 دن)", "expiry.blocked": "فروخت سے سختی سے بلاک", "expiry.onlyManager": "صرف مینیجر یا ایڈمن اسٹاک رائٹ آف کر سکتا ہے۔", "expiry.empty": "کچھ ختم نہیں ہو رہا", "expiry.emptyHint": "اگلے 90 دنوں میں کوئی بیچ ختم نہیں ہو رہا۔", "expiry.enablePack": "گروسری پیک فعال نہیں ہے۔ سیٹنگز → پیک میں اسے فعال کریں۔", "expiry.daysLeft": "دن باقی", "expiry.overdue": "دن زائد المیعاد"}} */

import { useEffect, useMemo, useState } from 'react';
import { api, settingsApi, fmtRs, fmtDate } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { useAuth } from '../auth';
import {
  Button, Input, Field, Modal, ConfirmModal, Skeleton, EmptyState, Badge, StatCard, AlertInline, cx,
} from '../components/ui';
import { IconAlert, IconCheck, IconTag, IconClock } from '../components/icons';
import { EXPIRY_ENABLED_PACKS, normalizeShopigoPack } from '../utils/packFilter';

const DAY = 86400000;

function daysUntil(expiry) {
  return Math.ceil((new Date(expiry).getTime() - Date.now()) / DAY);
}

function normRow(r) {
  const rate = Number(r.purchase_rate ?? r.rate ?? r.sale_rate) || 0;
  const qty = Number(r.qty) || 0;
  return {
    id: r.id,
    product_id: r.product_id,
    product_name: r.product_name || r.name || '-',
    batch_no: r.batch_no || r.batch || '-',
    expiry: r.expiry_date || r.expiry || null,
    qty,
    rate,
    value: qty * rate,
  };
}

export default function Expiry() {
  const { t, lang } = useLang();
  const toast = useToast();
  const { user } = useAuth();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const [pack, setPack] = useState(undefined);
  const [daysWindow, setDaysWindow] = useState(365);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [writeOff, setWriteOff] = useState(null);
  const [discountFor, setDiscountFor] = useState(null);
  const [discountPct, setDiscountPct] = useState(20);
  const [busy, setBusy] = useState(false);

  const canWriteOff = !user?.role || ['admin', 'manager'].includes(user.role);

  const load = async (targetDays = daysWindow) => {
    try {
      const data = await api(`/api/batches/expiry?days=${targetDays}`);
      const list = Array.isArray(data) ? data : data?.data || [];
      setRows(list.map(normRow).filter((r) => r.expiry));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  useEffect(() => {
    let alive = true;
    const syncAndLoad = async () => {
      try {
        const s = await settingsApi.get().catch(() => null);
        const storedPack = typeof window !== 'undefined' ? localStorage.getItem('shopigo_active_pack') : null;
        const resolvedPack = normalizeShopigoPack(storedPack || s?.business_pack || 'grocery');
        const initDays = resolvedPack === 'cosmetics' ? 365 : 180;
        if (alive) {
          setPack(resolvedPack);
          setDaysWindow(initDays);
          await load(initDays);
        }
      } finally {
        if (alive) setLoading(false);
      }
    };
    syncAndLoad();
    window.addEventListener('shopigo_pack_changed', syncAndLoad);
    return () => {
      alive = false;
      window.removeEventListener('shopigo_pack_changed', syncAndLoad);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buckets = useMemo(() => {
    const expired = [], w30 = [], w90 = [];
    rows.forEach((r) => {
      const d = daysUntil(r.expiry);
      if (d < 0) expired.push({ ...r, days: d });
      else if (d <= 30) w30.push({ ...r, days: d });
      else w90.push({ ...r, days: d });
    });
    const sort = (a, b) => a.days - b.days;
    return { expired: expired.sort(sort), w30: w30.sort(sort), w90: w90.sort(sort) };
  }, [rows]);

  const openDiscount = async (r) => {
    let saleRate = null;
    try {
      const p = await api(`/api/products/${r.product_id}`).catch(() => null);
      saleRate = Number(p?.sale_rate) || null;
    } catch {
      /* ignore */
    }
    setDiscountFor({ ...r, currentRate: saleRate ?? r.rate });
    setDiscountPct(20);
  };
  const doWriteOff = async () => {
    if (!writeOff || busy) return;
    setBusy(true);
    try {
      await api(`/api/batches/${writeOff.id}`, { method: 'PUT', body: { qty: 0 } });
      toast.success(t('expiry.writtenOff'));
      setWriteOff(null);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const applyDiscount = async () => {
    if (!discountFor || busy) return;
    const pct = Math.min(90, Math.max(0, Number(discountPct) || 0));
    const newRate = Math.round((Number(discountFor.currentRate) || 0) * (1 - pct / 100));
    setBusy(true);
    try {
      await api(`/api/products/${discountFor.product_id}`, { method: 'PUT', body: { sale_rate: newRate } });
      toast.success(t('expiry.discounted'));
      setDiscountFor(null);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (pack === undefined || loading) {
    return (
      <div className="space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (!EXPIRY_ENABLED_PACKS.includes(pack) && pack !== 'all') {
    return (
      <EmptyState
        icon={<IconAlert className="w-7 h-7" />}
        title={t('expiry.title')}
        message={lang === 'ur'
          ? 'ایکسپائری ٹریکنگ گروسری، کاسمیٹکس اور ڈسٹری بیوشن موڈز کے لیے دستیاب ہے۔'
          : 'Expiry tracking is available in Grocery, Cosmetics, FMCG Distribution, and All-in-One modes.'}
        actionLabel={t('nav.settings')}
        actionTo="/settings"
      />
    );
  }

  const sum = (list) => list.reduce((s, r) => s + r.value, 0);

  const BucketTable = ({ list, tone, action }) => (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="text-start text-xs uppercase tracking-wide text-muted border-b border-line dark:border-white/10">
              <th className="text-start font-semibold px-4 py-3">{t('expiry.product')}</th>
              <th className="text-start font-semibold px-4 py-3">{t('expiry.batch')}</th>
              <th className="text-start font-semibold px-4 py-3">{t('expiry.expiry')}</th>
              <th className="text-end font-semibold px-4 py-3">{t('expiry.qty')}</th>
              <th className="text-end font-semibold px-4 py-3">{t('expiry.value')}</th>
              <th className="text-end font-semibold px-4 py-3">{t('common.actions') || 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className="border-b border-line/60 dark:border-white/5 last:border-0 hover:bg-gray-50/60 dark:hover:bg-white/[0.03]">
                <td className="px-4 py-2.5 font-bold">{r.product_name}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{r.batch_no}</td>
                <td className="px-4 py-2.5">
                  <span className="font-mono">{fmtDate(r.expiry)}</span>
                  <Badge tone={tone} className="ms-2">
                    {r.days < 0
                      ? `${Math.abs(r.days)} ${t('expiry.overdue')}`
                      : `${r.days} ${t('expiry.daysLeft')}`}
                  </Badge>
                </td>
                <td className="px-4 py-2.5 text-end font-mono">{r.qty}</td>
                <td className="px-4 py-2.5 text-end font-mono font-bold">{fmtRs(r.value)}</td>
                <td className="px-4 py-2.5 text-end">{action(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
          {t('expiry.title')}
        </h1>
        <div className="flex items-center gap-1.5 bg-white dark:bg-white/5 p-1 rounded-xl border border-line dark:border-white/10 text-xs font-bold">
          {[90, 180, 365].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => { setDaysWindow(d); load(d); }}
              className={cx(
                'px-3 py-2.5 min-h-[40px] rounded-lg transition cursor-pointer',
                daysWindow === d ? 'bg-accent text-white shadow-sm' : 'text-muted hover:text-gray-900 dark:hover:text-white'
              )}
            >
              {d === 365 ? '1 Year (365d)' : `${d} Days`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard
          title={t('expiry.expiredValue')}
          value={sum(buckets.expired)}
          format={(v) => fmtRs(v)}
          sub={`${buckets.expired.length} batches · ${t('expiry.blocked')}`}
          tone="red"
          icon={<IconAlert className="w-6 h-6" />}
        />
        <StatCard
          title={t('expiry.soonValue')}
          value={sum(buckets.w30)}
          format={(v) => fmtRs(v)}
          sub={`${buckets.w30.length} batches`}
          tone="amber"
          icon={<IconClock className="w-6 h-6" />}
        />
        <StatCard
          title={`Expiring (≤ ${daysWindow}d)`}
          value={rows.length}
          sub={fmtRs(sum(rows))}
          icon={<IconTag className="w-6 h-6" />}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<IconCheck className="w-7 h-7" />}
          title={t('expiry.empty')}
          message={`No batches expiring in the next ${daysWindow} days.`}
          actionLabel={t('prod.title')}
          actionTo="/products"
        />
      ) : (
        <>
          {buckets.expired.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-3">
                <h2 className={cx('text-lg font-bold text-red-600 dark:text-red-400', fontCls)}>
                  {t('expiry.expired')} ({buckets.expired.length})
                </h2>
              </div>
              <AlertInline>{t('expiry.blocked')}</AlertInline>
              <BucketTable
                list={buckets.expired}
                tone="red"
                action={(r) => (
                  canWriteOff ? (
                    <Button variant="danger" className="!min-h-[36px] !px-3 !text-sm" onClick={() => setWriteOff(r)}>
                      {t('expiry.writeOff')}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted">{t('expiry.onlyManager')}</span>
                  )
                )}
              />
            </section>
          )}

          {buckets.w30.length > 0 && (
            <section className="space-y-3">
              <h2 className={cx('text-lg font-bold text-amber-600 dark:text-amber-400', fontCls)}>
                {t('expiry.within30')} ({buckets.w30.length})
              </h2>
              <BucketTable
                list={buckets.w30}
                tone="amber"
                action={(r) => (
                  <Button variant="secondary" className="!min-h-[36px] !px-3 !text-sm" onClick={() => openDiscount(r)}>
                    <IconTag className="w-4 h-4" /> {t('expiry.discountPush')}
                  </Button>
                )}
              />
            </section>
          )}

          {buckets.w90.length > 0 && (
            <section className="space-y-3">
              <h2 className={cx('text-lg font-bold text-gray-600 dark:text-gray-300', fontCls)}>
                {lang === 'ur'
                  ? `${daysWindow} دن کے اندر میعاد ختم (${buckets.w90.length})`
                  : `Expiring ≤ ${daysWindow} days (${buckets.w90.length})`}
              </h2>
              <BucketTable
                list={buckets.w90}
                tone="gray"
                action={() => <span className="text-xs text-muted">—</span>}
              />
            </section>
          )}
        </>
      )}

      {/* ===== Write-off confirm ===== */}
      <ConfirmModal
        open={!!writeOff}
        title={t('expiry.confirmWriteOffTitle')}
        message={`${t('expiry.confirmWriteOff')} (${writeOff?.product_name} · ${writeOff?.batch_no})`}
        confirmLabel={t('expiry.writeOff')}
        danger
        busy={busy}
        onClose={() => setWriteOff(null)}
        onConfirm={doWriteOff}
      />

      {/* ===== Discount & push modal ===== */}
      <Modal open={!!discountFor} onClose={() => setDiscountFor(null)} title={t('expiry.discountPush')}>
        {discountFor && (
          <div className="space-y-4">
            <div className="text-sm">
              <span className="font-bold">{discountFor.product_name}</span>
              <span className="text-muted"> · {discountFor.batch_no} · {discountFor.qty} pcs</span>
            </div>
            <Field label={t('expiry.discountPct')} hint={`${t('expiry.product')}: ${fmtRs(Number(discountFor.currentRate) || 0)}`}>
              <Input
                type="number" min="0" max="90" value={discountPct}
                onChange={(e) => setDiscountPct(e.target.value)}
                className="font-mono text-xl font-bold text-end"
              />
            </Field>
            <div className="flex justify-between items-center text-lg">
              <span className="font-semibold text-muted">{t('expiry.newRate')}</span>
              <span className="font-mono font-extrabold text-accent-dark dark:text-accent-strong">
                {fmtRs(Math.round((Number(discountFor.currentRate) || 0) * (1 - (Math.min(90, Math.max(0, Number(discountPct) || 0))) / 100)))}
              </span>
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setDiscountFor(null)}>{t('common.cancel') || 'Cancel'}</Button>
              <Button onClick={applyDiscount} disabled={busy}>{busy ? '…' : t('expiry.apply')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
