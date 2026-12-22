/* NAV: path=/suppliers labelKey=nav.suppliers roles=admin,manager packs=all */
/* I18N: {
  "en": {
    "sup.title": "Suppliers",
    "sup.search": "Search suppliers…",
    "sup.add": "Add supplier",
    "sup.edit": "Edit supplier",
    "sup.name": "Name",
    "sup.phone": "Phone",
    "sup.address": "Address",
    "sup.openBalance": "Opening balance",
    "sup.balance": "Payable",
    "sup.lastPurchase": "Last purchase",
    "sup.totalPurchases": "Total purchases",
    "sup.noSuppliers": "No suppliers yet",
    "sup.noSuppliersHint": "Add your first supplier to start tracking purchases and payables.",
    "sup.saved": "Supplier saved",
    "sup.deleted": "Supplier deleted",
    "sup.confirmDelete": "Delete supplier?",
    "sup.confirmDeleteMsg": "This supplier will be removed. Past purchase history is kept by the backend.",
    "sup.detail": "Supplier details",
    "sup.tabPurchases": "Purchases",
    "sup.tabPayments": "Payments",
    "sup.tabRates": "Rate history",
    "sup.poNo": "PO #",
    "sup.date": "Date",
    "sup.status": "Status",
    "sup.total": "Total",
    "sup.items": "Items",
    "sup.noPurchases": "No purchase orders from this supplier yet.",
    "sup.amount": "Amount",
    "sup.note": "Note",
    "sup.addPayment": "Add payment",
    "sup.payNow": "Record payment",
    "sup.paymentSaved": "Payment recorded",
    "sup.noPayments": "No payments recorded yet.",
    "sup.product": "Product",
    "sup.selectProduct": "Select product",
    "sup.rateTrend": "Purchase rate over time",
    "sup.noRateData": "Not enough item data to chart rate history yet.",
    "sup.never": "—"
  },
  "ur": {
    "sup.title": "سپلائرز",
    "sup.search": "سپلائر تلاش کریں…",
    "sup.add": "نیا سپلائر شامل کریں",
    "sup.edit": "سپلائر میں ترمیم",
    "sup.name": "نام",
    "sup.phone": "فون نمبر",
    "sup.address": "پتہ",
    "sup.openBalance": "ابتدائی بیلنس",
    "sup.balance": "واجب الادا رقم",
    "sup.lastPurchase": "آخری خرید",
    "sup.totalPurchases": "کل خریداری",
    "sup.noSuppliers": "ابھی کوئی سپلائر نہیں",
    "sup.noSuppliersHint": "خریداری اور واجب الادا رقم کا حساب رکھنے کے لیے پہلا سپلائر شامل کریں۔",
    "sup.saved": "سپلائر محفوظ ہو گیا",
    "sup.deleted": "سپلائر حذف کر دیا گیا",
    "sup.confirmDelete": "سپلائر حذف کریں؟",
    "sup.confirmDeleteMsg": "یہ سپلائر ہٹا دیا جائے گا۔ پرانی خریداری کا ریکارڈ محفوظ رہے گا۔",
    "sup.detail": "سپلائر کی تفصیل",
    "sup.tabPurchases": "خریداریاں",
    "sup.tabPayments": "ادائیگیاں",
    "sup.tabRates": "نرخ کی تاریخ",
    "sup.poNo": "پی او نمبر",
    "sup.date": "تاریخ",
    "sup.status": "حیثیت",
    "sup.total": "کل رقم",
    "sup.items": "اشیاء",
    "sup.noPurchases": "اس سپلائر سے ابھی کوئی خریداری نہیں ہوئی۔",
    "sup.amount": "رقم",
    "sup.note": "نوٹ",
    "sup.addPayment": "ادائیگی شامل کریں",
    "sup.payNow": "ادائیگی درج کریں",
    "sup.paymentSaved": "ادائیگی درج ہو گئی",
    "sup.noPayments": "ابھی کوئی ادائیگی درج نہیں ہوئی۔",
    "sup.product": "پراڈکٹ",
    "sup.selectProduct": "پراڈکٹ منتخب کریں",
    "sup.rateTrend": "وقت کے ساتھ خرید نرخ",
    "sup.noRateData": "نرخ کی تاریخ دکھانے کے لیے ابھی کافی ڈیٹا نہیں۔",
    "sup.never": "—"
  }
} */

