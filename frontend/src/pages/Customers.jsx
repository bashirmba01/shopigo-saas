/* NAV: path=/customers labelKey=nav.customers roles=admin,manager,cashier packs=all */
/* I18N: {
  "en": {
    "cust.title": "Customers",
    "cust.search": "Search customers…",
    "cust.add": "Add customer",
    "cust.edit": "Edit customer",
    "cust.name": "Name",
    "cust.phone": "Phone",
    "cust.address": "Address",
    "cust.creditLimit": "Credit limit",
    "cust.balance": "Receivable",
    "cust.points": "Points",
    "cust.loyaltyPoints": "Loyalty points",
    "cust.noCustomers": "No customers yet",
    "cust.noCustomersHint": "Add customers to track khata balances and loyalty points.",
    "cust.saved": "Customer saved",
    "cust.deleted": "Customer deleted",
    "cust.confirmDelete": "Delete customer?",
    "cust.confirmDeleteMsg": "This customer will be removed. Ledger history is kept by the backend.",
    "cust.ledger": "Khata ledger",
    "cust.date": "Date",
    "cust.ref": "Ref",
    "cust.description": "Description",
    "cust.debit": "Debit",
    "cust.credit": "Credit",
    "cust.runningBalance": "Balance",
    "cust.noLedger": "No ledger entries yet.",
    "cust.addPayment": "Add payment",
    "cust.payNow": "Record payment",
    "cust.paymentSaved": "Payment recorded",
    "cust.amount": "Amount",
    "cust.note": "Note",
    "cust.printStatement": "Print statement",
    "cust.print": "Print",
    "cust.close": "Close",
    "cust.statement": "Account statement",
    "cust.whatsapp": "WhatsApp",
    "cust.overLimit": "Over credit limit!",
    "cust.overLimitMsg": "Balance exceeds the credit limit. New credit sales will warn at POS.",
    "cust.creditUsed": "Credit used",
    "cust.of": "of",
    "cust.totalDebit": "Total debit",
    "cust.totalCredit": "Total credit",
    "cust.generatedOn": "Generated on",
    "cust.noLimit": "No limit set",
    "cust.openingBalance": "Opening balance",
    "cust.advance": "Advance (customer paid extra)"
  },
  "ur": {
    "cust.title": "گاہک",
    "cust.search": "گاہک تلاش کریں…",
    "cust.add": "نیا گاہک شامل کریں",
    "cust.edit": "گاہک میں ترمیم",
    "cust.name": "نام",
    "cust.phone": "فون نمبر",
    "cust.address": "پتہ",
    "cust.creditLimit": "ادھار کی حد",
    "cust.balance": "قابلِ وصول رقم",
    "cust.points": "پوائنٹس",
    "cust.loyaltyPoints": "لائلٹی پوائنٹس",
    "cust.noCustomers": "ابھی کوئی گاہک نہیں",
    "cust.noCustomersHint": "کھاتے کے بیلنس اور لائلٹی پوائنٹس کا حساب رکھنے کے لیے گاہک شامل کریں۔",
    "cust.saved": "گاہک محفوظ ہو گیا",
    "cust.deleted": "گاہک حذف کر دیا گیا",
    "cust.confirmDelete": "گاہک حذف کریں؟",
    "cust.confirmDeleteMsg": "یہ گاہک ہٹا دیا جائے گا۔ کھاتے کا پرانا ریکارڈ محفوظ رہے گا۔",
    "cust.ledger": "کھاتہ لیجر",
    "cust.date": "تاریخ",
    "cust.ref": "حوالہ",
    "cust.description": "تفصیل",
    "cust.debit": "ڈیبٹ",
    "cust.credit": "کریڈٹ",
    "cust.runningBalance": "بیلنس",
    "cust.noLedger": "ابھی کوئی لیجر اندراج نہیں۔",
    "cust.addPayment": "ادائیگی شامل کریں",
    "cust.payNow": "ادائیگی درج کریں",
    "cust.paymentSaved": "ادائیگی درج ہو گئی",
    "cust.amount": "رقم",
    "cust.note": "نوٹ",
    "cust.printStatement": "اسٹیٹمنٹ پرنٹ کریں",
    "cust.print": "پرنٹ",
    "cust.close": "بند کریں",
    "cust.statement": "اکاؤنٹ اسٹیٹمنٹ",
    "cust.whatsapp": "واٹس ایپ",
    "cust.overLimit": "ادھار کی حد سے تجاوز!",
    "cust.overLimitMsg": "بیلنس ادھار کی حد سے بڑھ گیا ہے۔ POS پر نئی ادھار فروخت پر وارننگ آئے گی۔",
    "cust.creditUsed": "استعمال شدہ ادھار",
    "cust.of": "از",
    "cust.totalDebit": "کل ڈیبٹ",
    "cust.totalCredit": "کل کریڈٹ",
    "cust.generatedOn": "تاریخِ اجراء",
    "cust.noLimit": "حد مقرر نہیں",
    "cust.openingBalance": "ابتدائی بیلنس",
    "cust.advance": "ایڈوانس (گاہک نے اضافی ادائیگی کی)"
  }
} */

