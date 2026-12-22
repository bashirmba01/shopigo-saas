/* NAV: path=/purchase-orders labelKey=nav.purchaseOrders roles=admin,manager packs=all */
/* I18N: {
  "en": {
    "po.title": "Purchase Orders",
    "po.search": "Search POs…",
    "po.new": "New PO",
    "po.poNo": "PO #",
    "po.supplier": "Supplier",
    "po.date": "Date",
    "po.expected": "Expected",
    "po.items": "Items",
    "po.total": "Total",
    "po.status": "Status",
    "po.all": "All",
    "po.draft": "Draft",
    "po.sent": "Sent",
    "po.partial": "Partial",
    "po.received": "Received",
    "po.noPOs": "No purchase orders yet",
    "po.noPOsHint": "Create your first purchase order to restock from a supplier.",
    "po.view": "View",
    "po.receive": "Receive (GRN)",
    "po.markSent": "Mark sent",
    "po.formTitle": "New purchase order",
    "po.expectedDate": "Expected date",
    "po.selectSupplier": "Select supplier",
    "po.addProducts": "Add products",
    "po.searchProducts": "Search products by name or barcode…",
    "po.product": "Product",
    "po.qty": "Qty",
    "po.rate": "Rate",
    "po.lineTotal": "Line total",
    "po.remove": "Remove",
    "po.subtotal": "Subtotal",
    "po.saveDraft": "Save draft",
    "po.sendPO": "Save & send",
    "po.poSaved": "Purchase order saved",
    "po.statusUpdated": "PO status updated",
    "po.detailTitle": "Purchase order",
    "po.ordered": "Ordered",
    "po.alreadyReceived": "Received",
    "po.toReceive": "To receive",
    "po.batchNo": "Batch no.",
    "po.expiry": "Expiry",
    "po.confirmReceive": "Confirm receipt",
    "po.grnSaved": "Goods received — stock updated",
    "po.receiveHint": "Enter received quantities (cannot exceed ordered). Stock increases only when you confirm.",
    "po.nothingToReceive": "Enter at least one received quantity.",
    "po.return": "Return to supplier",
    "po.toReturn": "To return",
    "po.confirmReturn": "Confirm return",
    "po.returnSaved": "Goods returned — stock & payable updated",
    "po.returnHint": "Enter quantities to send back (cannot exceed received). Stock and supplier payable decrease when you confirm.",
    "po.nothingToReturn": "Enter at least one return quantity.",
    "po.returned": "Returns",
    "po.backToPO": "Back to PO",
    "po.cancel": "Cancel",
    "po.atLeastOneItem": "Add at least one product row.",
    "po.chooseSupplier": "Choose a supplier first."
  },
  "ur": {
    "po.title": "خریداری کے آرڈر",
    "po.search": "آرڈر تلاش کریں…",
    "po.new": "نیا آرڈر",
    "po.poNo": "پی او نمبر",
    "po.supplier": "سپلائر",
    "po.date": "تاریخ",
    "po.expected": "متوقع تاریخ",
    "po.items": "اشیاء",
    "po.total": "کل رقم",
    "po.status": "حیثیت",
    "po.all": "تمام",
    "po.draft": "مسودہ",
    "po.sent": "بھیجا گیا",
    "po.partial": "جزوی",
    "po.received": "وصول شدہ",
    "po.noPOs": "ابھی کوئی خریداری آرڈر نہیں",
    "po.noPOsHint": "سپلائر سے اسٹاک منگوانے کے لیے پہلا خریداری آرڈر بنائیں۔",
    "po.view": "دیکھیں",
    "po.receive": "وصولی (GRN)",
    "po.markSent": "بھیجا گیا قرار دیں",
    "po.formTitle": "نیا خریداری آرڈر",
    "po.expectedDate": "متوقع تاریخ",
    "po.selectSupplier": "سپلائر منتخب کریں",
    "po.addProducts": "پراڈکٹس شامل کریں",
    "po.searchProducts": "نام یا بارکوڈ سے پراڈکٹ تلاش کریں…",
    "po.product": "پراڈکٹ",
    "po.qty": "مقدار",
    "po.rate": "نرخ",
    "po.lineTotal": "لائن کل",
    "po.remove": "ہٹائیں",
    "po.subtotal": "ذیلی کل",
    "po.saveDraft": "مسودہ محفوظ کریں",
    "po.sendPO": "محفوظ کریں اور بھیجیں",
    "po.poSaved": "خریداری آرڈر محفوظ ہو گیا",
    "po.statusUpdated": "آرڈر کی حیثیت اپ ڈیٹ ہو گئی",
    "po.detailTitle": "خریداری آرڈر",
    "po.ordered": "آرڈر شدہ",
    "po.alreadyReceived": "وصول شدہ",
    "po.toReceive": "وصول کرنا ہے",
    "po.batchNo": "بیچ نمبر",
    "po.expiry": "میعاد",
    "po.confirmReceive": "وصولی کی تصدیق کریں",
    "po.grnSaved": "سامان وصول ہو گیا — اسٹاک اپ ڈیٹ ہو گیا",
    "po.receiveHint": "وصول شدہ مقدار درج کریں (آرڈر سے زیادہ نہیں ہو سکتی)۔ تصدیق پر ہی اسٹاک بڑھے گا۔",
    "po.nothingToReceive": "کم از کم ایک وصول شدہ مقدار درج کریں۔",
    "po.return": "سپلائر کو واپسی",
    "po.toReturn": "واپس کرنے کی مقدار",
    "po.confirmReturn": "واپسی کی تصدیق کریں",
    "po.returnSaved": "سامان واپس ہو گیا — اسٹاک اور قابلِ ادا رقم اپڈیٹ ہو گئی",
    "po.returnHint": "واپس بھیجنے کی مقدار درج کریں (وصول شدہ سے زیادہ نہیں ہو سکتی)۔ تصدیق پر اسٹاک اور سپلائر کی قابلِ ادا رقم کم ہو جائے گی۔",
    "po.nothingToReturn": "کم از کم ایک واپسی کی مقدار درج کریں۔",
    "po.returned": "واپسیاں",
    "po.backToPO": "آرڈر پر واپس",
    "po.cancel": "منسوخ",
    "po.atLeastOneItem": "کم از کم ایک پراڈکٹ شامل کریں۔",
    "po.chooseSupplier": "پہلے سپلائر منتخب کریں۔"
  }
} */

