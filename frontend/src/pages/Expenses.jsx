/* NAV: path=/expenses labelKey=nav.expenses roles=all packs=all */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtRs, fmtDate } from '../api';
import { useLang } from '../lang';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, ConfirmModal, Skeleton,
  EmptyState, Badge, StatCard, cx,
} from '../components/ui';
import {
  IconPlus, IconTrash, IconPrint, IconCash, IconSearch,
  IconCalendar, IconReceipt, IconClock,
} from '../components/icons';

const EXPENSE_CATEGORIES = [
  { id: 'Rent', labelEn: 'Rent / Shop Rent', labelUr: 'دکان و بلڈنگ کرایہ', icon: '🏢' },
  { id: 'Salary', labelEn: 'Salaries & Staff Wages', labelUr: 'تنخواہیں و اسٹاف معاوضہ', icon: '👥' },
  { id: 'Utility', labelEn: 'Electricity, Gas & Water Bills', labelUr: 'بجلی، گیس و پانی کے بلز', icon: '⚡' },
  { id: 'Tea & Food', labelEn: 'Tea, Refreshment & Guest Entertainment', labelUr: 'چائے، ناشتہ و مہمان نوازی', icon: '☕' },
  { id: 'Maintenance', labelEn: 'Shop Repair & Maintenance', labelUr: 'دکان مرمت و مینٹیننس', icon: '🔧' },
  { id: 'Supplies', labelEn: 'Packaging, Bags & Stationery', labelUr: 'پیکنگ، شاپر و اسٹیشنری سامان', icon: '📦' },
  { id: 'Transport', labelEn: 'Transport, Delivery & Freight', labelUr: 'کرایہ مال و ٹرانسپورٹ', icon: '🚚' },
  { id: 'Marketing', labelEn: 'Marketing & Printing', labelUr: 'اشتہارات و پرنٹنگ اخراجات', icon: '📢' },
  { id: 'Other', labelEn: 'Miscellaneous / Other', labelUr: 'متفرق و دیگر اخراجات', icon: '📝' },
];

function dateKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function todayStr() {
  // Local business date — the UTC slice would date a 01:00 PKT
  // expense "yesterday" and day-close would never count it.
  return dateKey(new Date());
}

function daysAgoStr(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dateKey(d);
}