import { useEffect, useMemo, useState } from 'react';
import { api, fmtRs, fmtNum, fmtDate, fmtDateTime, importApi, uploadsApi, proofSrc } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Modal, ConfirmModal, Skeleton, TableSkeleton,
  EmptyState, Badge, StatCard, AlertInline, cx,
} from '../components/ui';
import { useWindowedList } from '../utils/windowing';
import { IconPlus, IconSearch, IconUser, IconCash, IconPrint, IconCheck } from '../components/icons';
import { ImportModal } from '../components/ImportModal';
import { toWaNumber, waLink } from '../utils/waUtils';

const EMPTY_FORM = { name: '', phone: '', address: '', credit_limit: '' };

// Running balance reconciled against the customer's stored balance:
// seeded/opening khata may have no (or partial) ledger rows, so the gap
// becomes an explicit opening entry and the last running figure always
// equals the balance shown in the list. Backend/fallback already send
// an OPENING row in that case — don't double-count it.
function reconcileLedger(customer, ledger, openingLabel) {
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const sorted = [...(ledger || [])].sort((a, b) =>
    new Date(a.date || a.created_at) - new Date(b.date || b.created_at));
  const hasOpening = sorted.some((e) => e.opening || e.ref === 'OPENING');
  const ledgerNet = r2(sorted.reduce((s, e) => s + (Number(e.debit) || 0) - (Number(e.credit) || 0), 0));
  const opening = hasOpening ? 0 : r2((Number(customer?.balance ?? customer?.current_balance ?? 0)) - ledgerNet);
  let running = opening;
  const rows = sorted.map((e) => {
    running = r2(running + (Number(e.debit) || 0) - (Number(e.credit) || 0));
    return { ...e, running };
  });
  if (opening !== 0) {
    rows.unshift({
      id: 'opening', date: customer?.created_at || null, ref: 'OPENING',
      description: openingLabel, debit: opening > 0 ? opening : 0,
      credit: opening < 0 ? -opening : 0, running: opening, opening: true,
    });
  }
  return rows;
}