import { useEffect, useMemo, useState } from 'react';
import { api, fmtRs, fmtDate, importApi } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, ConfirmModal, Skeleton,
  EmptyState, Badge, StatCard, cx,
} from '../components/ui';
import { IconPlus, IconSearch, IconBox, IconCash, IconTrash, IconTrend, IconPrint } from '../components/icons';
import { ImportModal } from '../components/ImportModal';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';

const EMPTY_FORM = { name: '', phone: '', address: '', opening_balance: '' };
const TABS = ['purchases', 'payments', 'rates'];

function poStatusTone(s) {
  const v = String(s || '').toLowerCase();
  if (v === 'received') return 'green';
  if (v === 'partial') return 'amber';
  if (v === 'sent') return 'accent';
  return 'gray';
}

function RateHistory({ purchases, t }) {
  const [chartData, setChartData] = useState(null);
  const [product, setProduct] = useState('');

  useEffect(() => {
    let cancelled = false;
    const build = async () => {
      const enriched = [];
      for (const po of purchases || []) {
        if (po.items && po.items.length) {
          enriched.push(po);
        } else if (po.id) {
          try {
            const full = await api(`/api/purchase-orders/${po.id}`);
            enriched.push({ ...po, items: full?.items || [] });
          } catch {
            enriched.push(po);
          }
        }
      }
      const byProduct = {};
      enriched.forEach((po) => {
        const rawDate = po.created_at || po.po_date || po.date;
        const ts = rawDate ? new Date(rawDate).getTime() : 0;
        (po.items || []).forEach((it) => {
          const name = it.product_name || it.name || `Product ${it.product_id}`;
          const rate = Number(it.rate ?? it.unit_price ?? it.price ?? 0);
          if (!byProduct[name]) byProduct[name] = [];
          byProduct[name].push({ date: rawDate ? fmtDate(rawDate) : '—', rate, _ts: ts });
        });
      });
      Object.values(byProduct).forEach((arr) => arr.sort((a, b) => a._ts - b._ts));
      if (!cancelled) {
        setChartData(byProduct);
        setProduct(Object.keys(byProduct)[0] || '');
      }
    };
    build();
    return () => { cancelled = true; };
  }, [purchases]);

  const names = useMemo(() => Object.keys(chartData || {}), [chartData]);
  const series = product && chartData ? chartData[product] : [];

  if (chartData === null) {
    return <Skeleton className="h-56" />;
  }
  if (names.length === 0) {
    return <p className="text-sm text-muted py-8 text-center">{t('sup.noRateData')}</p>;
  }
  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <Field label={t('sup.product')}>
          <select className="input" value={product} onChange={(e) => setProduct(e.target.value)}>
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
      </div>
      <div className="card p-4">
        <p className="text-sm font-bold text-[#111418] dark:text-gray-100 mb-3">
          {product} — {t('sup.rateTrend')}
        </p>
        <div className="h-64 overflow-hidden" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.15} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={28} angle={-20} textAnchor="end" height={44} />
              <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `Rs ${Math.round(v / 100) / 10}k` : `Rs ${v}`)} />
              <Tooltip
                formatter={(v) => [fmtRs(v), t('sup.total')]}
                contentStyle={{ borderRadius: 8 }}
              />
              <Line type="monotone" dataKey="rate" stroke="#0E9F6E" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export default function Suppliers() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState('purchases');
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', note: '', payment_mode: 'cash' });
  const [paying, setPaying] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim().toLowerCase()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/api/suppliers');
      setSuppliers(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = suppliers.filter((s) => {
    if (!debounced) return true;
    return (s.name || '').toLowerCase().includes(debounced) ||
      (s.phone || '').includes(debounced);
  });

  const openAdd = () => { setEditing(null); setForm(EMPTY_FORM); setFormOpen(true); };
  const openEdit = (s) => {
    setEditing(s);
    setForm({
      name: s.name || '', phone: s.phone || '', address: s.address || '',
      opening_balance: s.opening_balance ?? '',
    });
    setFormOpen(true);
  };
  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        // Opening balance seeds the payable at creation only; sending
        // it on edit would be meaningless (balance is ledger-driven).
        ...(editing ? {} : { opening_balance: Number(form.opening_balance) || 0 }),
      };
      if (editing) await api(`/api/suppliers/${editing.id}`, { method: 'PUT', body: payload });
      else await api('/api/suppliers', { method: 'POST', body: payload });
      setFormOpen(false);
      toast.success(t('sup.saved'));
      load();
      if (detail && editing && detail.supplier?.id === editing.id) openDetail(editing.id);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api(`/api/suppliers/${toDelete.id}`, { method: 'DELETE' });
      setToDelete(null);
      toast.success(t('sup.deleted'));
      load();
      if (detail?.supplier?.id === toDelete.id) setDetail(null);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const openDetail = async (id) => {
    setDetailLoading(true);
    setTab('purchases');
    try {
      const res = await api(`/api/suppliers/${id}`);
      setDetail(res);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  // Payment schedules + due alerts
  const [schedules, setSchedules] = useState([]);
  const [schedSummary, setSchedSummary] = useState(null);
  const [schedForm, setSchedForm] = useState({ supplier_id: '', due_date: '', amount: '', note: '' });
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [schedBusy, setSchedBusy] = useState(false);
  const loadSchedules = async () => {
    try {
      const r = await api('/api/suppliers/schedules/all');
      setSchedules(r?.data || []);
      setSchedSummary(r?.summary || null);
    } catch { /* schedules optional on older backends */ }
  };
  useEffect(() => { loadSchedules(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addSchedule = async (e) => {
    e?.preventDefault?.();
    if (!schedForm.supplier_id) return;
    setSchedBusy(true);
    try {
      await api(`/api/suppliers/${schedForm.supplier_id}/schedules`, {
        method: 'POST',
        body: { due_date: schedForm.due_date, amount: Number(schedForm.amount), note: schedForm.note },
      });
      toast.success(lang === 'ur' ? 'ادائیگی شیڈول ہو گئی' : 'Payment scheduled');
      setSchedForm({ supplier_id: '', due_date: '', amount: '', note: '' });
      loadSchedules();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSchedBusy(false);
    }
  };

  const paySchedule = async (sc) => {
    setSchedBusy(true);
    try {
      await api(`/api/suppliers/schedules/${sc.id}/pay`, { method: 'POST', body: { payment_mode: 'cash' } });
      toast.success(lang === 'ur' ? 'ادائیگی ہو گئی' : 'Scheduled payment paid');
      loadSchedules();
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSchedBusy(false);
    }
  };

  const cancelSchedule = async (sc) => {
    setSchedBusy(true);
    try {
      await api(`/api/suppliers/schedules/${sc.id}/cancel`, { method: 'POST', body: {} });
      loadSchedules();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSchedBusy(false);
    }
  };

  const savePayment = async (e) => {
    e?.preventDefault?.();
    if (!detail?.supplier?.id) return;
    setPaying(true);
    try {
      await api(`/api/suppliers/${detail.supplier.id}/pay`, {
        method: 'POST',
        body: {
          amount: Number(payForm.amount) || 0, note: payForm.note.trim(),
          payment_mode: payForm.payment_mode || 'cash',
        },
      });
      setPayOpen(false);
      setPayForm({ amount: '', note: '', payment_mode: 'cash' });
      toast.success(t('sup.paymentSaved'));
      openDetail(detail.supplier.id);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const purchases = detail?.purchases || [];
  const payments = detail?.payments || [];
  const supplier = detail?.supplier;
  const payable = Number(supplier?.balance ?? supplier?.payable ?? 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>{t('sup.title')}</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setImportOpen(true)}>
            Import Excel
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                toast.success('Downloading supplier directory...');
                await importApi.export('suppliers', { format: 'xlsx' });
              } catch (err) {
                toast.error(err.message || 'Export failed');
              }
            }}
          >
            Export Excel
          </Button>
          <Button onClick={openAdd}>
            <IconPlus className="w-5 h-5" /> {t('sup.add')}
          </Button>
        </div>
      </div>

      {/* Payment schedules + due alerts */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#111418] dark:text-gray-100">
            {lang === 'ur' ? 'ادائیگی شیڈول' : 'Payment schedules'}
          </h2>
          {schedSummary && (schedSummary.overdue > 0 || schedSummary.due_soon > 0) && (
            <span className="text-sm font-bold text-danger">
              {schedSummary.overdue > 0 && `${schedSummary.overdue} ${lang === 'ur' ? 'زائد المیعاد' : 'overdue'} (${fmtRs(schedSummary.overdue_amount)})`}
              {schedSummary.overdue > 0 && schedSummary.due_soon > 0 && ' · '}
              {schedSummary.due_soon > 0 && `${schedSummary.due_soon} ${lang === 'ur' ? 'جلد واجب' : 'due soon'} (${fmtRs(schedSummary.due_soon_amount)})`}
            </span>
          )}
        </div>
        <form onSubmit={addSchedule} className="flex flex-wrap gap-2 print:hidden">
          <Select value={schedForm.supplier_id} onChange={(e) => {
              if (e.target.value === ADD_NEW_VALUE) setAddSupplierOpen(true);
              else setSchedForm((s) => ({ ...s, supplier_id: e.target.value }));
            }} className="min-w-[160px]">
            <option value="">{lang === 'ur' ? 'سپلائر منتخب کریں' : 'Select supplier'}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Supplier', 'Supplier', 'سپلائر')}</option>
          </Select>
          <Input type="date" value={schedForm.due_date} onChange={(e) => setSchedForm((s) => ({ ...s, due_date: e.target.value }))} className="font-mono" dir="ltr" />
          <Input type="number" min="0" placeholder={lang === 'ur' ? 'رقم' : 'Amount'} value={schedForm.amount}
            onChange={(e) => setSchedForm((s) => ({ ...s, amount: e.target.value }))} className="font-mono w-32" />
          <Input placeholder={lang === 'ur' ? 'نوٹ' : 'Note'} value={schedForm.note}
            onChange={(e) => setSchedForm((s) => ({ ...s, note: e.target.value }))} className="flex-1 min-w-[120px]" />
          <Button type="submit" variant="secondary" disabled={schedBusy || !schedForm.supplier_id || !schedForm.due_date || !schedForm.amount}>
            {lang === 'ur' ? 'شیڈول کریں' : 'Schedule'}
          </Button>
        </form>
        {schedules.length === 0 ? (
          <p className="text-sm text-muted">{lang === 'ur' ? 'کوئی شیڈول نہیں۔' : 'No scheduled payments.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{t('sup.name')}</th>
                  <th className="th">{lang === 'ur' ? 'آخری تاریخ' : 'Due date'}</th>
                  <th className="th text-end">{lang === 'ur' ? 'رقم' : 'Amount'}</th>
                  <th className="th">{lang === 'ur' ? 'حالت' : 'Status'}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {schedules.map((sc) => (
                  <tr key={sc.id}>
                    <td className="td font-semibold">{sc.supplier_name || '—'}{sc.note ? <span className="block text-xs text-muted font-normal">{sc.note}</span> : null}</td>
                    <td className="td font-mono text-sm whitespace-nowrap">{fmtDate(sc.due_date)}</td>
                    <td className="td text-end font-mono font-bold whitespace-nowrap">{fmtRs(sc.amount)}</td>
                    <td className="td">
                      <span className={cx('inline-flex px-2 py-0.5 rounded-full text-xs font-bold',
                        sc.due_state === 'overdue' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                          : sc.due_state === 'due_soon' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            : sc.due_state === 'paid' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-gray-500/10 text-muted')}>
                        {sc.due_state === 'overdue' ? (lang === 'ur' ? 'زائد المیعاد' : 'Overdue')
                          : sc.due_state === 'due_soon' ? (lang === 'ur' ? 'جلد واجب' : 'Due soon')
                            : sc.due_state === 'paid' ? (lang === 'ur' ? 'ادا شدہ' : 'Paid')
                              : sc.due_state === 'cancelled' ? (lang === 'ur' ? 'منسوخ' : 'Cancelled')
                                : (lang === 'ur' ? 'باقی' : 'Pending')}
                      </span>
                    </td>
                    <td className="td text-end whitespace-nowrap">
                      {sc.status === 'pending' && (
                        <>
                          <button onClick={() => paySchedule(sc)} disabled={schedBusy} className="min-h-[40px] px-3 text-sm font-bold text-accent-strong hover:underline">
                            {lang === 'ur' ? 'ادا کریں' : 'Pay now'}
                          </button>
                          <button onClick={() => cancelSchedule(sc)} disabled={schedBusy} className="min-h-[40px] px-3 text-sm font-bold text-danger hover:underline">
                            {lang === 'ur' ? 'منسوخ' : 'Cancel'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card p-3">
        <div className="relative max-w-md">
          <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('sup.search')} className="ps-10" />
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IconBox className="w-7 h-7" />}
              title={t('sup.noSuppliers')}
              message={t('sup.noSuppliersHint')}
              actionLabel={t('sup.add')}
              onAction={openAdd}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-sticky-first">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{t('sup.name')}</th>
                  <th className="th">{t('sup.phone')}</th>
                  <th className="th text-end">{t('sup.balance')}</th>
                  <th className="th">{t('sup.lastPurchase')}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {visible.map((s) => {
                  const bal = Number(s.balance ?? s.payable ?? 0);
                  return (
                    <tr key={s.id} onClick={() => openDetail(s.id)}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition cursor-pointer">
                      <td className="td">
                        <div className="font-bold text-[#111418] dark:text-gray-100">{s.name}</div>
                        {s.address && <div className="text-xs text-muted truncate max-w-[220px]">{s.address}</div>}
                      </td>
                      <td className="td font-mono text-sm">{s.phone || '—'}</td>
                      <td className={cx('td text-end font-mono font-bold', bal > 0 && 'text-danger', bal < 0 && 'text-emerald-600 dark:text-emerald-400')}>
                        {bal < 0 ? `${fmtRs(-bal)} ${lang === 'ur' ? 'ایڈوانس' : 'Adv'}` : fmtRs(bal)}
                      </td>
                      <td className="td text-sm text-muted">
                        {s.last_purchase_at
                          ? fmtDate(s.last_purchase_at)
                          : (bal > 0
                              ? (s.updated_at || s.created_at ? fmtDate(s.updated_at || s.created_at) : (lang === 'ur' ? 'سابقہ کھاتہ' : 'Opening Bal'))
                              : t('sup.never'))}
                      </td>
                      <td className="td text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => openEdit(s)} className="min-h-[40px] px-3 text-sm font-bold text-accent-strong hover:underline">
                          {t('common.edit')}
                        </button>
                        <button onClick={() => setToDelete(s)} className="min-h-[40px] px-3 text-sm font-bold text-danger hover:underline">
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? t('sup.edit') : t('sup.add')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>{t('common.cancel')}</Button>
            <Button onClick={save} disabled={saving || !form.name.trim()}>
              {saving ? '…' : t('common.save')}
            </Button>
          </>
        }
      >
        <form onSubmit={save} className="grid gap-4">
          <Field label={t('sup.name')}>
            <Input value={form.name} onChange={setF('name')} required autoFocus />
          </Field>
          <Field label={t('sup.phone')}>
            <Input value={form.phone} onChange={setF('phone')} className="font-mono" inputMode="tel" />
          </Field>
          <Field label={t('sup.address')}>
            <Input value={form.address} onChange={setF('address')} />
          </Field>
          {!editing && (
            <Field label={t('sup.openBalance')}>
              <Input type="number" min="0" value={form.opening_balance} onChange={setF('opening_balance')} className="font-mono" />
            </Field>
          )}
        </form>
      </Modal>

      <ConfirmModal
        open={!!toDelete}
        title={t('sup.confirmDelete')}
        message={t('sup.confirmDeleteMsg')}
        confirmLabel={t('common.delete')}
        danger
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={doDelete}
      />

      {/* Detail drawer */}
      <Modal open={!!detail || detailLoading} onClose={() => setDetail(null)} title={supplier ? supplier.name : t('sup.detail')} wide>
        {detailLoading || !detail ? (
          <div className="space-y-3">
            <Skeleton className="h-8" /><Skeleton className="h-24" /><Skeleton className="h-24" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <StatCard title={payable < 0 ? (lang === 'ur' ? 'ایڈوانس (سپلائر کے پاس)' : 'Advance with supplier') : t('sup.balance')} value={payable < 0 ? -payable : payable} format={(v) => fmtRs(v)} tone={payable < 0 ? 'green' : 'red'}
                icon={<IconCash className="w-6 h-6" />} />
              <StatCard title={t('sup.totalPurchases')} value={purchases.reduce((a, p) => a + Number(p.total ?? p.grand_total ?? 0), 0)}
                format={(v) => fmtRs(v)} icon={<IconBox className="w-6 h-6" />} />
              <StatCard title={t('sup.lastPurchase')}
                value={purchases.length ? new Date(purchases[0].created_at || purchases[0].po_date || Date.now()).getTime() : 0}
                format={() => (purchases.length ? fmtDate(purchases[0].created_at || purchases[0].po_date) : t('sup.never'))}
                icon={<IconTrend className="w-6 h-6" />} />
            </div>

            <div className="flex gap-2 border-b border-line dark:border-white/10">
              {TABS.map((tb) => (
                <button
                  key={tb}
                  onClick={() => setTab(tb)}
                  className={cx(
                    'min-h-[44px] px-4 text-sm font-bold border-b-2 -mb-px transition',
                    tab === tb
                      ? 'border-accent text-accent-strong'
                      : 'border-transparent text-muted hover:text-ink dark:hover:text-gray-200'
                  )}
                >
                  {t(`sup.tab${tb[0].toUpperCase()}${tb.slice(1)}`)}
                </button>
              ))}
            </div>

            {tab === 'purchases' && (
              purchases.length === 0 ? (
                <p className="text-sm text-muted py-8 text-center">{t('sup.noPurchases')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px]">
                    <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                      <tr>
                        <th className="th">{t('sup.poNo')}</th>
                        <th className="th">{t('sup.date')}</th>
                        <th className="th text-end">{t('sup.items')}</th>
                        <th className="th text-end">{t('sup.total')}</th>
                        <th className="th text-end">{t('sup.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {purchases.map((p) => (
                        <tr key={p.id}>
                          <td className="td font-mono font-bold">{p.po_no || p.number || `#${p.id}`}</td>
                          <td className="td text-sm text-muted">{fmtDate(p.created_at || p.po_date)}</td>
                          <td className="td text-end font-mono">{p.item_count ?? (p.items || []).length ?? '—'}</td>
                          <td className="td text-end font-mono font-bold">{fmtRs(p.total ?? p.grand_total)}</td>
                          <td className="td text-end">
                            <Badge tone={poStatusTone(p.status)}>{p.status || 'draft'}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {tab === 'payments' && (
              <div className="space-y-4">
                <div className="flex justify-end">
                  <Button onClick={() => setPayOpen(true)}>
                    <IconPlus className="w-5 h-5" /> {t('sup.addPayment')}
                  </Button>
                </div>
                {payments.length === 0 ? (
                  <p className="text-sm text-muted py-8 text-center">{t('sup.noPayments')}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px]">
                      <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                        <tr>
                          <th className="th">{t('sup.date')}</th>
                          <th className="th">{t('sup.note')}</th>
                          <th className="th text-end">{t('sup.amount')}</th>
                          <th className="th text-end">{t('common.actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line dark:divide-white/10">
                        {payments.map((pm) => (
                          <tr key={pm.id}>
                            <td className="td text-sm text-muted">{fmtDate(pm.created_at || pm.date)}</td>
                            <td className="td">{pm.note || '—'}</td>
                            <td className="td text-end font-mono font-bold text-success">{fmtRs(pm.amount)}</td>
                            <td className="td text-end">
                              <button
                                type="button"
                                onClick={() => window.open(`/print/voucher/supplier_payment/${pm.id}`, '_blank', 'noopener')}
                                aria-label={t('sup.printVoucher')}
                                title={t('sup.printVoucher')}
                                className="w-9 h-9 inline-grid place-items-center rounded-[8px] text-muted hover:text-accent-strong hover:bg-blue-50 dark:hover:bg-blue-500/10"
                              >
                                <IconPrint className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'rates' && <RateHistory purchases={purchases} t={t} />}
          </div>
        )}
      </Modal>

      {/* Add payment modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={t('sup.addPayment')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)} disabled={paying}>{t('common.cancel')}</Button>
            <Button onClick={savePayment} disabled={paying || !(Number(payForm.amount) > 0)}>
              {paying ? '…' : t('sup.payNow')}
            </Button>
          </>
        }
      >
        <form onSubmit={savePayment} className="grid gap-4">
          <Field label={t('sup.amount')}>
            <Input type="number" min="1" value={payForm.amount}
              onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
              className="font-mono" required autoFocus />
          </Field>
          <Field label={t('sup.note')}>
            <Input value={payForm.note} onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
          <Field label={t('dc.paymentMode')}>
            <Select value={payForm.payment_mode}
              onChange={(e) => setPayForm((f) => ({ ...f, payment_mode: e.target.value }))}>
              <option value="cash">{t('vch.cash')}</option>
              <option value="bank">{t('vch.bank')}</option>
              <option value="transfer">{t('vch.transfer')}</option>
            </Select>
          </Field>
        </form>
      </Modal>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="suppliers"
        onDone={load}
      />
      <InlineAddModal
        open={addSupplierOpen}
        onClose={() => setAddSupplierOpen(false)}
        title={addNewLabel(lang, 'Supplier', 'Supplier', 'سپلائر')}
        lang={lang}
        onSave={async (v) => api('/api/suppliers', { method: 'POST', body: { name: v.name.trim(), phone: (v.phone || '').trim() } })}
        onCreated={(sup) => {
          if (sup?.id) { setSuppliers((prev) => [...prev, sup]); setSchedForm((f) => ({ ...f, supplier_id: sup.id })); }
        }}
      />
    </div>
  );
}