export default function Expenses() {
  const { lang } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [expenses, setExpenses] = useState([]);
  const [totalSum, setTotalSum] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [dateFilter, setDateFilter] = useState('month'); // 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom'
  const [customFrom, setCustomFrom] = useState(todayStr());
  const [customTo, setCustomTo] = useState(todayStr());
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Add Modal State
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    date: todayStr(),
    category: 'Other',
    amount: '',
    payment_mode: 'cash',
    paid_to: '',
    note: '',
  });

  // Delete State
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const loadExpenses = async () => {
    setLoading(true);
    try {
      let queryParams = '';
      const today = todayStr();
      if (dateFilter === 'today') {
        queryParams = `?date=${today}`;
      } else if (dateFilter === 'yesterday') {
        queryParams = `?date=${daysAgoStr(1)}`;
      } else if (dateFilter === 'week') {
        const weekAgo = daysAgoStr(7);
        queryParams = `?from=${weekAgo}&to=${today}`;
      } else if (dateFilter === 'month') {
        const monthStart = today.slice(0, 7) + '-01';
        queryParams = `?from=${monthStart}&to=${today}`;
      } else if (dateFilter === 'custom') {
        if (customFrom && customTo) {
          queryParams = `?from=${customFrom}&to=${customTo}`;
        }
      }

      const res = await api(`/api/expenses${queryParams}`);
      const data = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
      setExpenses(data);
      setTotalSum(res?.total || data.reduce((s, x) => s + (Number(x.amount) || 0), 0));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') {
        toast.error(err.message || 'Error loading expenses');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, [dateFilter, customFrom, customTo]);

  // Filtered rows
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        String(e.voucher_no || '').toLowerCase().includes(q) ||
        String(e.category || '').toLowerCase().includes(q) ||
        String(e.paid_to || '').toLowerCase().includes(q) ||
        String(e.note || '').toLowerCase().includes(q) ||
        String(e.by_username || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, catFilter, search]);

  // Statistics
  const stats = useMemo(() => {
    const today = todayStr();
    const total = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const cash = expenses.filter((e) => (e.payment_mode || 'cash') === 'cash').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const bank = expenses.filter((e) => e.payment_mode === 'bank' || e.payment_mode === 'transfer').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const todayExpenses = expenses.filter((e) => (e.date || String(e.created_at || '').slice(0, 10)) === today).reduce((s, e) => s + (Number(e.amount) || 0), 0);
    return { total, cash, bank, todayExpenses, count: expenses.length };
  }, [expenses]);

  const handleSave = async (e) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!amt || amt <= 0) {
      toast.error(lang === 'ur' ? 'براہ کرم درست رقم درج کریں' : 'Please enter a valid amount');
      return;
    }
    setSaving(true);
    try {
      const res = await api('/api/expenses', {
        method: 'POST',
        body: {
          date: form.date || todayStr(),
          category: form.category,
          amount: amt,
          payment_mode: form.payment_mode,
          paid_to: form.paid_to.trim() || null,
          note: form.note.trim() || null,
        },
      });
      toast.success(
        lang === 'ur'
          ? `اخراجات واؤچر #${res.voucher_no} محفوظ ہو گیا`
          : `Expense voucher #${res.voucher_no} recorded`
      );
      setAddModalOpen(false);
      setForm({
        date: todayStr(),
        category: 'Other',
        amount: '',
        payment_mode: 'cash',
        paid_to: '',
        note: '',
      });
      loadExpenses();
    } catch (err) {
      toast.error(err.message || 'Error recording expense');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api(`/api/expenses/${toDelete.id}`, { method: 'DELETE' });
      toast.success(lang === 'ur' ? 'اخراجات کا اندراج حذف کر دیا گیا' : 'Expense record deleted');
      setToDelete(null);
      loadExpenses();
    } catch (err) {
      toast.error(err.message || 'Failed to delete expense');
    } finally {
      setDeleting(false);
    }
  };

  const getCategoryMeta = (catName) => {
    return EXPENSE_CATEGORIES.find((c) => c.id === catName) || {
      id: catName,
      labelEn: catName,
      labelUr: catName,
      icon: '💸',
    };
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={cx('text-2xl font-black text-[#111418] dark:text-gray-100 flex items-center gap-2', fontCls)}>
            <span>💰</span>
            <span>{lang === 'ur' ? 'دکان و کاروباری اخراجات (Expenses Management)' : 'Business Expenses & Vouchers'}</span>
          </h1>
          <p className="text-xs text-muted mt-0.5">
            {lang === 'ur'
              ? 'تمام روزمرہ اخراجات، تنخواہیں، بلز، چائے و کرایہ کا مکمل حساب اور پرنٹ شدہ واؤچرز'
              : 'Track daily shop expenses, staff salaries, bills, rent, and print payment vouchers'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => setAddModalOpen(true)} className="flex items-center gap-2 !min-h-[44px]">
            <IconPlus className="w-5 h-5" />
            <span className={fontCls}>{lang === 'ur' ? 'نیا خرچہ درج کریں' : 'Add Expense'}</span>
          </Button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title={lang === 'ur' ? 'آج کے کل اخراجات' : "Today's Expenses"}
          value={stats.todayExpenses}
          format={(v) => fmtRs(v)}
          tone="warn"
          icon={<IconCash className="w-6 h-6" />}
        />
        <StatCard
          title={lang === 'ur' ? 'منتخب مدت کا کل خرچہ' : 'Total in Period'}
          value={stats.total}
          format={(v) => fmtRs(v)}
          tone="accent"
          icon={<IconReceipt className="w-6 h-6" />}
        />
        <StatCard
          title={lang === 'ur' ? 'نقد ادائیگیاں (Cash)' : 'Cash Payments'}
          value={stats.cash}
          format={(v) => fmtRs(v)}
          tone="accent"
          icon={<span className="text-xl">💵</span>}
        />
        <StatCard
          title={lang === 'ur' ? 'بینک و آن لائن ادائیگیاں' : 'Bank & Transfer'}
          value={stats.bank}
          format={(v) => fmtRs(v)}
          tone="blue"
          icon={<span className="text-xl">🏦</span>}
        />
      </div>

      {/* Filter Bar */}
      <div className="card p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date range filter buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'today', labelEn: 'Today', labelUr: 'آج' },
              { id: 'yesterday', labelEn: 'Yesterday', labelUr: 'گزشتہ کل' },
              { id: 'week', labelEn: 'Last 7 Days', labelUr: 'گزشتہ ہفتہ' },
              { id: 'month', labelEn: 'This Month', labelUr: 'یہ مہینہ' },
              { id: 'all', labelEn: 'All Time', labelUr: 'تمام ریکارڈ' },
              { id: 'custom', labelEn: 'Custom Range', labelUr: 'کسٹم تاریخ' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setDateFilter(f.id)}
                className={cx(
                  'px-3 py-2.5 min-h-[40px] rounded-lg text-xs font-bold transition cursor-pointer',
                  dateFilter === f.id
                    ? 'bg-accent text-white shadow-sm'
                    : 'bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
                )}
              >
                {lang === 'ur' ? f.labelUr : f.labelEn}
              </button>
            ))}
          </div>

          {/* Search box */}
          <div className="relative min-w-[220px]">
            <IconSearch className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ur' ? 'واؤچر، نام یا نوٹ تلاش کریں...' : 'Search voucher, note, payee...'}
              className="input ps-9 pe-3 !min-h-[42px] text-xs w-full"
            />
          </div>
        </div>

        {/* Custom date range inputs if custom selected */}
        {dateFilter === 'custom' && (
          <div className="flex items-center gap-2 pt-2 border-t border-line dark:border-white/10 text-xs">
            <span className="font-bold text-muted">{lang === 'ur' ? 'از:' : 'From:'}</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="input !py-1 !px-2 !min-h-[42px] font-mono text-xs"
            />
            <span className="font-bold text-muted">{lang === 'ur' ? 'تا:' : 'To:'}</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="input !py-1 !px-2 !min-h-[42px] font-mono text-xs"
            />
            <Button size="sm" onClick={loadExpenses}>
              {lang === 'ur' ? 'فلٹر کریں' : 'Apply'}
            </Button>
          </div>
        )}

        {/* Category Pills Scroller */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 -mx-1 px-1 custom-scrollbar">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className={cx(
              'chip px-3 py-1 text-xs font-bold shrink-0 transition cursor-pointer flex items-center gap-1.5',
              catFilter === 'all'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-surface dark:bg-white/5 border border-line dark:border-white/10 text-muted hover:text-foreground'
            )}
          >
            <span>✨</span>
            <span>{lang === 'ur' ? 'تمام کیٹیگریز' : 'All Categories'}</span>
          </button>
          {EXPENSE_CATEGORIES.map((c) => {
            const isSel = catFilter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(isSel ? 'all' : c.id)}
                className={cx(
                  'chip px-3 py-1 text-xs font-bold shrink-0 transition cursor-pointer flex items-center gap-1.5',
                  isSel
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-surface dark:bg-white/5 border border-line dark:border-white/10 text-muted hover:text-foreground'
                )}
              >
                <span>{c.icon}</span>
                <span className={fontCls}>{lang === 'ur' ? c.labelUr : c.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Expenses Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconCash className="w-10 h-10" />}
            title={lang === 'ur' ? 'کوئی اخراجات نہیں ملے' : 'No expenses found'}
            message={
              lang === 'ur'
                ? 'اس مدت کے دوران کوئی خرچہ ریکارڈ نہیں کیا گیا۔ اوپر دیے گئے بٹن سے نیا خرچہ شامل کریں۔'
                : 'No expenses have been recorded for the selected filter.'
            }
            action={
              <Button onClick={() => setAddModalOpen(true)}>
                <IconPlus className="w-4 h-4" />
                <span>{lang === 'ur' ? 'خرچہ شامل کریں' : 'Add Expense'}</span>
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead>
                <tr>
                  <th>{lang === 'ur' ? 'تاریخ' : 'Date'}</th>
                  <th>{lang === 'ur' ? 'واؤچر نمبر' : 'Voucher #'}</th>
                  <th>{lang === 'ur' ? 'قسم / کیٹیگری' : 'Category'}</th>
                  <th>{lang === 'ur' ? 'ادائیگی بنام' : 'Paid To'}</th>
                  <th>{lang === 'ur' ? 'طریقہ ادائیگی' : 'Mode'}</th>
                  <th className="text-end">{lang === 'ur' ? 'رقم' : 'Amount'}</th>
                  <th>{lang === 'ur' ? 'تفصیل / نوٹ' : 'Note'}</th>
                  <th>{lang === 'ur' ? 'درج کنندہ' : 'By'}</th>
                  <th className="text-end">{lang === 'ur' ? 'ایکشن' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const meta = getCategoryMeta(item.category);
                  return (
                    <tr key={item.id} className="hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                      <td className="font-mono text-xs">{fmtDate(item.date || item.created_at)}</td>
                      <td>
                        <span className="font-mono font-bold text-accent-strong text-xs">
                          {item.voucher_no || `VCH-${item.id}`}
                        </span>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-800 dark:text-amber-300">
                          <span>{meta.icon}</span>
                          <span className={fontCls}>{lang === 'ur' ? meta.labelUr : meta.labelEn}</span>
                        </span>
                      </td>
                      <td className="text-xs font-medium text-gray-700 dark:text-gray-200">
                        {item.paid_to || '—'}
                      </td>
                      <td>
                        <span
                          className={cx(
                            'text-[10px] uppercase font-bold font-mono px-2 py-0.5 rounded-md',
                            item.payment_mode === 'cash'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          )}
                        >
                          {item.payment_mode || 'cash'}
                        </span>
                      </td>
                      <td className="text-end font-mono font-black text-sm text-foreground">
                        {fmtRs(item.amount)}
                      </td>
                      <td className="text-xs text-muted max-w-[200px] truncate" title={item.note || ''}>
                        {item.note || '—'}
                      </td>
                      <td className="text-xs text-muted font-mono">
                        {item.by_username || 'Admin'}
                      </td>
                      <td className="text-end whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/print/voucher/expense/${item.id}`)}
                            title="Print Voucher"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition cursor-pointer"
                          >
                            <IconPrint className="w-4 h-4" />
                          </button>
                          {(user?.role === 'admin' || user?.role === 'manager') && (
                            <button
                              type="button"
                              onClick={() => setToDelete(item)}
                              title="Delete Expense"
                              className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                            >
                              <IconTrash className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 dark:bg-white/5 font-bold">
                  <td colSpan={5} className="text-end font-black text-xs uppercase">
                    {lang === 'ur' ? 'کل اخراجات:' : 'Total Expenses:'}
                  </td>
                  <td className="text-end font-mono font-black text-base text-rose-600 dark:text-rose-400">
                    {fmtRs(filtered.reduce((s, x) => s + (Number(x.amount) || 0), 0))}
                  </td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={lang === 'ur' ? 'نیا خرچہ درج کریں' : 'Record Business Expense'}
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddModalOpen(false)} disabled={saving}>
              {lang === 'ur' ? 'منسوخ کریں' : 'Cancel'}
            </Button>
            <Button onClick={handleSave} disabled={saving || !form.amount}>
              {saving ? '…' : lang === 'ur' ? 'خرچہ محفوظ کریں' : 'Save Expense'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid sm:grid-cols-2 gap-4">
          <Field label={lang === 'ur' ? 'تاریخ' : 'Date'}>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              required
            />
          </Field>

          <Field label={lang === 'ur' ? 'طریقہ ادائیگی' : 'Payment Mode'}>
            <Select
              value={form.payment_mode}
              onChange={(e) => setForm((f) => ({ ...f, payment_mode: e.target.value }))}
            >
              <option value="cash">{lang === 'ur' ? '💵 کیش / نقد رقم' : 'Cash'}</option>
              <option value="bank">{lang === 'ur' ? '🏦 بینک اکاؤنٹ / چیک' : 'Bank Account'}</option>
              <option value="transfer">{lang === 'ur' ? '📱 آن لائن ٹرانسفر (JazzCash / EasyPaisa)' : 'Online Transfer'}</option>
            </Select>
          </Field>

          <div className="sm:col-span-2">
            <Field label={lang === 'ur' ? 'اخراجات کی کیٹیگری' : 'Expense Category'}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
                {EXPENSE_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, category: c.id }))}
                    className={cx(
                      'p-2 rounded-xl border text-start flex items-center gap-2 transition cursor-pointer text-xs',
                      form.category === c.id
                        ? 'border-accent bg-accent/10 font-bold text-accent-strong'
                        : 'border-line dark:border-white/10 text-muted hover:border-gray-400'
                    )}
                  >
                    <span>{c.icon}</span>
                    <span className="truncate">{lang === 'ur' ? c.labelUr : c.labelEn}</span>
                  </button>
                ))}
              </div>
            </Field>
          </div>

          <Field label={lang === 'ur' ? 'رقم (روپے)' : 'Amount (Rs)'}>
            <Input
              type="number"
              min="1"
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
              placeholder="e.g. 1500"
              className="font-mono text-base font-bold"
              required
              autoFocus
            />
          </Field>

          <Field label={lang === 'ur' ? 'ادائیگی بنام (شخص یا ادارہ)' : 'Paid To (Person / Entity)'}>
            <Input
              value={form.paid_to}
              onChange={(e) => setForm((f) => ({ ...f, paid_to: e.target.value }))}
              placeholder={lang === 'ur' ? 'مثلاً مالک مکان، بجلی بل، چائے والا' : 'e.g. Landlord, WAPDA, Tea vendor'}
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label={lang === 'ur' ? 'تفصیل یا نوٹ' : 'Note / Description'}>
              <Input
                value={form.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                placeholder={lang === 'ur' ? 'کوئی اضافی تفصیل درج کریں...' : 'Optional details or bill reference'}
              />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        title={lang === 'ur' ? 'خرچہ حذف کریں؟' : 'Delete Expense?'}
        message={
          lang === 'ur'
            ? `کیا آپ واقعی واؤچر #${toDelete?.voucher_no || toDelete?.id} برائے ${fmtRs(toDelete?.amount)} کو حذف کرنا چاہتے ہیں؟`
            : `Are you sure you want to delete expense voucher #${toDelete?.voucher_no || toDelete?.id} of ${fmtRs(toDelete?.amount)}?`
        }
        loading={deleting}
      />
    </div>
  );
}
