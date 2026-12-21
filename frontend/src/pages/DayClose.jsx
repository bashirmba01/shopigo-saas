/* NAV: path=/day-close labelKey=dc.nav roles=admin,manager packs=all */
/* I18N: {
  "en": {
    "dc.nav": "Day close",
    "dc.title": "Day close",
    "dc.step1": "Count cash",
    "dc.step2": "Expenses",
    "dc.step3": "Summary",
    "dc.back": "Back",
    "dc.next": "Continue",
    "dc.cashSales": "Today's cash sales",
    "dc.expensesToday": "Today's expenses",
    "dc.expected": "Expected in drawer",
    "dc.expectedHint": "Cash sales + khata cash + peesai cash − cash expenses − supplier cash payments",
    "dc.khataCash": "Khata cash received",
    "dc.peesaiCash": "Chakki peesai cash",
    "dc.cashExpenses": "Cash expenses",
    "dc.supplierCash": "Supplier cash payments",
    "dc.counted": "Counted cash",
    "dc.difference": "Difference",
    "dc.match": "Drawer matches",
    "dc.short": "Short",
    "dc.over": "Over",
    "dc.addExpense": "Add expense",
    "dc.category": "Category",
    "dc.amount": "Amount",
    "dc.note": "Note",
    "dc.noExpenses": "No expenses recorded today",
    "dc.save": "Save expense",
    "dc.saved": "Expense saved",
    "dc.deleted": "Expense deleted",
    "dc.deleteConfirm": "Delete this expense?",
    "dc.closeDay": "Close day",
    "dc.closing": "Closing…",
    "dc.closed": "Day closed successfully",
    "dc.alreadyClosed": "This day is already closed. Showing the saved Z-report.",
    "dc.zreport": "Z-Report",
    "dc.date": "Date",
    "dc.print": "Print Z-report",
    "dc.cat.rent": "Rent",
    "dc.cat.salary": "Salary",
    "dc.cat.utility": "Utility",
    "dc.cat.transport": "Transport",
    "dc.cat.other": "Other"
  },
  "ur": {
    "dc.nav": "دن بند کریں",
    "dc.title": "دن بند کریں",
    "dc.step1": "کیش گنیں",
    "dc.step2": "اخراجات",
    "dc.step3": "خلاصہ",
    "dc.back": "پیچھے",
    "dc.next": "جاری رکھیں",
    "dc.cashSales": "آج کی نقد فروخت",
    "dc.expensesToday": "آج کے اخراجات",
    "dc.expected": "دراز میں متوقع رقم",
    "dc.expectedHint": "نقد فروخت + کھاتہ کیش + پسائی کیش − نقد اخراجات − سپلائر کیش ادائیگیاں",
    "dc.khataCash": "کھاتہ کیش وصولی",
    "dc.peesaiCash": "چکی پسائی کیش",
    "dc.cashExpenses": "نقد اخراجات",
    "dc.supplierCash": "سپلائر کیش ادائیگیاں",
    "dc.counted": "گنی ہوئی نقد رقم",
    "dc.difference": "فرق",
    "dc.match": "دراز برابر ہے",
    "dc.short": "کم",
    "dc.over": "زیادہ",
    "dc.addExpense": "اخراج شامل کریں",
    "dc.category": "قسم",
    "dc.amount": "رقم",
    "dc.note": "نوٹ",
    "dc.noExpenses": "آج کوئی اخراج درج نہیں",
    "dc.save": "اخراج محفوظ کریں",
    "dc.saved": "اخراج محفوظ ہو گیا",
    "dc.deleted": "اخراج حذف ہو گیا",
    "dc.deleteConfirm": "کیا یہ اخراج حذف کریں؟",
    "dc.closeDay": "دن بند کریں",
    "dc.closing": "بند ہو رہا ہے…",
    "dc.closed": "دن کامیابی سے بند ہو گیا",
    "dc.alreadyClosed": "یہ دن پہلے ہی بند ہے۔ محفوظ شدہ زیڈ رپورٹ دکھائی جا رہی ہے۔",
    "dc.zreport": "زیڈ رپورٹ",
    "dc.date": "تاریخ",
    "dc.print": "زیڈ رپورٹ پرنٹ کریں",
    "dc.cat.rent": "کرایہ",
    "dc.cat.salary": "تنخواہ",
    "dc.cat.utility": "یوٹیلٹی",
    "dc.cat.transport": "نقل و حمل",
    "dc.cat.other": "دیگر"
  }
} */
import { useEffect, useMemo, useState } from 'react';
import { api, fmtRs, fmtDate, fmtNum } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, ConfirmModal, Skeleton,
  EmptyState, Badge, cx,
} from '../components/ui';
import { IconPlus, IconTrash, IconPrint, IconCash } from '../components/icons';

