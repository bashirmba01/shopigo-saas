/* NAV: path=/appointments labelKey=nav.appt roles=admin,manager,cashier packs=services */
/* I18N: {"en": {"nav.appt": "Appointments", "appt.title": "Appointments", "appt.day": "Day", "appt.week": "Week", "appt.new": "New appointment", "appt.date": "Date", "appt.time": "Time", "appt.service": "Service", "appt.serviceName": "Service name", "appt.price": "Price", "appt.duration": "Duration (min)", "appt.staff": "Staff", "appt.selectStaff": "Select staff…", "appt.customer": "Customer name", "appt.phone": "Phone", "appt.commissionPct": "Commission %", "appt.commission": "Staff commission", "appt.booked": "Booked", "appt.done": "Done", "appt.cancelled": "Cancelled", "appt.markDone": "Mark done", "appt.cancel": "Cancel", "appt.saved": "Appointment saved", "appt.walkins": "Walk-in tokens", "appt.addWalkin": "Quick add walk-in", "appt.empty": "No appointments", "appt.emptyHint": "Book the first appointment of the day.", "appt.enablePack": "Services pack is not enabled. Enable it in Settings → Pack.", "appt.today": "Today", "appt.noStaff": "No staff found", "appt.walkin": "Walk-in", "appt.freeSlot": "Free", "appt.min": "min"}, "ur": {"nav.appt": "اپائنٹمنٹس", "appt.title": "اپائنٹمنٹس", "appt.day": "دن", "appt.week": "ہفتہ", "appt.new": "نئی اپائنٹمنٹ", "appt.date": "تاریخ", "appt.time": "وقت", "appt.service": "سروس", "appt.serviceName": "سروس کا نام", "appt.price": "قیمت", "appt.duration": "دورانیہ (منٹ)", "appt.staff": "عملہ", "appt.selectStaff": "عملہ منتخب کریں…", "appt.customer": "گاہک کا نام", "appt.phone": "فون", "appt.commissionPct": "کمیشن %", "appt.commission": "عملے کا کمیشن", "appt.booked": "بک شدہ", "appt.done": "مکمل", "appt.cancelled": "منسوخ", "appt.markDone": "مکمل کریں", "appt.cancel": "منسوخ کریں", "appt.saved": "اپائنٹمنٹ محفوظ ہو گئی", "appt.walkins": "واک اِن ٹوکن", "appt.addWalkin": "واک اِن شامل کریں", "appt.empty": "کوئی اپائنٹمنٹ نہیں", "appt.emptyHint": "دن کی پہلی اپائنٹمنٹ بک کریں۔", "appt.enablePack": "سروسز پیک فعال نہیں ہے۔ سیٹنگز → پیک میں اسے فعال کریں۔", "appt.today": "آج", "appt.noStaff": "کوئی عملہ نہیں ملا", "appt.walkin": "واک اِن", "appt.freeSlot": "خالی", "appt.min": "منٹ"}} */

import { useEffect, useMemo, useState } from 'react';
import { api, settingsApi, fmtRs } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, Skeleton, EmptyState, Badge, cx,
} from '../components/ui';
import { IconPlus, IconCheck, IconX } from '../components/icons';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';

const PACK = 'services';
const SLOT_START = 9 * 60; // 09:00
const SLOT_END = 21 * 60; // 21:00
const SLOT_STEP = 30;

function toISODate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function fmtSlot(mins) {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}
function slots() {
  const out = [];
  for (let m = SLOT_START; m < SLOT_END; m += SLOT_STEP) out.push(m);
  return out;
}

function PackGate({ children }) {
  const { t } = useLang();
  const [pack, setPack] = useState(undefined);
  useEffect(() => {
    let alive = true;
    settingsApi
      .get()
      .then((s) => alive && setPack(s?.business_pack ?? null))
      .catch(() => alive && setPack(null));
    return () => { alive = false; };
  }, []);
  if (pack === undefined) return <Skeleton className="h-48" />;
  if (pack !== PACK && pack !== 'campus' && pack !== 'all') {
    return (
      <EmptyState
        icon={<IconCheck className="w-7 h-7" />}
        title={t('appt.title')}
        message={t('appt.enablePack')}
        actionLabel={t('nav.settings')}
        actionTo="/settings"
      />
    );
  }
  return children;
}