function StatementDoc({ customer, ledger, t }) {
  const rows = useMemo(
    () => reconcileLedger(customer, ledger, t('cust.openingBalance')),
    [customer, ledger, t]
  );
  const totalDebit = rows.reduce((a, r) => a + Number(r.debit || 0), 0);
  const totalCredit = rows.reduce((a, r) => a + Number(r.credit || 0), 0);
  const balance = rows.length ? rows[rows.length - 1].running : Number(customer?.balance ?? 0);

  return (
    <div id="receipt-print-area" className="print-doc bg-white text-black p-4 sm:p-6 rounded-[8px]">
      <div className="text-center border-b border-black/20 pb-4 mb-4">
        <h2 className="text-xl font-extrabold">{t('cust.statement')}</h2>
        <p className="font-bold mt-1">{customer?.name}</p>
        {customer?.phone && <p className="text-sm font-mono">{customer.phone}</p>}
        <p className="text-xs text-black/60 mt-1">
          {t('cust.generatedOn')}: {fmtDateTime(new Date().toISOString())}
        </p>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[520px] print:min-w-0 text-sm">
        <thead>
          <tr className="border-b border-black/20 text-start">
            <th className="text-start py-2 font-bold">{t('cust.date')}</th>
            <th className="text-start py-2 font-bold">{t('cust.description')}</th>
            <th className="text-end py-2 font-bold">{t('cust.debit')}</th>
            <th className="text-end py-2 font-bold">{t('cust.credit')}</th>
            <th className="text-end py-2 font-bold">{t('cust.runningBalance')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i} className="border-b border-black/10">
              <td className="py-1.5">{fmtDate(r.date || r.created_at)}</td>
              <td className="py-1.5">{r.description || r.ref || '—'}</td>
              <td className="py-1.5 text-end font-mono">{r.debit ? fmtNum(r.debit) : '—'}</td>
              <td className="py-1.5 text-end font-mono">{r.credit ? fmtNum(r.credit) : '—'}</td>
              <td className="py-1.5 text-end font-mono font-bold">{fmtNum(r.running)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="flex justify-end mt-4">
        <div className="text-sm space-y-1 min-w-[220px]">
          <div className="flex justify-between"><span>{t('cust.totalDebit')}</span><strong className="font-mono">{fmtRs(totalDebit)}</strong></div>
          <div className="flex justify-between"><span>{t('cust.totalCredit')}</span><strong className="font-mono">{fmtRs(totalCredit)}</strong></div>
          <div className="flex justify-between text-base border-t border-black/20 pt-1">
            <span className="font-bold">{t('cust.balance')}</span><strong className="font-mono">{fmtRs(balance)}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Customers() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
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
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', ref: '', note: '', method: 'cash' });
  const [paying, setPaying] = useState(false);
  // Khata proof (cheque/bill photo) attached to a payment or ledger entry.
  const [proofFile, setProofFile] = useState(null);
  const [proofType, setProofType] = useState('cheque');
  const [proofPreview, setProofPreview] = useState('');
  const [proofView, setProofView] = useState(null); // {url, type}
  const [attachEntry, setAttachEntry] = useState(null); // ledger entry getting a proof
  const [attachFile, setAttachFile] = useState(null);
  const [attachType, setAttachType] = useState('cheque');
  const [attaching, setAttaching] = useState(false);
  const [stmtOpen, setStmtOpen] = useState(false);

  // Bulk udhar reminders: id -> true for selected rows.
  const [selected, setSelected] = useState({});
  const [sendingReminders, setSendingReminders] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim().toLowerCase()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/api/customers');
      setCustomers(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => customers.filter((c) => {
    if (!debounced) return true;
    return (c.name || '').toLowerCase().includes(debounced) ||
      (c.phone || '').includes(debounced);
  }), [customers, debounced]);

  const {
    visible: windowedCustomers,
    hasMore: customersHasMore,
    loadMore: loadMoreCustomers,
    sentinelRef: customersSentinelRef,
  } = useWindowedList(visible, { step: 50, resetKey: debounced });

  const sendUdharReminders = async () => {
    const ids = Object.keys(selected).filter((k) => selected[k]);
    if (!ids.length) return;
    setSendingReminders(true);
    try {
      const r = await api('/api/alerts/udhar-reminder', { method: 'POST', body: { customer_ids: ids } });
      const skipped = (r?.skipped || []).length;
      if (ids.length === 1) {
        const targetCust = customers.find((c) => String(c.id) === String(ids[0]));
        if (targetCust?.phone) {
          const msg = `${lang === 'ur' ? 'السلام علیکم' : 'Assalam-o-Alaikum'} ${targetCust.name}, ${lang === 'ur' ? 'آپ کے ذمہ کھاتہ بقایا رقم' : 'your pending khata balance is'} ${fmtRs(targetCust.balance ?? 0)}.`;
          const url = waLink(targetCust.phone, msg);
          if (url) window.open(url, '_blank');
        }
      }
      toast.success(`${r?.queued || 0} ${t('alerts.udharDone')}${skipped ? ` · ${skipped} ${t('alerts.udharSkipped')}` : ''}`);
      setSelected({});
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSendingReminders(false);
    }
  };

  const selectable = visible.filter((c) => Number(c.balance ?? 0) > 0);
  const selectedCount = Object.keys(selected).filter((k) => selected[k]).length;
  const allChecked = selectable.length > 0 && selectable.every((c) => selected[c.id]);
  const toggleAll = () => {
    if (allChecked) setSelected({});
    else setSelected(Object.fromEntries(selectable.map((c) => [c.id, true])));
  };
  const toggleOne = (id) => setSelected((s) => ({ ...s, [id]: !s[id] }));

  const openAdd = () => { setEditing(null); setForm(EMPTY_FORM); setFormOpen(true); };
  const openEdit = (c) => {
    setEditing(c);
    setForm({
      name: c.name || '', phone: c.phone || '', address: c.address || '',
      credit_limit: c.credit_limit ?? '',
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
        credit_limit: form.credit_limit === '' ? 0 : Number(form.credit_limit) || 0,
      };
      if (editing) await api(`/api/customers/${editing.id}`, { method: 'PUT', body: payload });
      else await api('/api/customers', { method: 'POST', body: payload });
      setFormOpen(false);
      toast.success(t('cust.saved'));
      load();
      if (editing?.id && detail?.customer?.id === editing.id) openDetail(editing.id);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const isWalkInCustomer = (c) => {
    const nm = String(c?.name || '').toLowerCase().trim();
    return Boolean(c?.is_walkin) || c?.id === 'cust_walkin' || nm === 'walk-in' || nm === 'walk-in customer';
  };

  const doDelete = async () => {
    if (!toDelete) return;
    if (isWalkInCustomer(toDelete)) {
      toast.error(lang === 'ur' ? 'سسٹم واک ان گاہک کو حذف نہیں کیا جا سکتا' : 'System Walk-in Customer cannot be deleted');
      setToDelete(null);
      return;
    }
    setDeleting(true);
    try {
      await api(`/api/customers/${toDelete.id}`, { method: 'DELETE' });
      setToDelete(null);
      toast.success(t('cust.deleted'));
      load();
      if (detail?.customer?.id === toDelete.id) setDetail(null);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const [loyalty, setLoyalty] = useState(null);
  const [loyaltyAdj, setLoyaltyAdj] = useState({ points: '', note: '' });
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);

  const openDetail = async (id) => {
    setDetailLoading(true);
    try {
      const res = await api(`/api/customers/${id}`);
      setDetail(res);
      api(`/api/loyalty/${id}`).then(setLoyalty).catch(() => setLoyalty(null));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const adjustLoyalty = async (e) => {
    e?.preventDefault?.();
    const cid = detail?.customer?.id;
    const pts = Math.trunc(Number(loyaltyAdj.points) || 0);
    if (!cid || !pts) return;
    setLoyaltyBusy(true);
    try {
      const r = await api(`/api/loyalty/${cid}/adjust`, { method: 'POST', body: { points: pts, note: loyaltyAdj.note } });
      toast.success(lang === 'ur' ? `پوائنٹس اپ ڈیٹ: ${fmtNum(r?.balance ?? 0)}` : `Points updated: ${fmtNum(r?.balance ?? 0)}`);
      setLoyaltyAdj({ points: '', note: '' });
      api(`/api/loyalty/${cid}`).then(setLoyalty).catch(() => {});
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoyaltyBusy(false);
    }
  };

  const pickProof = (file, setFile, setPreview) => {
    setFile(file || null);
    if (setPreview) {
      if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => setPreview(String(reader.result || ''));
        reader.readAsDataURL(file);
      } else {
        setPreview('');
      }
    }
  };

  const savePayment = async (e) => {
    e?.preventDefault?.();
    if (!detail?.customer?.id) return;
    setPaying(true);
    try {
      // Upload the proof photo first (tenant-scoped server storage);
      // the payment then records its URL so ledger + statement agree.
      let proofUrl = null;
      if (proofFile) {
        const up = await uploadsApi.uploadProof(proofFile);
        proofUrl = up?.url || null;
        if (!proofUrl) throw new Error(t('cust.proofFailed'));
      }
      await api(`/api/customers/${detail.customer.id}/pay`, {
        method: 'POST',
        body: {
          amount: Number(payForm.amount) || 0,
          ref: payForm.ref.trim(),
          note: payForm.note.trim(),
          method: payForm.method,
          ...(proofUrl ? { proof_url: proofUrl, proof_type: proofType } : {}),
        },
      });
      setPayOpen(false);
      setPayForm({ amount: '', ref: '', note: '', method: 'cash' });
      setProofFile(null);
      setProofPreview('');
      toast.success(t('cust.paymentSaved'));
      openDetail(detail.customer.id);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const saveAttachProof = async (e) => {
    e?.preventDefault?.();
    if (!detail?.customer?.id || !attachEntry?.id || !attachFile) return;
    setAttaching(true);
    try {
      const up = await uploadsApi.uploadProof(attachFile);
      if (!up?.url) throw new Error(t('cust.proofFailed'));
      await api(`/api/customers/${detail.customer.id}/ledger/${attachEntry.id}/proof`, {
        method: 'POST',
        body: { proof_url: up.url, proof_type: attachType },
      });
      setAttachEntry(null);
      setAttachFile(null);
      toast.success(t('cust.proofSaved'));
      openDetail(detail.customer.id);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setAttaching(false);
    }
  };

  const proofTypeLabel = (type) => t(
    type === 'cheque' ? 'cust.proofCheque'
      : type === 'bill' ? 'cust.proofBill'
        : type === 'receipt' ? 'cust.proofReceipt'
          : 'cust.proofOther'
  );

  const customer = detail?.customer;
  const ledger = detail?.ledger || [];
  const ledgerRows = useMemo(
    () => reconcileLedger(customer, ledger, t('cust.openingBalance')),
    [customer, ledger, t]
  );
  const balance = ledgerRows.length
    ? ledgerRows[ledgerRows.length - 1].running
    : Number(customer?.balance ?? 0);
  const limit = Number(customer?.credit_limit ?? 0);
  const overLimit = limit > 0 && balance > limit;
  const pct = limit > 0 ? Math.max(0, Math.min(100, (balance / limit) * 100)) : 0;

  const whatsappStatement = () => {
    const lines = [
      `*${t('cust.statement')} — ${customer?.name}*`,
      `${t('cust.balance')}: ${fmtRs(balance)}`,
      '',
      ...ledgerRows.slice(-10).map((r) =>
        `${fmtDate(r.date || r.created_at)} · ${r.description || r.ref || ''} · ${r.debit ? `-${fmtNum(r.debit)}` : `+${fmtNum(r.credit)}`} · ${fmtNum(r.running)}${r.proof_url ? ` · ${t('cust.proof')}: ${proofTypeLabel(r.proof_type)}` : ''}`),
    ];
    const url = `https://wa.me/${toWaNumber(customer?.phone)}?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener');
  };

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>{t('cust.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setImportOpen(true)}>
            Import Excel
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                toast.success('Downloading customer directory...');
                await importApi.export('customers', { format: 'xlsx' });
              } catch (err) {
                toast.error(err.message || 'Export failed');
              }
            }}
          >
            Export Excel
          </Button>
          <Button onClick={openAdd}>
            <IconPlus className="w-5 h-5" /> {t('cust.add')}
          </Button>
        </div>
      </div>

      {/* Khata & Aging Summary Strip */}
      {!loading && customers.length > 0 && (() => {
        const totalRec = customers.reduce((s, c) => s + Number(c.balance ?? 0), 0);
        const over30 = customers.reduce((s, c) => s + Number(c.aging?.bucket_31_60 || 0) + Number(c.aging?.bucket_60_plus || 0), 0);
        const overLimCount = customers.filter((c) => Number(c.credit_limit || 0) > 0 && Number(c.balance || 0) > Number(c.credit_limit || 0)).length;
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="card p-3.5">
              <div className="text-[11px] font-bold text-muted uppercase">{lang === 'ur' ? 'کل کھاتہ گاہک' : 'Active Accounts'}</div>
              <div className="text-xl font-extrabold font-mono mt-1">{customers.length}</div>
            </div>
            <div className="card p-3.5 border-amber-500/30 bg-amber-500/5">
              <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">{lang === 'ur' ? 'کل قابلِ وصول ادھار' : 'Total Receivable'}</div>
              <div className="text-xl font-extrabold font-mono text-amber-700 dark:text-amber-300 mt-1">{fmtRs(totalRec)}</div>
            </div>
            <div className="card p-3.5 border-rose-500/30 bg-rose-500/5">
              <div className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase">{lang === 'ur' ? '30+ دن پرانا ادھار' : 'Overdue (30+ Days)'}</div>
              <div className="text-xl font-extrabold font-mono text-rose-600 dark:text-rose-400 mt-1">{fmtRs(over30)}</div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] font-bold text-muted uppercase">{lang === 'ur' ? 'حد سے تجاوز' : 'Over Credit Limit'}</div>
              <div className="text-xl font-extrabold font-mono text-danger mt-1">{overLimCount}</div>
            </div>
          </div>
        );
      })()}

      <div className="card p-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative w-full sm:max-w-md flex-1 min-w-0">
            <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('cust.search')} className="ps-10 w-full" />
          </div>
          {selectedCount > 0 && (
            <Button onClick={sendUdharReminders} disabled={sendingReminders}>
              {sendingReminders ? '…' : `${t('alerts.udharSend')} (${selectedCount})`}
            </Button>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={5} className="border-0 shadow-none" />
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IconUser className="w-7 h-7" />}
              title={t('cust.noCustomers')}
              message={t('cust.noCustomersHint')}
              actionLabel={t('cust.add')}
              onAction={openAdd}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th w-10">
                    <label className="inline-flex p-2.5 -m-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={toggleAll}
                        aria-label={t('alerts.selectHint')}
                        className="w-6 h-6 accent-[#0ea5e9] cursor-pointer"
                      />
                    </label>
                  </th>
                  <th className="th">{t('cust.name')}</th>
                  <th className="th">{t('cust.phone')}</th>
                  <th className="th text-end">{t('cust.balance')}</th>
                  <th className="th text-end">{t('cust.points')}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {windowedCustomers.map((c) => {
                  const bal = Number(c.balance ?? 0);
                  const lim = Number(c.credit_limit ?? 0);
                  const over = lim > 0 && bal > lim;
                  return (
                    <tr key={c.id} onClick={() => openDetail(c.id)}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition cursor-pointer">
                      <td className="td !py-3" onClick={(e) => e.stopPropagation()}>
                        <label className="inline-flex p-2.5 -m-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!selected[c.id]}
                            disabled={bal <= 0}
                            onChange={() => toggleOne(c.id)}
                            aria-label={c.name}
                            className="w-6 h-6 accent-[#0ea5e9] disabled:opacity-30 cursor-pointer"
                          />
                        </label>
                      </td>
                      <td className="td">
                        <div className="font-bold text-[#111418] dark:text-gray-100">{c.name}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {over && <Badge tone="red">{t('cust.overLimit')}</Badge>}
                          {bal > 0 && Number(c.aging?.oldest_days || 0) > 0 && (
                            <span className={cx(
                              'text-[10px] font-mono font-bold px-1.5 py-0.5 rounded',
                              c.aging.bucket_60_plus > 0 ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' :
                              c.aging.bucket_31_60 > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' :
                              'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            )}>
                              {c.aging.oldest_days}d aging
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="td font-mono text-sm">{c.phone || '—'}</td>
                      <td className={cx('td text-end font-mono font-bold', over && 'text-danger')}>
                        {fmtRs(bal)}
                      </td>
                      <td className="td text-end font-mono">{fmtNum(c.loyalty_points ?? c.points ?? 0)}</td>
                      <td className="td text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {bal > 0 && toWaNumber(c.phone) && (
                          <button
                            onClick={() => {
                              const msg = lang === 'ur'
                                ? `السلام علیکم ${c.name}، آپ کے کھاتے میں ${fmtRs(bal)} واجب الادا ہیں۔ برائے مہربانی ادائیگی جلد کر دیں۔ شکریہ!`
                                : `Assalam-o-Alaikum ${c.name}, a friendly reminder that your Khata receivable balance is ${fmtRs(bal)}. Thank you!`;
                              window.open(`https://wa.me/${toWaNumber(c.phone)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
                            }}
                            className="min-h-[40px] px-2.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            💬 WA
                          </button>
                        )}
                        <button onClick={() => openEdit(c)} className="min-h-[40px] px-3 text-sm font-bold text-accent-strong hover:underline">
                          {t('common.edit')}
                        </button>
                        {!isWalkInCustomer(c) ? (
                          <button onClick={() => setToDelete(c)} className="min-h-[40px] px-3 text-sm font-bold text-danger hover:underline">
                            {t('common.delete')}
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-muted px-2">System</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {customersHasMore && (
              <div ref={customersSentinelRef} className="flex justify-center py-3 border-t border-line dark:border-white/10">
                <Button variant="secondary" className="!min-h-[40px]" onClick={loadMoreCustomers}>
                  {t('pos.showMore')} ({windowedCustomers.length}/{visible.length})
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? t('cust.edit') : t('cust.add')}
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
          <Field label={t('cust.name')}>
            <Input value={form.name} onChange={setF('name')} required autoFocus />
          </Field>
          <Field label={t('cust.phone')}>
            <Input value={form.phone} onChange={setF('phone')} className="font-mono" inputMode="tel" />
          </Field>
          <Field label={t('cust.address')}>
            <Input value={form.address} onChange={setF('address')} />
          </Field>
          <Field label={t('cust.creditLimit')}>
            <Input type="number" min="0" value={form.credit_limit} onChange={setF('credit_limit')} className="font-mono" />
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={!!toDelete}
        title={t('cust.confirmDelete')}
        message={t('cust.confirmDeleteMsg')}
        confirmLabel={t('common.delete')}
        danger
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={doDelete}
      />

      {/* Detail drawer */}
      <Modal open={!!detail || detailLoading} onClose={() => setDetail(null)} title={customer ? customer.name : t('cust.title')} xl>
        {detailLoading || !detail ? (
          <div className="space-y-3">
            <Skeleton className="h-8" /><Skeleton className="h-24" /><Skeleton className="h-24" />
          </div>
        ) : (
          <div className="space-y-4">
            {overLimit && (
              <AlertInline>
                <span><strong>{t('cust.overLimit')}</strong> {t('cust.overLimitMsg')}</span>
              </AlertInline>
            )}

            <div className="grid sm:grid-cols-3 gap-3">
              <StatCard title={balance < 0 ? t('cust.advance') : t('cust.balance')} value={balance < 0 ? -balance : balance} format={(v) => fmtRs(v)}
                tone={overLimit ? 'red' : balance < 0 ? 'green' : 'amber'} icon={<IconCash className="w-6 h-6" />} />
              <StatCard title={t('cust.loyaltyPoints')} value={Number(customer?.loyalty_points ?? customer?.points ?? 0)}
                format={(v) => fmtNum(Math.round(v))} icon={<IconCheck className="w-6 h-6" />} />
              <div className="card p-5">
                <p className="text-sm font-medium text-muted">{t('cust.creditUsed')}</p>
                <p className="text-[15px] font-bold font-mono mt-1 text-[#111418] dark:text-gray-100">
                  {limit > 0 ? `${fmtRs(balance)} ${t('cust.of')} ${fmtRs(limit)}` : t('cust.noLimit')}
                </p>
                {limit > 0 && (
                  <div className="h-2.5 rounded-full bg-gray-100 dark:bg-white/10 mt-3 overflow-hidden">
                    <div
                      className={cx('h-full rounded-full transition-all', overLimit ? 'bg-danger' : 'bg-accent')}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {detail?.aging && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
                {[
                  ['0–15 Days', detail.aging.current_0_15, 'text-emerald-600 dark:text-emerald-400'],
                  ['16–30 Days', detail.aging.bucket_16_30, 'text-sky-600 dark:text-sky-400'],
                  ['31–60 Days', detail.aging.bucket_31_60, 'text-amber-600 dark:text-amber-400'],
                  ['60+ Overdue', detail.aging.bucket_60_plus, 'text-rose-600 dark:text-rose-400'],
                ].map(([lbl, val, cls]) => (
                  <div key={lbl} className="text-center">
                    <div className="text-[10px] font-bold text-muted uppercase">{lbl}</div>
                    <div className={cx('font-mono font-extrabold text-sm mt-0.5', cls)}>{fmtRs(val || 0)}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 justify-end print:hidden">
              <Button variant="secondary" onClick={() => setPayOpen(true)}>
                <IconCash className="w-5 h-5" /> {t('cust.addPayment')}
              </Button>
              <Button variant="secondary" onClick={() => setStmtOpen(true)}>
                <IconPrint className="w-5 h-5" /> {t('cust.printStatement')}
              </Button>
              <Button variant="secondary" onClick={whatsappStatement} disabled={!toWaNumber(customer?.phone)}>
                {t('cust.whatsapp')}
              </Button>
            </div>

            {/* Loyalty points: balance, history, manual adjust */}
            <div className="card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#111418] dark:text-gray-100">{t('cust.loyaltyPoints')}</h3>
                <span className="font-mono font-extrabold text-lg">
                  {fmtNum(loyalty?.balance ?? customer?.loyalty_points ?? 0)}
                  <span className="text-sm text-muted font-semibold"> pts · {fmtRs((loyalty?.balance ?? customer?.loyalty_points ?? 0) * (loyalty?.settings?.point_value || 1))}</span>
                </span>
              </div>
              {loyalty?.settings?.enabled === false ? (
                <p className="text-sm text-muted print:hidden">
                  {lang === 'ur'
                    ? 'لائلٹی پروگرام بند ہے — بیلنس اور ہسٹری صرف دیکھنے کے لیے ہیں۔'
                    : 'Loyalty programme is off — balance and history are view-only.'}
                </p>
              ) : (
              <form onSubmit={adjustLoyalty} className="flex flex-wrap gap-2 print:hidden">
                <Input type="number" placeholder={lang === 'ur' ? 'پوائنٹس (+/-)' : 'Points (+/-)'} value={loyaltyAdj.points}
                  onChange={(e) => setLoyaltyAdj((s) => ({ ...s, points: e.target.value }))} className="font-mono w-32" />
                <Input placeholder={lang === 'ur' ? 'نوٹ' : 'Note'} value={loyaltyAdj.note}
                  onChange={(e) => setLoyaltyAdj((s) => ({ ...s, note: e.target.value }))} className="flex-1 min-w-[140px]" />
                <Button type="submit" variant="secondary" disabled={loyaltyBusy || !loyaltyAdj.points}>
                  {lang === 'ur' ? 'ایڈجسٹ کریں' : 'Adjust'}
                </Button>
              </form>
              )}
              {(loyalty?.history || []).length === 0 ? (
                <p className="text-sm text-muted">{lang === 'ur' ? 'ابھی کوئی پوائنٹس ہسٹری نہیں۔' : 'No points history yet.'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px]">
                    <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                      <tr>
                        <th className="th">{t('cust.date')}</th>
                        <th className="th">{lang === 'ur' ? 'قسم' : 'Type'}</th>
                        <th className="th text-end">{lang === 'ur' ? 'پوائنٹس' : 'Points'}</th>
                        <th className="th text-end">{lang === 'ur' ? 'بیلنس' : 'Balance'}</th>
                        <th className="th">{t('cust.description')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {loyalty.history.map((h, i) => (
                        <tr key={h.id || i}>
                          <td className="td text-sm text-muted whitespace-nowrap">{fmtDate(h.created_at)}</td>
                          <td className="td font-semibold capitalize">{h.type}</td>
                          <td className={cx('td text-end font-mono whitespace-nowrap', Number(h.points) >= 0 ? 'text-success' : 'text-danger')}>
                            {Number(h.points) >= 0 ? '+' : ''}{fmtNum(h.points)}
                          </td>
                          <td className="td text-end font-mono font-bold whitespace-nowrap">{fmtNum(h.balance_after)}</td>
                          <td className="td text-sm">{h.note || h.invoice_no || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <h3 className="text-base font-bold text-[#111418] dark:text-gray-100">{t('cust.ledger')}</h3>
            {ledgerRows.length === 0 ? (
              <p className="text-sm text-muted py-6 text-center">{t('cust.noLedger')}</p>
            ) : (
              <div className="overflow-x-auto card">
                <table className="w-full min-w-[560px]">
                  <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                    <tr>
                      <th className="th">{t('cust.date')}</th>
                      <th className="th">{t('cust.description')}</th>
                      <th className="th text-end">{t('cust.debit')}</th>
                      <th className="th text-end">{t('cust.credit')}</th>
                      <th className="th text-end">{t('cust.runningBalance')}</th>
                      <th className="th text-end">{t('cust.proof')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line dark:divide-white/10">
                    {ledgerRows.map((r, i) => (
                      <tr key={r.id || i}>
                        <td className="td text-sm text-muted whitespace-nowrap">{fmtDate(r.date || r.created_at)}</td>
                        <td className="td">
                          <div className="font-semibold">{r.description || '—'}</div>
                          {r.ref && <div className="text-xs text-muted font-mono">{r.ref}</div>}
                        </td>
                        <td className="td text-end font-mono whitespace-nowrap">{r.debit ? fmtRs(r.debit) : '—'}</td>
                        <td className="td text-end font-mono text-success whitespace-nowrap">{r.credit ? fmtRs(r.credit) : '—'}</td>
                        <td className="td text-end font-mono font-bold whitespace-nowrap">{fmtRs(r.running)}</td>
                        <td className="td text-end whitespace-nowrap">
                          {r.proof_url ? (
                            <button
                              type="button"
                              onClick={() => setProofView({ url: r.proof_url, type: r.proof_type })}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 transition cursor-pointer"
                              title={t('cust.viewProof')}
                            >
                              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="m9 15 2 2 4-4" />
                              </svg>
                              {proofTypeLabel(r.proof_type)}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setAttachEntry(r); setAttachFile(null); setAttachType('cheque'); }}
                              className="min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-muted hover:text-accent-strong hover:underline transition cursor-pointer"
                            >
                              + {t('cust.attachProof')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add payment modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={t('cust.addPayment')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)} disabled={paying}>{t('common.cancel')}</Button>
            <Button onClick={savePayment} disabled={paying || !(Number(payForm.amount) > 0)}>
              {paying ? '…' : t('cust.payNow')}
            </Button>
          </>
        }
      >
        <form onSubmit={savePayment} className="grid gap-4">
          <Field label={t('cust.amount')}>
            <Input type="number" min="1" value={payForm.amount}
              onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
              className="font-mono" required autoFocus />
          </Field>
          <Field label={t('cust.method')}>
            <select
              value={payForm.method}
              onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
              className="input"
            >
              <option value="cash">{t('cust.methodCash')}</option>
              <option value="card">{t('cust.methodCard')}</option>
              <option value="transfer">{t('cust.methodTransfer')}</option>
            </select>
          </Field>
          <Field label={t('cust.ref')}>
            <Input value={payForm.ref} onChange={(e) => setPayForm((f) => ({ ...f, ref: e.target.value }))} className="font-mono" />
          </Field>
          <Field label={t('cust.note')}>
            <Input value={payForm.note} onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
          <Field label={t('cust.proof')}>
            <div className="grid gap-2">
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value)}
                className="input"
                aria-label={t('cust.proofType')}
              >
                <option value="cheque">{t('cust.proofCheque')}</option>
                <option value="bill">{t('cust.proofBill')}</option>
                <option value="receipt">{t('cust.proofReceipt')}</option>
                <option value="other">{t('cust.proofOther')}</option>
              </select>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => pickProof(e.target.files?.[0], setProofFile, setProofPreview)}
                className="input file-input !py-2 text-sm"
              />
              <p className="text-xs text-muted">{t('cust.proofHint')}</p>
              {proofPreview && (
                <img src={proofPreview} alt={t('cust.proof')} className="max-h-40 rounded-xl border border-line dark:border-white/10 object-contain" />
              )}
              {proofFile && !proofPreview && (
                <p className="text-xs font-mono text-muted truncate">{proofFile.name}</p>
              )}
            </div>
          </Field>
        </form>
      </Modal>

      {/* Attach proof to an existing ledger entry */}
      <Modal
        open={!!attachEntry}
        onClose={() => setAttachEntry(null)}
        title={t('cust.attachProof')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAttachEntry(null)} disabled={attaching}>{t('common.cancel')}</Button>
            <Button onClick={saveAttachProof} disabled={attaching || !attachFile}>
              {attaching ? '…' : t('cust.attachProof')}
            </Button>
          </>
        }
      >
        <form onSubmit={saveAttachProof} className="grid gap-4">
          <Field label={t('cust.proofType')}>
            <select
              value={attachType}
              onChange={(e) => setAttachType(e.target.value)}
              className="input"
            >
              <option value="cheque">{t('cust.proofCheque')}</option>
              <option value="bill">{t('cust.proofBill')}</option>
              <option value="receipt">{t('cust.proofReceipt')}</option>
              <option value="other">{t('cust.proofOther')}</option>
            </select>
          </Field>
          <Field label={t('cust.proof')}>
            <div className="grid gap-2">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => pickProof(e.target.files?.[0], setAttachFile, null)}
                className="input file-input !py-2 text-sm"
              />
              <p className="text-xs text-muted">{t('cust.proofHint')}</p>
              {attachFile && <p className="text-xs font-mono text-muted truncate">{attachFile.name}</p>}
            </div>
          </Field>
        </form>
      </Modal>

      {/* Proof viewer */}
      <Modal
        open={!!proofView}
        onClose={() => setProofView(null)}
        title={`${t('cust.proof')} — ${proofView ? proofTypeLabel(proofView.type) : ''}`}
        wide
        footer={
          <Button variant="secondary" onClick={() => setProofView(null)}>{t('cust.close')}</Button>
        }
      >
        {proofView && (
          proofView.url.endsWith('.pdf') ? (
            <div className="grid gap-3">
              <p className="text-sm text-muted">{t('cust.proofBill')} (PDF)</p>
              <a
                href={proofSrc(proofView.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-bold text-accent-strong hover:underline"
              >
                {t('cust.viewProof')} ↗
              </a>
            </div>
          ) : (
            <img
              src={proofSrc(proofView.url)}
              alt={t('cust.proof')}
              className="w-full max-h-[70vh] object-contain rounded-xl border border-line dark:border-white/10"
            />
          )
        )}
      </Modal>

      {/* Print statement preview */}
      <Modal
        open={stmtOpen}
        onClose={() => setStmtOpen(false)}
        title={t('cust.statement')}
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setStmtOpen(false)} className="print:hidden">{t('cust.close')}</Button>
            <Button onClick={() => window.print()} className="print:hidden">
              <IconPrint className="w-5 h-5" /> {t('cust.print')}
            </Button>
          </>
        }
      >
        <StatementDoc customer={customer} ledger={ledger} t={t} />
      </Modal>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="customers"
        onDone={load}
      />
    </div>
  );
}