const STEPS = ['dc.step1', 'dc.step2', 'dc.step3'];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function rowsOf(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

const EXPENSE_CATS = ['cat.rent', 'cat.salary', 'cat.utility', 'cat.transport', 'cat.other'];

export default function DayClose() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);

  const [cashSales, setCashSales] = useState(0);
  const [preview, setPreview] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [counted, setCounted] = useState('');

  const [expOpen, setExpOpen] = useState(false);
  const [expCat, setExpCat] = useState('cat.other');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expMode, setExpMode] = useState('cash');
  const [expPaidTo, setExpPaidTo] = useState('');
  const [expBusy, setExpBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [delBusy, setDelBusy] = useState(false);

  const [closing, setClosing] = useState(false);
  const [zreport, setZreport] = useState(null);
  const [alreadyClosed, setAlreadyClosed] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const today = todayStr();

  const loadAll = async () => {
    try {
      const [daily, expList, close] = await Promise.all([
        api(`/api/reports/daily?from=${today}&to=${today}`).catch(() => []),
        api(`/api/expenses?date=${today}`).catch(() => []),
        api(`/api/day-close?date=${today}`).catch((e) => (e?.status === 404 ? null : null)),
      ]);
      const dr = rowsOf(daily);
      const cashTotal = dr.reduce(
        (sum, r) => sum + (Number(r.cash_sales ?? 0) || 0),
        0
      );
      setCashSales(cashTotal);
      setExpenses(rowsOf(expList));
      // A preview (closed === false) is NOT a Z-report: it carries the
      // expected-cash breakdown the close will record. Only a closed
      // record (counted cash present) jumps to the report step.
      if (close && (close.closed === true || close.counted_cash !== undefined)) {
        setZreport(close);
        setAlreadyClosed(true);
        setStep(2);
      } else if (close && close.expected_cash !== undefined) {
        setPreview(close);
        if (close.cash_sales !== undefined) setCashSales(Number(close.cash_sales) || 0);
      }
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      await loadAll();
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Multi-counter shifts + handover
  const [shifts, setShifts] = useState([]);
  const [shiftForm, setShiftForm] = useState({ counter_name: 'Counter 1', opening_cash: '' });
  const [endForm, setEndForm] = useState({ closing_cash: '', handover_to: '', note: '' });
  const [shiftBusy, setShiftBusy] = useState(false);
  const loadShifts = async () => {
    try {
      const r = await api('/api/shifts?limit=20');
      setShifts(r?.data || []);
    } catch { /* shifts optional on older backends */ }
  };
  useEffect(() => { loadShifts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startShift = async (e) => {
    e?.preventDefault?.();
    setShiftBusy(true);
    try {
      await api('/api/shifts/start', { method: 'POST', body: { counter_name: shiftForm.counter_name, opening_cash: Number(shiftForm.opening_cash) || 0 } });
      toast.success(lang === 'ur' ? 'شفٹ شروع ہو گئی' : 'Shift started');
      setShiftForm({ counter_name: 'Counter 1', opening_cash: '' });
      loadShifts();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setShiftBusy(false);
    }
  };

  const endShift = async (shift) => {
    if (endForm.closing_cash === '') return;
    setShiftBusy(true);
    try {
      const r = await api(`/api/shifts/${shift.id}/end`, {
        method: 'POST',
        body: { closing_cash: Number(endForm.closing_cash), handover_to: endForm.handover_to, note: endForm.note },
      });
      toast.success(`${lang === 'ur' ? 'شفٹ بند' : 'Shift closed'} · ${lang === 'ur' ? 'فرق' : 'Difference'} ${fmtRs(r?.difference ?? 0)}`);
      setEndForm({ closing_cash: '', handover_to: '', note: '' });
      loadShifts();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setShiftBusy(false);
    }
  };

  const expenseTotal = useMemo(
    () => expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [expenses]
  );
  // Only cash-mode expenses leave the drawer; bank/transfer expenses
  // are listed but never deducted from expected cash.
  const cashExpenseTotal = useMemo(
    () => expenses
      .filter((e) => String(e.payment_mode || 'cash').toLowerCase() === 'cash')
      .reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [expenses]
  );
  // The API preview is authoritative (it also counts khata cash,
  // peesai cash and supplier cash payments); the local figure is only
  // a fallback when the preview could not be loaded.
  const expected = preview?.expected_cash !== undefined
    ? Number(preview.expected_cash) || 0
    : cashSales - cashExpenseTotal;
  const countedNum = Number(counted) || 0;
  const diff = countedNum - expected;

  const addExpense = async (e) => {
    e.preventDefault();
    if (!Number(expAmount)) return;
    setExpBusy(true);
    try {
      await api('/api/expenses', {
        method: 'POST',
        body: {
          date: today, category: expCat, amount: Number(expAmount), note: expNote.trim(),
          payment_mode: expMode, paid_to: expPaidTo.trim() || undefined,
        },
      });
      setExpOpen(false);
      setExpCat('cat.other');
      setExpAmount('');
      setExpNote('');
      setExpMode('cash');
      setExpPaidTo('');
      await loadAll();
      toast.success(t('dc.saved'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setExpBusy(false);
    }
  };

  const deleteExpense = async () => {
    if (!toDelete) return;
    setDelBusy(true);
    try {
      await api(`/api/expenses/${toDelete.id}`, { method: 'DELETE' });
      await loadAll();
      toast.success(t('dc.deleted'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDelBusy(false);
      setToDelete(null);
    }
  };

  const closeDay = async () => {
    setClosing(true);
    try {
      const data = await api('/api/day-close', { method: 'POST', body: { counted_cash: countedNum } });
      setZreport(data);
      setAlreadyClosed(false);
      toast.success(t('dc.closed'));
    } catch (err) {
      if (err?.status === 400) {
        // Already closed — load the saved Z-report gracefully.
        const existing = await api(`/api/day-close?date=${today}`).catch(() => null);
        if (existing) {
          setZreport(existing);
          setAlreadyClosed(true);
          toast.success(t('dc.alreadyClosed'));
        } else {
          toast.error(t('dc.alreadyClosed'));
        }
      } else if (err?.message !== 'UNAUTHORIZED') {
        toast.error(err.message);
      }
    } finally {
      setClosing(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 max-w-2xl">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const diffLabel =
    diff === 0 ? t('dc.match') : diff > 0 ? `${t('dc.over')} +${fmtRs(diff)}` : `${t('dc.short')} ${fmtRs(diff)}`;

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100 print:hidden', fontCls)}>
        {t('dc.title')}
      </h1>

      {/* Counter shifts + handover */}
      <div className="card p-5 space-y-4 print:hidden">
        <h2 className="text-base font-bold text-[#111418] dark:text-gray-100">
          {lang === 'ur' ? 'کاؤنٹر شفٹ اور حوالگی' : 'Counter shifts & handover'}
        </h2>
        <form onSubmit={startShift} className="flex flex-wrap gap-2">
          <Input value={shiftForm.counter_name} onChange={(e) => setShiftForm((s) => ({ ...s, counter_name: e.target.value }))}
            placeholder={lang === 'ur' ? 'کاؤنٹر' : 'Counter'} className="w-36" />
          <Input type="number" min="0" value={shiftForm.opening_cash} onChange={(e) => setShiftForm((s) => ({ ...s, opening_cash: e.target.value }))}
            placeholder={lang === 'ur' ? 'ابتدائی نقدی' : 'Opening cash'} className="font-mono w-40" />
          <Button type="submit" variant="secondary" disabled={shiftBusy}>
            {lang === 'ur' ? 'شفٹ شروع کریں' : 'Start shift'}
          </Button>
        </form>
        {shifts.length === 0 ? (
          <p className="text-sm text-muted">{lang === 'ur' ? 'کوئی شفٹ نہیں۔' : 'No shifts yet.'}</p>
        ) : (
          <div className="space-y-2">
            {shifts.map((s) => (
              <div key={s.id} className="rounded-[12px] border border-line dark:border-white/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#111418] dark:text-gray-100">
                    {s.counter_name} · {s.cashier_name || '—'}
                    <span className={cx('ms-2 inline-flex px-2 py-0.5 rounded-full text-xs font-bold', s.status === 'open' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-gray-500/10 text-muted')}>
                      {s.status === 'open' ? (lang === 'ur' ? 'کھلی' : 'Open') : (lang === 'ur' ? 'بند' : 'Closed')}
                    </span>
                  </div>
                  <div className="text-sm text-muted font-mono">{fmtDate(s.started_at)}</div>
                </div>
                <div className="text-sm mt-1 font-mono">
                  {lang === 'ur' ? 'ابتدائی' : 'Opening'} {fmtRs(s.opening_cash)}
                  {s.status === 'closed' && (
                    <> · {lang === 'ur' ? 'متوقع' : 'Expected'} {fmtRs(s.expected_cash)} · {lang === 'ur' ? 'گنی گئی' : 'Counted'} {fmtRs(s.closing_cash)} · {lang === 'ur' ? 'فرق' : 'Diff'} {fmtRs(s.difference)} · {fmtNum(s.sales_count)} {lang === 'ur' ? 'بل' : 'bills'} · {fmtRs(s.total_sales)}{s.handover_to ? ` · → ${s.handover_to}` : ''}</>
                  )}
                </div>
                {s.status === 'open' && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    <Input type="number" min="0" value={endForm.closing_cash} onChange={(e) => setEndForm((f) => ({ ...f, closing_cash: e.target.value }))}
                      placeholder={lang === 'ur' ? 'گنی گئی نقدی' : 'Counted cash'} className="font-mono w-40" />
                    <Input value={endForm.handover_to} onChange={(e) => setEndForm((f) => ({ ...f, handover_to: e.target.value }))}
                      placeholder={lang === 'ur' ? 'حوالے کس کو' : 'Handover to'} className="w-40" />
                    <Input value={endForm.note} onChange={(e) => setEndForm((f) => ({ ...f, note: e.target.value }))}
                      placeholder={lang === 'ur' ? 'نوٹ' : 'Note'} className="flex-1 min-w-[120px]" />
                    <Button variant="secondary" disabled={shiftBusy || endForm.closing_cash === ''} onClick={() => endShift(s)}>
                      {lang === 'ur' ? 'شفٹ بند کریں' : 'End shift'}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Progress */}
      <div className="print:hidden">
        <div className="flex items-center justify-between gap-2 mb-2">
          {STEPS.map((key, i) => (
            <span key={key} className={cx('text-xs font-bold', i <= step ? 'text-accent-strong' : 'text-muted')}>
              <span className={fontCls}>{t(key)}</span>
            </span>
          ))}
        </div>
        <div className="h-2 rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden" dir="ltr">
          <div
            className="h-full bg-accent rounded-full transition-all duration-300"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {step === 0 && (
        <div className="card p-6 space-y-5 print:hidden">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-[12px] bg-gray-50 dark:bg-white/5 p-4">
              <p className={cx('text-sm text-muted mb-1', fontCls)}>{t('dc.cashSales')}</p>
              <p className="text-2xl font-extrabold font-mono text-[#111418] dark:text-gray-100">{fmtRs(cashSales)}</p>
            </div>
            <div className="rounded-[12px] bg-gray-50 dark:bg-white/5 p-4">
              <p className={cx('text-sm text-muted mb-1', fontCls)}>{t('dc.expensesToday')}</p>
              <p className="text-2xl font-extrabold font-mono text-[#111418] dark:text-gray-100">{fmtRs(expenseTotal)}</p>
            </div>
          </div>

          <div className={cx(
            'rounded-[12px] border-2 p-4',
            expected < 0 ? 'border-rose-400 dark:border-rose-500/60 bg-rose-50 dark:bg-rose-500/10' : 'border-accent'
          )}>
            <p className={cx('text-sm text-muted mb-1', fontCls)}>{t('dc.expected')}</p>
            <p className={cx(
              'text-3xl font-extrabold font-mono',
              expected < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-accent-dark dark:text-accent-strong'
            )}>{fmtRs(expected)}</p>
            <p className={cx('text-xs text-muted mt-1', fontCls)}>{t('dc.expectedHint')}</p>
            {preview && (
              <div className="mt-3 space-y-1 text-sm">
                {[
                  ['dc.cashSales', preview.cash_sales, '+'],
                  ['dc.khataCash', preview.khata_cash, '+'],
                  ['dc.peesaiCash', preview.peesai_cash, '+'],
                  ['dc.cashExpenses', preview.cash_expenses, '−'],
                  ['dc.supplierCash', preview.supplier_cash_payments, '−'],
                ].filter(([, v]) => Number(v) > 0).map(([key, v, sign]) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className={cx('text-muted', fontCls)}>{t(key)}</span>
                    <span className="font-mono font-bold text-[#111418] dark:text-gray-100">{sign} {fmtRs(v)}</span>
                  </div>
                ))}
              </div>
            )}
            {expected < 0 && (
              <p className={cx('text-xs font-bold text-rose-600 dark:text-rose-400 mt-1', fontCls)}>
                {lang === 'ur' ? 'اخراجات نقد فروخت سے زیادہ ہیں — دراز میں رقم منفی ہے' : lang === 'ur-roman' ? 'Kharcha naqd sale se zyada hai — drawer minus me hai' : 'Expenses exceed cash sales — the drawer is negative'}
              </p>
            )}
          </div>

          <Field label={t('dc.counted')}>
            <Input
              type="number" min="0" inputMode="decimal"
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
              placeholder="0"
              className="font-mono text-2xl py-4"
              dir="ltr"
              autoFocus
            />
          </Field>

          {counted !== '' && (
            <div className={cx(
              'flex items-center justify-between p-4 rounded-[12px] border',
              diff === 0
                ? 'border-green-200 dark:border-green-500/30 bg-green-50 dark:bg-green-500/10'
                : diff < 0
                  ? 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10'
                  : 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10'
            )}>
              <span className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>{t('dc.difference')}</span>
              <Badge tone={diff === 0 ? 'green' : diff < 0 ? 'red' : 'amber'}>{diffLabel}</Badge>
            </div>
          )}

          <div className="flex justify-end">
            <Button onClick={() => setStep(1)}>{t('dc.next')}</Button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="card p-6 space-y-4 print:hidden">
          <div className="flex items-center justify-between">
            <h2 className={cx('text-lg font-bold text-[#111418] dark:text-gray-100', fontCls)}>
              {t('dc.step2')} · <span className="font-mono">{fmtRs(expenseTotal)}</span>
            </h2>
            <Button variant="secondary" onClick={() => setExpOpen(true)}>
              <IconPlus className="w-5 h-5" /> {t('dc.addExpense')}
            </Button>
          </div>

          {expenses.length === 0 ? (
            <EmptyState
              icon={<IconCash className="w-7 h-7" />}
              title={t('dc.noExpenses')}
              message=""
              actionLabel={t('dc.addExpense')}
              onAction={() => setExpOpen(true)}
            />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-white/10 rounded-[10px] border border-[#E5E7EB] dark:border-white/10">
              {expenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>
                      {(() => {
                        const raw = String(e.category || 'other');
                        const key = raw.startsWith('dc.') ? raw : raw.startsWith('cat.') ? `dc.${raw}` : `dc.cat.${raw.toLowerCase()}`;
                        const tr = t(key);
                        return tr && tr !== key ? tr : raw.replace(/^cat\./i, '');
                      })()}
                    </p>
                    {e.note && <p className="text-sm text-muted">{e.note}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-[#111418] dark:text-gray-100">{fmtRs(e.amount)}</span>
                    <button
                      type="button"
                      onClick={() => window.open(`/print/voucher/expense/${e.id}`, '_blank', 'noopener')}
                      aria-label={t('dc.printVoucher')}
                      title={t('dc.printVoucher')}
                      className="w-9 h-9 grid place-items-center rounded-[8px] text-muted hover:text-accent-strong hover:bg-blue-50 dark:hover:bg-blue-500/10"
                    >
                      <IconPrint className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToDelete(e)}
                      aria-label="Delete expense"
                      className="w-9 h-9 grid place-items-center rounded-[8px] text-muted hover:text-danger hover:bg-red-50 dark:hover:bg-red-500/10"
                    >
                      <IconTrash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button variant="secondary" onClick={() => setStep(0)}>{t('dc.back')}</Button>
            <Button onClick={() => setStep(2)}>{t('dc.next')}</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          {!zreport ? (
            <div className="card p-6 space-y-5 print:hidden">
              <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 divide-y divide-[#E5E7EB] dark:divide-white/10">
                {[
                  [t('dc.cashSales'), fmtRs(cashSales)],
                  [t('dc.expensesToday'), fmtRs(expenseTotal)],
                  [t('dc.expected'), fmtRs(expected)],
                  [t('dc.counted'), fmtRs(countedNum)],
                  [t('dc.difference'), diffLabel],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between px-4 py-3">
                    <span className={cx('text-sm text-muted', fontCls)}>{label}</span>
                    <span className="font-bold font-mono text-[#111418] dark:text-gray-100">{value}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <Button variant="secondary" onClick={() => setStep(1)}>{t('dc.back')}</Button>
                <Button onClick={closeDay} disabled={closing || counted === ''}>
                  {closing ? t('dc.closing') : t('dc.closeDay')}
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <div id="receipt-print-area" className="print-doc">
                <div className="card p-6 font-mono text-sm">
                  <div className="text-center mb-4">
                    <h2 className={cx('font-sans text-lg font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                      {t('dc.zreport')}
                    </h2>
                    <p className="text-muted">
                      {t('dc.date')}: {zreport.date ? fmtDate(zreport.date) : fmtDate(today)}
                    </p>
                  </div>
                  <div className="space-y-2 text-[#111418] dark:text-gray-100">
                    <div className="flex justify-between">
                      <span>{t('dc.expected')}</span>
                      <span className="tabular-nums">{fmtRs(zreport.expected_cash ?? expected)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>{t('dc.counted')}</span>
                      <span className="tabular-nums">{fmtRs(zreport.counted_cash ?? countedNum)}</span>
                    </div>
                    <div className="flex justify-between font-bold border-t border-dashed border-[#D1D5DB] dark:border-white/20 pt-2">
                      <span>{t('dc.difference')}</span>
                      <span className="tabular-nums">{fmtRs(zreport.difference ?? diff)}</span>
                    </div>
                  </div>
                  {alreadyClosed && (
                    <p className={cx('font-sans text-xs text-muted text-center mt-4', fontCls)}>
                      {t('dc.alreadyClosed')}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 mt-4 print:hidden">
                <Button variant="secondary" onClick={() => window.print()}>
                  <IconPrint className="w-5 h-5" /> {t('dc.print')}
                </Button>
                <Button
                  onClick={() => {
                    const msg = [
                      `📊 *Shopigo EOD Z-Report (${zreport.date || today})*`,
                      `💰 Cash Sales: ${fmtRs(zreport.cash_sales ?? cashSales)}`,
                      `📦 Total Sales: ${fmtRs(zreport.total_sales ?? cashSales)}`,
                      `💸 Expenses: ${fmtRs(zreport.expenses_total ?? expenseTotal)}`,
                      `🏦 Expected Drawer: ${fmtRs(zreport.expected_cash ?? expected)}`,
                      `💵 Counted Cash: ${fmtRs(zreport.counted_cash ?? countedNum)}`,
                      `⚖️ Difference: ${fmtRs(zreport.difference ?? diff)}`,
                    ].join('\n');
                    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
                  }}
                >
                  💬 {lang === 'ur' ? 'مالک کو واٹس ایپ رپورٹ بھیجیں' : 'WhatsApp Owner EOD Summary'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add expense modal */}
      <Modal open={expOpen} onClose={() => setExpOpen(false)} title={t('dc.addExpense')}>
        <form onSubmit={addExpense} className="space-y-4">
          <Field label={t('dc.category')}>
            <Select value={expCat} onChange={(e) => setExpCat(e.target.value)}>
              {EXPENSE_CATS.map((c) => (
                <option key={c} value={c}>{t(`dc.${c}`)}</option>
              ))}
            </Select>
          </Field>
          <Field label={t('dc.amount')}>
            <Input
              type="number" min="0" inputMode="decimal"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              className="font-mono" dir="ltr" autoFocus required
            />
          </Field>
          <Field label={t('dc.note')}>
            <Input value={expNote} onChange={(e) => setExpNote(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('dc.paymentMode')}>
              <Select value={expMode} onChange={(e) => setExpMode(e.target.value)}>
                <option value="cash">{t('vch.cash')}</option>
                <option value="bank">{t('vch.bank')}</option>
                <option value="transfer">{t('vch.transfer')}</option>
              </Select>
            </Field>
            <Field label={t('dc.paidTo')}>
              <Input value={expPaidTo} onChange={(e) => setExpPaidTo(e.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setExpOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={expBusy || !Number(expAmount)}>
              {expBusy ? '…' : t('dc.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={!!toDelete}
        title={t('dc.step2')}
        message={t('dc.deleteConfirm')}
        confirmLabel="Delete"
        danger
        busy={delBusy}
        onConfirm={deleteExpense}
        onClose={() => setToDelete(null)}
      />
    </div>
  );
}