const EMPTY_FORM = {
  date: '', time: '10:00', service_name: '', price: '', duration_min: '30',
  employee_id: '', customer_name: '', customer_phone: '', commission_pct: '10',
};

export default function Appointments() {
  return (
    <PackGate>
      <ApptInner />
    </PackGate>
  );
}

function ApptInner() {
  const { t, lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const todayISO = useMemo(() => toISODate(new Date()), []);
  const [date, setDate] = useState(todayISO);
  const [view, setView] = useState('day');
  const [appts, setAppts] = useState([]);
  const [weekCounts, setWeekCounts] = useState({});
  const [staff, setStaff] = useState([]);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM, date: todayISO });
  const [saving, setSaving] = useState(false);
  const [walkinName, setWalkinName] = useState('');
  const [detail, setDetail] = useState(null);

  const loadDay = async (d) => {
    try {
      const data = await api(`/api/appointments?date=${d}`);
      const list = Array.isArray(data) ? data : data?.data || [];
      return list;
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      return [];
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const emps = await api('/api/employees').catch(() => []);
        if (alive) setStaff(Array.isArray(emps) ? emps : emps?.data || []);
        if (alive) setAppts(await loadDay(date));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view === 'day') loadDay(date).then(setAppts);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view !== 'week') return;
    (async () => {
      const counts = {};
      for (let i = 0; i < 7; i++) {
        const d = new Date(date);
        d.setDate(d.getDate() - d.getDay() + i);
        const iso = toISODate(d);
        counts[iso] = (await loadDay(iso)).filter((a) => a.status === 'booked').length;
      }
      setWeekCounts(counts);
    })();
  }, [view, date]); // eslint-disable-line react-hooks/exhaustive-deps

  const bySlot = useMemo(() => {
    const m = {};
    appts
      .filter((a) => a.status === 'booked')
      .forEach((a) => {
        const key = String(a.time || '').slice(0, 5);
        (m[key] = m[key] || []).push(a);
      });
    return m;
  }, [appts]);

  const walkins = useMemo(
    () => appts.filter((a) => a.walkin || a.service_name === 'Walk-in'),
    [appts]
  );

  const openForm = (slot) => {
    setForm({ ...EMPTY_FORM, date, time: slot ? fmtSlot(slot) : '10:00' });
    setFormOpen(true);
  };

  const saveAppt = async () => {
    if (!form.date || !form.time || !form.service_name.trim() || saving) return;
    setSaving(true);
    try {
      await api('/api/appointments', {
        method: 'POST',
        body: {
          date: form.date,
          time: form.time,
          service_name: form.service_name.trim(),
          price: Number(form.price) || 0,
          duration_min: Number(form.duration_min) || 30,
          employee_id: form.employee_id || null,
          customer_name: form.customer_name.trim() || t('appt.walkin'),
          customer_phone: form.customer_phone.trim() || '',
          commission_pct: Number(form.commission_pct) || 0,
          status: 'booked',
        },
      });
      toast.success(t('appt.saved'));
      setFormOpen(false);
      setAppts(await loadDay(date));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const quickWalkin = async () => {
    if (!walkinName.trim()) return;
    try {
      const nowT = new Date().toTimeString().slice(0, 5);
      await api('/api/appointments', {
        method: 'POST',
        body: {
          date,
          time: nowT,
          service_name: 'Walk-in',
          walkin: true,
          customer_name: walkinName.trim(),
          status: 'booked',
          price: 0,
        },
      });
      toast.success(`${t('appt.walkin')} #${walkins.length + 1} · ${t('appt.saved')}`);
      setWalkinName('');
      setAppts(await loadDay(date));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const advance = async (a, status) => {
    try {
      await api(`/api/appointments/${a.id}`, { method: 'PUT', body: { status } });
      setDetail(null);
      setAppts(await loadDay(date));
      toast.success(t(`appt.${status}`));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const commissionAmt = (Number(form.price) || 0) * (Number(form.commission_pct) || 0) / 100;

  if (loading) {
    return (
      <div className="grid lg:grid-cols-[1fr_300px] gap-4">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <h1 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
          {t('appt.title')}
        </h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-[8px] border border-line dark:border-white/10 overflow-hidden">
            {['day', 'week'].map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cx(
                  'px-4 min-h-[40px] text-sm font-bold',
                  view === v ? 'bg-accent text-white' : 'text-muted hover:bg-gray-50 dark:hover:bg-white/5'
                )}
              >
                {t(`appt.${v}`)}
              </button>
            ))}
          </div>
          <Button onClick={() => openForm()}>
            <IconPlus className="w-4 h-4" /> {t('appt.new')}
          </Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
        {/* ===== Calendar ===== */}
        <div className="card p-4">
          <div className="flex items-center gap-3 mb-4">
            <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-auto" />
            <Button variant="secondary" className="!min-h-[40px] !px-3" onClick={() => setDate(todayISO)}>
              {t('appt.today')}
            </Button>
          </div>

          {view === 'day' ? (
            <div className="space-y-1 max-h-[560px] overflow-y-auto">
              {slots().map((m) => {
                const key = fmtSlot(m);
                const items = bySlot[key] || [];
                return (
                  <div key={m} className="flex gap-3 items-start">
                    <span className="w-14 shrink-0 font-mono text-sm text-muted pt-2">{key}</span>
                    <div className="flex-1 space-y-1.5 pb-1">
                      {items.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => setDetail(a)}
                          className="w-full text-start p-2.5 rounded-[8px] bg-accent-light dark:bg-accent/15 border border-accent/30 hover:shadow-sm transition"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-bold text-sm">{a.service_name}</span>
                            <span className="font-mono text-sm font-bold">{fmtRs(a.price)}</span>
                          </div>
                          <div className="text-xs text-muted">
                            {a.customer_name}
                            {a.employee_name ? ` · ${a.employee_name}` : ''}
                          </div>
                        </button>
                      ))}
                      <button
                        onClick={() => openForm(m)}
                        className="w-full text-start p-2 rounded-[8px] border border-dashed border-line dark:border-white/15 text-xs text-muted hover:border-accent hover:text-accent-strong transition"
                      >
                        + {t('appt.freeSlot')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: 7 }).map((_, i) => {
                const d = new Date(date);
                d.setDate(d.getDate() - d.getDay() + i);
                const iso = toISODate(d);
                const active = iso === date;
                return (
                  <button
                    key={iso}
                    onClick={() => { setDate(iso); setView('day'); }}
                    className={cx(
                      'p-3 rounded-[10px] border text-center transition',
                      active
                        ? 'border-accent bg-accent-light dark:bg-accent/15'
                        : 'border-line dark:border-white/10 hover:border-accent'
                    )}
                  >
                    <div className="text-xs text-muted font-bold">
                      {d.toLocaleDateString('en-PK', { weekday: 'short' })}
                    </div>
                    <div className="text-lg font-extrabold font-mono">{d.getDate()}</div>
                    <div className="text-xs font-mono text-muted mt-1">
                      {weekCounts[iso] ?? '…'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ===== Walk-in token panel ===== */}
        <div className="card p-4">
          <h2 className={cx('font-bold mb-3', fontCls)}>{t('appt.walkins')}</h2>
          <div className="flex gap-2 mb-3">
            <Input
              value={walkinName}
              onChange={(e) => setWalkinName(e.target.value)}
              placeholder={t('appt.customer')}
              className="!min-h-[40px]"
            />
            <Button className="!min-h-[40px] !px-3" onClick={quickWalkin} disabled={!walkinName.trim()}>
              <IconPlus className="w-4 h-4" />
            </Button>
          </div>
          <div className="space-y-2 max-h-[420px] overflow-y-auto">
            {walkins.length === 0 ? (
              <p className="text-sm text-muted text-center py-6">{t('appt.empty')}</p>
            ) : (
              walkins.map((w, i) => (
                <div key={w.id} className="flex items-center gap-3 p-2.5 rounded-[8px] bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
                  <span className="w-9 h-9 grid place-items-center rounded-full bg-accent text-white font-extrabold font-mono">
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate">{w.customer_name}</div>
                    <div className="text-xs text-muted font-mono">{String(w.time || '').slice(0, 5)}</div>
                  </div>
                  {w.status === 'booked' && (
                    <button onClick={() => advance(w, 'done')} title={t('appt.markDone')} className="w-9 h-9 grid place-items-center rounded-[8px] text-success hover:bg-green-50 dark:hover:bg-green-500/10">
                      <IconCheck className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ===== New appointment modal ===== */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={t('appt.new')} wide>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={t('appt.date')}>
            <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </Field>
          <Field label={t('appt.time')}>
            <Input type="time" value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))} />
          </Field>
          <Field label={t('appt.serviceName')}>
            <Input value={form.service_name} onChange={(e) => setForm((f) => ({ ...f, service_name: e.target.value }))} placeholder={t('appt.service')} />
          </Field>
          <Field label={t('appt.price')}>
            <Input type="number" min="0" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} className="font-mono text-end" />
          </Field>
          <Field label={t('appt.duration')}>
            <Input type="number" min="5" value={form.duration_min} onChange={(e) => setForm((f) => ({ ...f, duration_min: e.target.value }))} className="font-mono text-end" />
          </Field>
          <Field label={t('appt.staff')}>
            <Select value={form.employee_id} onChange={(e) => {
                if (e.target.value === ADD_NEW_VALUE) setAddStaffOpen(true);
                else setForm((f) => ({ ...f, employee_id: e.target.value }));
              }}>
              <option value="">{t('appt.selectStaff')}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name || s.username}</option>
              ))}
              <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Staff', 'Staff', 'اسٹاف')}</option>
            </Select>
            {staff.length === 0 && <span className="text-xs text-muted">{t('appt.noStaff')}</span>}
          </Field>
          <Field label={t('appt.customer')}>
            <Input value={form.customer_name} onChange={(e) => setForm((f) => ({ ...f, customer_name: e.target.value }))} />
          </Field>
          <Field label={t('appt.phone')}>
            <Input value={form.customer_phone} onChange={(e) => setForm((f) => ({ ...f, customer_phone: e.target.value }))} inputMode="tel" />
          </Field>
          <Field label={t('appt.commissionPct')} hint={`${t('appt.commission')}: ${fmtRs(commissionAmt)} (${Number(form.commission_pct) || 0}%)`}>
            <Input type="number" min="0" max="100" value={form.commission_pct} onChange={(e) => setForm((f) => ({ ...f, commission_pct: e.target.value }))} className="font-mono text-end" />
          </Field>
        </div>
        <div className="flex justify-end gap-3 mt-5">
          <Button variant="secondary" onClick={() => setFormOpen(false)}>{t('common.cancel') || 'Cancel'}</Button>
          <Button onClick={saveAppt} disabled={saving || !form.service_name.trim()}>
            {saving ? '…' : t('common.save') || 'Save'}
          </Button>
        </div>
      </Modal>

      {/* ===== Appointment detail modal ===== */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.service_name || ''}>
        {detail && (
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('appt.time')}</span>
              <span className="font-mono font-bold">{String(detail.time || '').slice(0, 5)} · {detail.duration_min || 30} {t('appt.min')}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('appt.customer')}</span>
              <span className="font-bold">{detail.customer_name}{detail.customer_phone ? ` · ${detail.customer_phone}` : ''}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('appt.staff')}</span>
              <span className="font-bold">{detail.employee_name || '—'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('appt.price')}</span>
              <span className="font-mono font-bold">{fmtRs(detail.price)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted">{t('appt.commission')}</span>
              <span className="font-mono">{fmtRs((Number(detail.price) || 0) * (Number(detail.commission_pct) || 0) / 100)} ({Number(detail.commission_pct) || 0}%)</span>
            </div>
            <div className="flex gap-2 pt-2">
              <Button className="flex-1" onClick={() => advance(detail, 'done')}>
                <IconCheck className="w-4 h-4" /> {t('appt.markDone')}
              </Button>
              <Button variant="secondary" className="flex-1" onClick={() => advance(detail, 'cancelled')}>
                <IconX className="w-4 h-4" /> {t('appt.cancel')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <InlineAddModal
        open={addStaffOpen}
        onClose={() => setAddStaffOpen(false)}
        title={addNewLabel(lang, 'Staff', 'Staff', 'اسٹاف')}
        lang={lang}
        onSave={async (v) => {
          const res = await api('/api/employees', { method: 'POST', body: { name: v.name.trim(), phone: (v.phone || '').trim(), role: 'cashier' } });
          return res?.employee || res;
        }}
        onCreated={(emp) => {
          if (emp?.id) { setStaff((prev) => [...prev, emp]); setForm((f) => ({ ...f, employee_id: emp.id })); }
        }}
      />
    </div>
  );
}