import { useEffect, useMemo, useState } from 'react';
import { api, productsApi, fmtRs, fmtDate, fmtNum } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, Skeleton,
  EmptyState, Badge, cx,
} from '../components/ui';
import { IconPlus, IconSearch, IconBox, IconCheck, IconTrash, IconChevronLeft } from '../components/icons';
import { getActiveShopigoPack, getProductPack, packMatches } from '../utils/packFilter';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';

const STATUSES = ['draft', 'sent', 'partial', 'received'];
const STATUS_TONE = { draft: 'gray', sent: 'accent', partial: 'amber', received: 'green' };

function todayISO() {
  // Local business date, not the UTC slice (PKT mornings would lag a day).
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------------- New PO form ---------------- */

function NewPOForm({ onClose, onSaved, t, toast }) {
  const { lang } = useLang();
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpectedDate] = useState(todayISO());
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/api/suppliers').then((res) => setSuppliers(Array.isArray(res) ? res : res?.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const query = q.trim();
    if (!query) { setResults([]); return; }
    const id = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await productsApi.list({ q: query });
        const raw = Array.isArray(res) ? res : res?.data || [];
        const ap = getActiveShopigoPack();
        const filtered = raw.filter((p) => p.is_active !== false && packMatches(getProductPack(p), ap));
        setResults((filtered.length > 0 ? filtered : raw).slice(0, 8));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(id);
  }, [q]);

  const addRow = (p) => {
    if (rows.some((r) => r.product_id === p.id)) return;
    setRows((rs) => [...rs, {
      product_id: p.id,
      name: p.name,
      qty: 1,
      rate: Number(p.purchase_rate ?? p.sale_rate ?? 0),
    }]);
    setQ('');
    setResults([]);
  };

  const updateRow = (i, patch) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const subtotal = useMemo(
    () => rows.reduce((a, r) => a + Number(r.qty || 0) * Number(r.rate || 0), 0),
    [rows]
  );

  const save = async (status) => {
    if (!supplierId) { toast.error(t('po.chooseSupplier')); return; }
    if (rows.length === 0) { toast.error(t('po.atLeastOneItem')); return; }
    setSaving(true);
    try {
      await api('/api/purchase-orders', {
        method: 'POST',
        body: {
          supplier_id: supplierId,
          expected_date: expectedDate,
          status,
          items: rows.map((r) => ({
            product_id: r.product_id,
            qty: Number(r.qty) || 0,
            rate: Number(r.rate) || 0,
          })),
        },
      });
      toast.success(t('po.poSaved'));
      onSaved();
      onClose();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label={t('po.supplier')}>
          <Select value={supplierId} onChange={(e) => {
            if (e.target.value === ADD_NEW_VALUE) setAddSupplierOpen(true);
            else setSupplierId(e.target.value);
          }}>
            <option value="">{t('po.selectSupplier')}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Supplier', 'Supplier', 'سپلائر')}</option>
          </Select>
        </Field>
        <Field label={t('po.expectedDate')}>
          <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
        </Field>
      </div>

      <Field label={t('po.addProducts')}>
        <div className="relative">
          <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('po.searchProducts')} className="ps-10" />
          {q.trim() && (
            <div className="absolute z-20 mt-1 w-full card overflow-hidden shadow-lg max-h-56 overflow-y-auto">
              {searching ? (
                <div className="p-3"><Skeleton className="h-10" /></div>
              ) : results.length === 0 ? (
                <button type="button" onClick={() => setAddProductOpen(true)} className="w-full text-start px-4 py-3 min-h-[44px] font-bold text-sm text-emerald-600 dark:text-emerald-400 hover:bg-gray-50 dark:hover:bg-white/5">
                  {addNewLabel(lang, 'Product', 'Product', 'پروڈکٹ')}
                </button>
              ) : results.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addRow(p)}
                  className="w-full text-start px-4 py-3 hover:bg-gray-50 dark:hover:bg-white/5 flex justify-between items-center gap-2 min-h-[44px]"
                >
                  <span className="font-semibold text-sm">{p.name}</span>
                  <span className="font-mono text-sm text-muted">{fmtRs(p.purchase_rate ?? p.sale_rate)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Field>

      <InlineAddModal
        open={addSupplierOpen}
        onClose={() => setAddSupplierOpen(false)}
        title={addNewLabel(lang, 'Supplier', 'Supplier', 'سپلائر')}
        lang={lang}
        onSave={async (v) => api('/api/suppliers', { method: 'POST', body: { name: v.name.trim(), phone: (v.phone || '').trim() } })}
        onCreated={(sup) => {
          if (sup?.id) { setSuppliers((prev) => [...prev, sup]); setSupplierId(sup.id); }
          toast.success(lang === 'ur-roman' ? 'Supplier add ho gaya' : 'Supplier added');
        }}
      />
      <InlineAddModal
        open={addProductOpen}
        onClose={() => setAddProductOpen(false)}
        title={addNewLabel(lang, 'Product', 'Product', 'پروڈکٹ')}
        lang={lang}
        fields={[
          { key: 'name', label: lang === 'ur-roman' ? 'Product ka naam' : 'Product name', required: true },
          { key: 'purchase_rate', label: lang === 'ur-roman' ? 'Khareed rate (Rs)' : 'Purchase rate (Rs)', type: 'number', inputMode: 'decimal' },
          { key: 'sale_rate', label: lang === 'ur-roman' ? 'Farokht rate (Rs)' : 'Sale rate (Rs)', type: 'number', inputMode: 'decimal' },
        ]}
        onSave={async (v) => productsApi.create({ name: v.name.trim(), purchase_rate: Number(v.purchase_rate) || 0, sale_rate: Number(v.sale_rate) || Number(v.purchase_rate) || 0, stock_qty: 0 })}
        onCreated={(p) => { if (p?.id) addRow(p); toast.success(lang === 'ur-roman' ? 'Product add ho gaya' : 'Product added'); }}
      />

      {rows.length > 0 && (
        <div className="overflow-x-auto card">
          <table className="w-full min-w-[560px]">
            <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
              <tr>
                <th className="th">{t('po.product')}</th>
                <th className="th w-24">{t('po.qty')}</th>
                <th className="th w-32">{t('po.rate')}</th>
                <th className="th text-end">{t('po.lineTotal')}</th>
                <th className="th w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line dark:divide-white/10">
              {rows.map((r, i) => (
                <tr key={r.product_id}>
                  <td className="td font-semibold">{r.name}</td>
                  <td className="td">
                    <Input type="number" min="1" value={r.qty}
                      onChange={(e) => updateRow(i, { qty: e.target.value })} className="font-mono" />
                  </td>
                  <td className="td">
                    <Input type="number" min="0" value={r.rate}
                      onChange={(e) => updateRow(i, { rate: e.target.value })} className="font-mono" />
                  </td>
                  <td className="td text-end font-mono font-bold">
                    {fmtRs(Number(r.qty || 0) * Number(r.rate || 0))}
                  </td>
                  <td className="td">
                    <button type="button" aria-label={t('po.remove')}
                      onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                      className="w-10 h-10 grid place-items-center rounded-[8px] text-muted hover:text-danger hover:bg-red-50 dark:hover:bg-red-500/10">
                      <IconTrash className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex justify-end">
        <div className="card px-5 py-3 flex items-center gap-6">
          <span className="text-sm font-semibold text-muted">{t('po.subtotal')}</span>
          <span className="text-xl font-extrabold font-mono">{fmtRs(subtotal)}</span>
        </div>
      </div>

      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={saving}>{t('po.cancel')}</Button>
        <Button variant="secondary" onClick={() => save('draft')} disabled={saving}>{t('po.saveDraft')}</Button>
        <Button onClick={() => save('sent')} disabled={saving}>
          <IconCheck className="w-5 h-5" /> {t('po.sendPO')}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- GRN screen ---------------- */

function GrnScreen({ po, items, onDone, onBack, t, toast }) {
  const [recv, setRecv] = useState(() =>
    items.map((it) => ({
      product_id: it.product_id,
      qty: Math.max(0, Number(it.qty || 0) - Number(it.received_qty || 0)),
      batch_no: '',
      expiry_date: '',
      max: Math.max(0, Number(it.qty || 0) - Number(it.received_qty || 0)),
    }))
  );
  const [saving, setSaving] = useState(false);

  const setR = (i, patch) => setRecv((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const confirm = async () => {
    const payload = recv
      .filter((r) => Number(r.qty) > 0)
      .map((r) => ({
        product_id: r.product_id,
        qty: Math.min(Number(r.qty), r.max),
        ...(r.batch_no ? { batch_no: r.batch_no } : {}),
        ...(r.expiry_date ? { expiry_date: r.expiry_date } : {}),
      }));
    if (payload.length === 0) { toast.error(t('po.nothingToReceive')); return; }
    setSaving(true);
    try {
      await api(`/api/purchase-orders/${po.id}/receive`, { method: 'POST', body: { items: payload } });
      toast.success(t('po.grnSaved'));
      onDone();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1 min-h-[44px] text-sm font-bold text-accent-strong hover:underline">
        <IconChevronLeft className="w-4 h-4" /> {t('po.backToPO')}
      </button>
      <p className="text-sm text-muted">{t('po.receiveHint')}</p>
      <div className="overflow-x-auto card">
        <table className="w-full min-w-[680px]">
          <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
            <tr>
              <th className="th">{t('po.product')}</th>
              <th className="th text-end">{t('po.ordered')}</th>
              <th className="th text-end">{t('po.alreadyReceived')}</th>
              <th className="th w-28">{t('po.toReceive')}</th>
              <th className="th w-36">{t('po.batchNo')}</th>
              <th className="th w-40">{t('po.expiry')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line dark:divide-white/10">
            {items.map((it, i) => (
              <tr key={it.product_id || i}>
                <td className="td font-semibold">{it.product_name || it.name}</td>
                <td className="td text-end font-mono">{fmtNum(it.qty)}</td>
                <td className="td text-end font-mono text-muted">{fmtNum(it.received_qty || 0)}</td>
                <td className="td">
                  <Input type="number" min="0" max={recv[i].max} value={recv[i].qty}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setR(i, { qty: Number.isFinite(v) ? Math.min(Math.max(0, v), recv[i].max) : 0 });
                    }}
                    className="font-mono" />
                </td>
                <td className="td">
                  <Input value={recv[i].batch_no} onChange={(e) => setR(i, { batch_no: e.target.value })}
                    placeholder="B-1024" className="font-mono" />
                </td>
                <td className="td">
                  <Input type="date" value={recv[i].expiry_date} onChange={(e) => setR(i, { expiry_date: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onBack} disabled={saving}>{t('po.cancel')}</Button>
        <Button onClick={confirm} disabled={saving}>
          <IconCheck className="w-5 h-5" /> {saving ? '…' : t('po.confirmReceive')}
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Purchase return screen ---------------- */

function ReturnScreen({ po, items, onDone, onBack, t, toast }) {
  const returnable = items.filter((it) => Number(it.received_qty || 0) > 0);
  const [ret, setRet] = useState(() =>
    returnable.map((it) => ({
      product_id: it.product_id,
      qty: 0,
      max: Number(it.received_qty || 0),
      rate: Number(it.rate || 0),
    }))
  );
  const [saving, setSaving] = useState(false);
  const totalValue = ret.reduce((s, r) => s + Number(r.qty || 0) * r.rate, 0);

  const confirm = async () => {
    const payload = ret
      .filter((r) => Number(r.qty) > 0)
      .map((r) => ({ product_id: r.product_id, qty: Math.min(Number(r.qty), r.max) }));
    if (payload.length === 0) { toast.error(t('po.nothingToReturn')); return; }
    setSaving(true);
    try {
      await api(`/api/purchase-orders/${po.id}/return`, { method: 'POST', body: { items: payload } });
      toast.success(t('po.returnSaved'));
      onDone();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1 min-h-[44px] text-sm font-bold text-accent-strong hover:underline">
        <IconChevronLeft className="w-4 h-4" /> {t('po.backToPO')}
      </button>
      <p className="text-sm text-muted">{t('po.returnHint')}</p>
      <div className="overflow-x-auto card">
        <table className="w-full min-w-[560px]">
          <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
            <tr>
              <th className="th">{t('po.product')}</th>
              <th className="th text-end">{t('po.alreadyReceived')}</th>
              <th className="th text-end">{t('po.rate')}</th>
              <th className="th w-28">{t('po.toReturn')}</th>
              <th className="th text-end">{t('po.lineTotal')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line dark:divide-white/10">
            {returnable.map((it, i) => (
              <tr key={it.product_id || i}>
                <td className="td font-semibold">{it.product_name || it.name}</td>
                <td className="td text-end font-mono">{fmtNum(it.received_qty || 0)}</td>
                <td className="td text-end font-mono">{fmtRs(it.rate)}</td>
                <td className="td">
                  <Input type="number" min="0" max={ret[i].max} value={ret[i].qty}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setRet((rs) => rs.map((r, j) => (j === i ? { ...r, qty: Number.isFinite(v) ? Math.min(Math.max(0, v), r.max) : 0 } : r)));
                    }}
                    className="font-mono" />
                </td>
                <td className="td text-end font-mono font-bold">{fmtRs(Number(ret[i].qty || 0) * ret[i].rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-muted">{t('po.total')}: <span className="font-mono font-extrabold text-base">{fmtRs(totalValue)}</span></span>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onBack} disabled={saving}>{t('po.cancel')}</Button>
          <Button onClick={confirm} disabled={saving}>
            <IconCheck className="w-5 h-5" /> {saving ? '…' : t('po.confirmReturn')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Main page ---------------- */

export default function PurchaseOrders() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [receiveMode, setReceiveMode] = useState(false);
  const [returnMode, setReturnMode] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim().toLowerCase()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api('/api/purchase-orders');
      setPos(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadDetail = async (id) => {
    setDetailId(id);
    setDetailLoading(true);
    setReceiveMode(false);
    setReturnMode(false);
    try {
      const res = await api(`/api/purchase-orders/${id}`);
      setDetail(res);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const markSent = async () => {
    if (!detailId) return;
    try {
      await api(`/api/purchase-orders/${detailId}`, { method: 'PUT', body: { status: 'sent' } });
      toast.success(t('po.statusUpdated'));
      loadDetail(detailId);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const visible = pos.filter((p) => {
    if (statusFilter !== 'all' && String(p.status || '').toLowerCase() !== statusFilter) return false;
    if (!debounced) return true;
    const needle = `${p.po_no || ''} ${p.number || ''} ${p.supplier_name || ''}`.toLowerCase();
    return needle.includes(debounced);
  });

  const po = detail?.po;
  const items = detail?.items || [];
  const poReturns = detail?.returns || po?.returns || [];
  const poTotal = items.reduce((a, it) => a + Number(it.qty || 0) * Number(it.rate || 0), 0)
    || Number(po?.total ?? po?.grand_total ?? 0);
  const canReceive = po && !['received'].includes(String(po.status || '').toLowerCase());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>{t('po.title')}</h1>
        <Button onClick={() => setFormOpen(true)}>
          <IconPlus className="w-5 h-5" /> {t('po.new')}
        </Button>
      </div>

      <div className="card p-3 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('po.search')} className="ps-10" />
        </div>
        <div className="flex rounded-[8px] border border-line dark:border-white/10 overflow-hidden">
          {['all', ...STATUSES].map((f) => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={cx(
                'px-4 min-h-[44px] text-sm font-bold transition',
                statusFilter === f
                  ? 'bg-accent text-white'
                  : 'bg-white dark:bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/10'
              )}
            >
              {t(`po.${f}`)}
            </button>
          ))}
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
              title={t('po.noPOs')}
              message={t('po.noPOsHint')}
              actionLabel={t('po.new')}
              onAction={() => setFormOpen(true)}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-sticky-first">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{t('po.poNo')}</th>
                  <th className="th">{t('po.supplier')}</th>
                  <th className="th">{t('po.date')}</th>
                  <th className="th text-end">{t('po.items')}</th>
                  <th className="th text-end">{t('po.total')}</th>
                  <th className="th text-end">{t('po.status')}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {visible.map((p) => (
                  <tr key={p.id} onClick={() => loadDetail(p.id)}
                    className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition cursor-pointer">
                    <td className="td font-mono font-bold">{p.po_no || p.number || `#${p.id}`}</td>
                    <td className="td font-semibold">{p.supplier_name || p.supplier || '—'}</td>
                    <td className="td text-sm text-muted">{fmtDate(p.created_at || p.po_date)}</td>
                    <td className="td text-end font-mono">{p.item_count ?? (p.items || []).length ?? '—'}</td>
                    <td className="td text-end font-mono font-bold">{fmtRs(p.total ?? p.grand_total)}</td>
                    <td className="td text-end">
                      <Badge tone={STATUS_TONE[String(p.status || '').toLowerCase()] || 'gray'}>
                        {t(`po.${String(p.status || 'draft').toLowerCase()}`) || p.status}
                      </Badge>
                    </td>
                    <td className="td text-end">
                      <button onClick={(e) => { e.stopPropagation(); loadDetail(p.id); }}
                        className="min-h-[40px] px-3 text-sm font-bold text-accent-strong hover:underline">
                        {t('po.view')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New PO modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={t('po.formTitle')} wide>
        <NewPOForm onClose={() => setFormOpen(false)} onSaved={load} t={t} toast={toast} />
      </Modal>

      {/* Detail modal */}
      <Modal
        open={!!detailId}
        onClose={() => { setDetailId(null); setDetail(null); }}
        title={po ? `${t('po.detailTitle')} ${po.po_no || po.number || `#${po.id}`}` : t('po.detailTitle')}
        wide
      >
        {detailLoading || !detail ? (
          <div className="space-y-3">
            <Skeleton className="h-8" /><Skeleton className="h-24" /><Skeleton className="h-24" />
          </div>
        ) : receiveMode ? (
          <GrnScreen
            po={po} items={items}
            onBack={() => setReceiveMode(false)}
            onDone={() => { loadDetail(po.id); load(); }}
            t={t} toast={toast}
          />
        ) : returnMode ? (
          <ReturnScreen
            po={po} items={items}
            onBack={() => setReturnMode(false)}
            onDone={() => { loadDetail(po.id); load(); }}
            t={t} toast={toast}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 justify-between">
              <div className="flex items-center gap-3 flex-wrap">
                <Badge tone={STATUS_TONE[String(po.status || '').toLowerCase()] || 'gray'}>
                  {t(`po.${String(po.status || 'draft').toLowerCase()}`) || po.status}
                </Badge>
                <span className="text-sm text-muted">
                  {t('po.supplier')}: <strong className="text-ink dark:text-gray-100">{po.supplier_name || po.supplier || '—'}</strong>
                </span>
                <span className="text-sm text-muted">
                  {t('po.expected')}: <strong className="text-ink dark:text-gray-100">{po.expected_date ? fmtDate(po.expected_date) : '—'}</strong>
                </span>
              </div>
              <div className="flex gap-2">
                {String(po.status || '').toLowerCase() === 'draft' && (
                  <Button variant="secondary" onClick={markSent}>{t('po.markSent')}</Button>
                )}
                {!['received'].includes(String(po.status || '').toLowerCase()) && (
                  <Button
                    variant="danger"
                    onClick={async () => {
                      if (!window.confirm(`Delete purchase order ${po.po_no || po.id}?`)) return;
                      await api(`/api/purchase-orders/${po.id}`, { method: 'DELETE' });
                      toast.success('Purchase order deleted');
                      setDetailId(null);
                      setDetail(null);
                      load();
                    }}
                  >
                    Delete PO
                  </Button>
                )}
                {['partial', 'received'].includes(String(po.status || '').toLowerCase()) && (
                  <Button variant="secondary" onClick={() => setReturnMode(true)}>
                    {t('po.return')}
                  </Button>
                )}
                {canReceive && (
                  <Button onClick={() => setReceiveMode(true)}>
                    <IconCheck className="w-5 h-5" /> {t('po.receive')}
                  </Button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto card">
              <table className="w-full min-w-[560px]">
                <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                  <tr>
                    <th className="th">{t('po.product')}</th>
                    <th className="th text-end">{t('po.ordered')}</th>
                    <th className="th text-end">{t('po.alreadyReceived')}</th>
                    <th className="th text-end">{t('po.rate')}</th>
                    <th className="th text-end">{t('po.lineTotal')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line dark:divide-white/10">
                  {items.map((it, i) => (
                    <tr key={it.product_id || i}>
                      <td className="td font-semibold">{it.product_name || it.name}</td>
                      <td className="td text-end font-mono">{fmtNum(it.qty)}</td>
                      <td className="td text-end font-mono text-muted">{fmtNum(it.received_qty || 0)}</td>
                      <td className="td text-end font-mono">{fmtRs(it.rate)}</td>
                      <td className="td text-end font-mono font-bold">
                        {fmtRs(Number(it.qty || 0) * Number(it.rate || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <div className="card px-5 py-3 flex items-center gap-6">
                <span className="text-sm font-semibold text-muted">{t('po.total')}</span>
                <span className="text-xl font-extrabold font-mono">{fmtRs(poTotal)}</span>
              </div>
            </div>

            {poReturns.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-[#111418] dark:text-gray-100">{t('po.returned')}</h3>
                <div className="divide-y divide-line dark:divide-white/10 rounded-[10px] border border-line dark:border-white/10">
                  {poReturns.map((r, i) => (
                    <div key={r.id || i} className="flex items-center justify-between px-4 py-2.5 text-sm">
                      <span className="font-mono font-bold">{r.grn_no || r.return_no || ''}</span>
                      <span className="text-muted">
                        {r.product_name || (r.items || []).map((x) => `${x.qty} × #${x.product_id}`).join(', ')}
                        {r.qty ? ` · ${fmtNum(r.qty)}` : ''}
                      </span>
                      <span className="text-muted">{r.created_at ? fmtDate(r.created_at) : ''}</span>
                      {r.returned_value !== undefined && (
                        <span className="font-mono font-bold">− {fmtRs(r.returned_value)}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
