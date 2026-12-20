import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, salesApi, settingsApi, fmtRs, fmtDateTime } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import Receipt from '../components/Receipt';
import { db } from '../offline/db';
import { useOffline } from '../offline/useOffline';
import {
  Button, Modal, Input, Field, Select, Skeleton, TableSkeleton, EmptyState, Badge, cx,
} from '../components/ui';
import { IconReceipt, IconPrint, IconChevronLeft, IconSearch, IconCheck } from '../components/icons';
import { returnLineFromSaleItem, variantDisplayName } from '../utils/variants';
import { computeRefund } from '../utils/saleMath.mjs';

const PAGE_SIZE = 15;

function methodBadge(method) {
  const m = String(method || '').toLowerCase();
  if (m === 'cash') return <Badge tone="green">Cash</Badge>;
  if (m === 'card') return <Badge tone="accent">Card</Badge>;
  if (m === 'split') return <Badge tone="amber">Split</Badge>;
  if (m === 'khata' || m === 'credit') return <Badge tone="red">Khata</Badge>;
  return <Badge>{method || '—'}</Badge>;
}

export default function Sales() {
  const { t, lang } = useLang();
  const toast = useToast();
  const { online } = useOffline();
  const [salesTab, setSalesTab] = useState('invoices'); // 'invoices' | 'returns'
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [returnsLoading, setReturnsLoading] = useState(false);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [store, setStore] = useState({});
  const [detailFormat, setDetailFormat] = useState(
    () => (typeof window !== 'undefined' && localStorage.getItem('shopigo_paper_size')) || '80mm'
  );

  // Return / Refund Modal state
  const [returnModal, setReturnModal] = useState(null);
  const [returnLines, setReturnLines] = useState([]);
  const [refundMethod, setRefundMethod] = useState('cash');
  const [returnReason, setReturnReason] = useState('Customer Return / Exchange');
  const [returningBusy, setReturningBusy] = useState(false);
  const [returnUuid, setReturnUuid] = useState('');
  const [returnSlip, setReturnSlip] = useState(null);
  const [returnVariantOptions, setReturnVariantOptions] = useState({});

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const loadSales = useCallback(async () => {
    setLoading(true);
    if (!online) {
      try {
        const [outboxRows, cached] = await Promise.all([
          db.outbox.orderBy('id').reverse().toArray(),
          db.sales_cache.orderBy('id').reverse().toArray(),
        ]);
        const pendingRows = outboxRows.map((o) => ({
          id: `outbox-${o.client_uuid}`,
          invoice_no: o.invoice_no,
          created_at: o.created_local,
          customer_name: o.customer_name,
          payment_method: o.payment_method,
          subtotal: o.subtotal,
          discount: o.discount,
          tax: o.tax,
          total: o.total,
          tendered: o.tendered,
          change: o.change,
          items: o.items,
          items_count: (o.items || []).length,
          _pending: true,
        }));
        setRows([...pendingRows, ...cached]);
        setTotalPages(1);
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLoading(false);
      }
      return;
    }
    try {
      const res = await salesApi.list({ page, limit: PAGE_SIZE });
      const data = Array.isArray(res) ? res : res?.data || [];
      const total = Number(res?.total ?? data.length);
      setRows(data);
      setTotalPages(Math.max(1, Math.ceil(total / (Number(res?.limit) || PAGE_SIZE))));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, online, toast]);

  const loadReturns = useCallback(async () => {
    setReturnsLoading(true);
    try {
      const res = await api('/api/sales/returns');
      setReturnsList(Array.isArray(res) ? res : res?.data || []);
    } catch {
      const local = await db.sales_returns?.toArray().catch(() => []);
      setReturnsList((local || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
    } finally {
      setReturnsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  useEffect(() => {
    if (salesTab === 'returns') loadReturns();
  }, [salesTab, loadReturns]);

  useEffect(() => {
    settingsApi
      .get()
      .then(setStore)
      .catch(() => {
        db.settings
          .toArray()
          .then((srows) => {
            const smap = {};
            srows.forEach((r) => {
              smap[r.key] = r.value;
            });
            setStore(smap);
          })
          .catch(() => {});
      });
  }, []);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.invoice_no || ''} ${r.customer_name || ''} ${r.cashier_name || r.cashier || ''}`.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const openDetailLocal = (sale) => {
    const items = (sale.items || []).map((it) => ({
      product_id: it.product_id,
      variant_id: it.variant_id || null,
      name: it.name || `#${it.product_id}`,
      variant_name: it.variant_name || '',
      qty: it.qty,
      returned_qty: Number(it.returned_qty || 0),
      rate: it.rate,
      line_discount: Number(it.line_discount) || 0,
      amount: it.amount ?? it.qty * it.rate,
      serial_no: it.serial_no || '',
    }));
    setDetail({
      id: sale._pending ? null : sale.id,
      invoice_no: sale.invoice_no,
      date: fmtDateTime(sale.created_at),
      cashier: sale.cashier_name || sale.cashier || '',
      customer_id: sale.customer_id || null,
      customer_name: sale.customer_name || '',
      payment_method: sale.payment_method,
      return_status: sale.return_status,
      voided: sale.voided,
      items,
      subtotal: sale.subtotal,
      discount: sale.discount,
      promo_code: sale.promo_code || '',
      promo_discount: Number(sale.promo_discount) || 0,
      loyalty_discount: Number(sale.loyalty_discount) || 0,
      returned_total: Number(sale.returned_total) || 0,
      returned_khata_total: Number(sale.returned_khata_total) || 0,
      returned_cash_total: Number(sale.returned_cash_total) || 0,
      due_amount: Number(sale.due_amount) || 0,
      paid_amount: Number(sale.paid_amount) || 0,
      tax: sale.tax,
      total: sale.total,
      tendered: sale.tendered,
      change: sale.change,
      reprint: !sale._pending,
      pending_sync: !!sale._pending,
    });
  };

  const openDetail = async (sale) => {
    if (!online) {
      openDetailLocal(sale);
      return;
    }
    setDetailLoading(true);
    setDetail({ invoice_no: sale.invoice_no, _loading: true });
    try {
      const full = await salesApi.get(sale.id);
      const src = full || sale;
      const items = (src.items || src.sale_items || []).map((it) => ({
        product_id: it.product_id,
        variant_id: it.variant_id || null,
        name: it.name || it.product_name || '—',
        variant_name: it.variant_name || '',
        qty: it.qty,
        returned_qty: Number(it.returned_qty || 0),
        rate: it.rate,
        line_discount: Number(it.line_discount) || 0,
        amount: it.amount ?? it.qty * it.rate,
        serial_no: it.serial_no || '',
      }));
      setDetail({
        id: src.id ?? sale.id,
        invoice_no: src.invoice_no || sale.invoice_no,
        date: fmtDateTime(src.created_at || src.date || sale.created_at),
        cashier: src.cashier_name || src.cashier || sale.cashier || 'Admin',
        customer_id: src.customer_id ?? sale.customer_id ?? null,
        customer_name: src.customer_name || '',
        payment_method: src.payment_method || sale.payment_method,
        return_status: src.return_status || sale.return_status,
        voided: src.voided || sale.voided,
        items,
        subtotal: src.subtotal,
        discount: src.discount,
        promo_code: src.promo_code || '',
        promo_discount: Number(src.promo_discount) || 0,
        loyalty_discount: Number(src.loyalty_discount) || 0,
        returned_total: Number(src.returned_total) || 0,
        returned_khata_total: Number(src.returned_khata_total) || 0,
        returned_cash_total: Number(src.returned_cash_total) || 0,
        due_amount: Number(src.due_amount) || 0,
        paid_amount: Number(src.paid_amount) || 0,
        tax: src.tax,
        total: src.total,
        tendered: src.tendered,
        change: src.change,
        reprint: true,
      });
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const openReturnModal = async (saleRow) => {
    let full = saleRow;
    if (online && saleRow.id && !saleRow.items) {
      try {
        full = await salesApi.get(saleRow.id);
      } catch {}
    }
    const items = (full?.items || full?.sale_items || []).map((it, idx) => ({
      ...returnLineFromSaleItem(it, idx),
      line_discount: Number(it.line_discount) || 0,
      unit_multiplier: Number(it.unit_multiplier || 1),
    }));
    setReturnLines(items);
    setReturnUuid(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rtn_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
    // Variant choices per product: lets the user confirm which variant is
    // being returned (legacy lines without variant_id) and pick an
    // exchange replacement variant.
    const productIds = [...new Set(items.map((l) => l.product_id).filter(Boolean))];
    const options = {};
    await Promise.all(productIds.map(async (pid) => {
      try {
        const p = await api(`/api/products/${pid}`);
        if (Array.isArray(p?.variants) && p.variants.length > 0) options[pid] = p.variants;
      } catch {}
    }));
    setReturnVariantOptions(options);
    setRefundMethod(full?.customer_id && ['khata', 'credit'].includes(String(full?.payment_method || '').toLowerCase()) ? 'khata_credit' : 'cash');
    setReturnReason('Customer Return / Exchange');
    setReturnModal(full);
  };

  // Refund preview uses the same math the server/fallback will apply:
  // NET paid value of the returned units (discounts/promo/loyalty/tax
  // reverse proportionally), khata settled before cash.
  const refundCalc = useMemo(() => {
    if (!returnModal) return { lines: [], refundTotal: 0, khataPart: 0, cashPart: 0 };
    const saleForMath = {
      total: Number(returnModal.total) || 0,
      due_amount: Number(returnModal.due_amount) || 0,
      returned_total: Number(returnModal.returned_total) || 0,
      items: returnLines.map((l) => ({
        product_id: l.product_id,
        variant_id: l.picked_variant_id || l.variant_id,
        name: l.name,
        qty: l.sold_qty,
        rate: l.rate,
        line_discount: l.line_discount,
        returned_qty: l.returned_qty,
        unit_multiplier: l.unit_multiplier,
        serial_no: l.serial_no,
      })),
    };
    return computeRefund({
      sale: saleForMath,
      requests: returnLines.filter((l) => Number(l.qty) > 0).map((l) => ({
        line_index: l.line_index,
        qty: Number(l.qty) || 0,
        condition: l.condition,
        serial_no: l.serial_no,
      })),
      priorKhataPart: Number(returnModal.returned_khata_total) || 0,
      hasCustomer: !!returnModal.customer_id,
      refundMethod,
    });
  }, [returnModal, returnLines, refundMethod]);
  const refundTotal = refundCalc.refundTotal;
  const refundByLine = useMemo(() => {
    const map = new Map();
    for (const l of refundCalc.lines || []) map.set(l.index, l.amount);
    return map;
  }, [refundCalc]);

  const updateReturnLine = (idx, patch) =>
    setReturnLines((prev) => prev.map((x, j) => (j === idx ? { ...x, ...patch } : x)));

  const submitReturn = async (e) => {
    e?.preventDefault?.();
    if (!returnModal || refundTotal <= 0) return;
    setReturningBusy(true);
    try {
      const payload = {
        items: returnLines
          .filter((l) => Number(l.qty) > 0)
          .map((l) => {
            const opts = returnVariantOptions[l.product_id] || [];
            const picked = opts.find((v) => String(v.id) === String(l.picked_variant_id));
            const exchange = opts.find((v) => String(v.id) === String(l.exchange_variant_id));
            return {
              // line_index + name identify the exact sale line for the
              // refund matcher (same identity the preview uses). Without
              // them the server/fallback could not match the request to
              // a line and rejected valid returns.
              line_index: l.line_index,
              name: l.name,
              product_id: l.product_id,
              variant_id: l.picked_variant_id || l.variant_id || null,
              variant_name: picked ? variantDisplayName(picked) : l.variant_name || '',
              qty: Number(l.qty),
              rate: Number(l.refund_rate ?? l.rate) || 0,
              condition: l.condition,
              serial_no: l.serial_no || '',
              ...(exchange
                ? { exchange_variant_id: exchange.id, exchange_variant_name: variantDisplayName(exchange) }
                : {}),
            };
          }),
        refund_method: refundMethod,
        reason: returnReason.trim() || 'Customer Return',
        return_uuid: returnUuid || undefined,
      };
      const res = await api(`/api/sales/${returnModal.id}/return`, { method: 'POST', body: payload });
      toast.success(lang === 'ur' ? `واپسی درج ہو گئی (${res.return_no || 'Saved'})` : `Return processed (${res.return_no || 'Saved'})`);
      setReturnModal(null);
      setDetail(null);
      setReturnSlip(res);
      await Promise.all([loadSales(), loadReturns()]);
    } catch (err) {
      toast.error(err.message || 'Return failed');
    } finally {
      setReturningBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
          {t('sales.title')}
        </h1>
        <div className="flex gap-2">
          {[
            ['invoices', lang === 'ur' ? '🧾 فروخت کے بل (Invoices)' : '🧾 Sales Invoices'],
            ['returns', lang === 'ur' ? '↩️ واپسی و ریفنڈ (Returns)' : '↩️ Sales Returns & Refunds'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSalesTab(id)}
              className={cx(
                'px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-extrabold border transition cursor-pointer',
                salesTab === id
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:border-emerald-500'
              )}
            >
              {label}
              {id === 'returns' && returnsList.length > 0 && (
                <span className="ms-1.5 px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] font-mono">
                  {returnsList.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {!online && (
        <div className="rounded-[12px] border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-800 dark:text-amber-300">
          Offline — showing local sales. Pending sales sync automatically when you're back online.
        </div>
      )}

      {salesTab === 'invoices' ? (
        <>
          <div className="card p-3 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'ur' ? 'انوائس نمبر یا گاہک تلاش کریں…' : 'Search invoice # or customer…'}
                className="ps-10"
              />
            </div>
          </div>

          <div className="card overflow-hidden">
            {loading ? (
              <TableSkeleton rows={6} cols={6} className="border-0 shadow-none" />
            ) : visibleRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<IconReceipt className="w-7 h-7" />}
                  title={t('sales.noSales')}
                  message={t('sales.noSalesHint')}
                  actionLabel={t('pos.newSale')}
                  actionTo="/pos"
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] table-sticky-first">
                    <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                      <tr>
                        <th className="th">{t('sales.invoice')}</th>
                        <th className="th">{t('sales.date')}</th>
                        <th className="th">{t('sales.cashier')} / Customer</th>
                        <th className="th text-end">{t('sales.items')}</th>
                        <th className="th text-end">{t('sales.total')}</th>
                        <th className="th text-end">{t('sales.method')}</th>
                        <th className="th text-end">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {visibleRows.map((s) => (
                        <tr
                          key={s.id}
                          onClick={() => openDetail(s)}
                          className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition cursor-pointer"
                        >
                          <td className="td font-mono font-bold text-accent-dark dark:text-accent-strong">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{s.invoice_no}</span>
                              {s._pending && <Badge tone="amber">Pending</Badge>}
                              {s.voided && <Badge tone="red">Voided</Badge>}
                              {s.return_status === 'returned' && <Badge tone="red">Returned</Badge>}
                              {s.return_status === 'partial_return' && <Badge tone="amber">Partial Return</Badge>}
                            </div>
                          </td>
                          <td className="td text-sm text-muted">{fmtDateTime(s.created_at || s.date)}</td>
                          <td className="td text-sm">
                            <div className="font-semibold">{s.customer_name || 'Walk-in'}</div>
                            <div className="text-xs text-muted">{s.cashier_name || s.cashier || 'Admin'}</div>
                          </td>
                          <td className="td text-end font-mono">{s.items_count ?? s.items?.length ?? '—'}</td>
                          <td className="td text-end font-mono font-bold">{fmtRs(s.total)}</td>
                          <td className="td text-end">{methodBadge(s.payment_method)}</td>
                          <td className="td text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            {!s.voided && !s._pending && s.return_status !== 'returned' && (
                              <button
                                type="button"
                                onClick={() => openReturnModal(s)}
                                className="min-h-[36px] px-2.5 text-xs font-extrabold text-rose-600 dark:text-rose-400 hover:underline"
                              >
                                ↩️ Return
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t border-line dark:border-white/10">
                    <Button
                      variant="secondary"
                      className="!min-h-[40px]"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <IconChevronLeft className="w-4 h-4" /> Prev
                    </Button>
                    <span className="text-sm font-semibold text-muted">
                      {page} / {totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      className="!min-h-[40px]"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next <IconChevronLeft className="w-4 h-4 rotate-180" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      ) : (
        /* Sales Returns & Refunds Tab */
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="card p-3.5">
              <div className="text-[11px] font-bold text-muted uppercase">{lang === 'ur' ? 'کل واپسی بل' : 'Return Credit Notes'}</div>
              <div className="text-xl font-extrabold font-mono mt-1">{returnsList.length}</div>
            </div>
            <div className="card p-3.5 border-rose-500/30 bg-rose-500/5">
              <div className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase">{lang === 'ur' ? 'کل ریفنڈ رقم' : 'Total Refunded'}</div>
              <div className="text-xl font-extrabold font-mono text-rose-600 dark:text-rose-400 mt-1">
                {fmtRs(returnsList.reduce((s, r) => s + Number(r.refund_total || 0), 0))}
              </div>
            </div>
            <div className="card p-3.5 border-emerald-500/30 bg-emerald-500/5">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">{lang === 'ur' ? 'اسٹاک میں واپس' : 'Restocked Units'}</div>
              <div className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {returnsList.reduce(
                  (s, r) => s + (r.items || []).filter((x) => x.condition === 'good').reduce((a, x) => a + Number(x.qty || 0), 0),
                  0
                )}
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            {returnsLoading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
              </div>
            ) : returnsList.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<IconReceipt className="w-7 h-7" />}
                  title={lang === 'ur' ? 'ابھی کوئی واپسی درج نہیں' : 'No Sales Returns Yet'}
                  message={lang === 'ur' ? 'کسی بھی فروخت کے بل پر "Return" کلک کر کے سامان واپس اور اسٹاک بحال کریں۔' : 'Open the Sales Invoices tab and click "↩️ Return" on any bill to process a partial or full return.'}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px]">
                  <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                    <tr>
                      <th className="th">Return #</th>
                      <th className="th">Invoice #</th>
                      <th className="th">Customer</th>
                      <th className="th">Returned Items</th>
                      <th className="th">Refund Mode</th>
                      <th className="th text-end">Refund Amount</th>
                      <th className="th text-end">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line dark:divide-white/10">
                    {returnsList.map((r) => (
                      <tr key={r.id} onClick={() => setReturnSlip(r)} className="hover:bg-gray-50/70 dark:hover:bg-white/5 cursor-pointer">
                        <td className="td font-mono font-bold text-rose-600 dark:text-rose-400">{r.return_no}</td>
                        <td className="td font-mono text-xs">{r.invoice_no}</td>
                        <td className="td font-semibold">{r.customer_name || 'Walk-in'}</td>
                        <td className="td text-xs">
                          {(r.items || []).map((x) => `${x.name}${x.variant_name ? ` (${x.variant_name})` : ''} ×${x.qty} (${x.condition})`).join(', ')}
                        </td>
                        <td className="td">
                          <Badge tone={r.refund_method === 'khata_credit' ? 'accent' : 'amber'}>
                            {r.refund_method === 'khata_credit' ? 'Khata Credit' : 'Cash Refund'}
                          </Badge>
                        </td>
                        <td className="td text-end font-mono font-bold text-rose-600 dark:text-rose-400">{fmtRs(r.refund_total)}</td>
                        <td className="td text-end text-xs text-muted">{fmtDateTime(r.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detail Receipt modal (Portal + Fixed Viewport Safe) */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={t('sales.detail')}
        wide={detailFormat === 'A4'}
        footer={
          detail && !detail._loading ? (
            <>
              {!detail.voided && !detail.pending_sync && detail.return_status !== 'returned' && (
                <Button
                  variant="danger"
                  onClick={() => openReturnModal(detail)}
                >
                  ↩️ {lang === 'ur' ? 'واپسی / ریفنڈ' : 'Process Return'}
                </Button>
              )}
              <Button variant="secondary" onClick={() => window.print()}>
                <IconPrint className="w-5 h-5" /> {detailFormat === 'A4' ? (lang === 'ur' ? 'کیش میمو پرنٹ کریں' : 'Print Cash Memo') : t('sales.reprint')}
              </Button>
              {detail.id && (
                <Button
                  variant="secondary"
                  onClick={() => window.open(`/print/invoice/${detail.id}`, '_blank', 'noopener')}
                >
                  <IconPrint className="w-5 h-5" /> {lang === 'ur' ? 'فل پیج انوائس ونڈو' : t('sales.a4Invoice')}
                </Button>
              )}
            </>
          ) : null
        }
      >
        <div className="space-y-3">
          {detail && !detail._loading && (
            <div className="flex items-center justify-between pb-2 border-b border-line dark:border-white/10">
              <div className="flex items-center gap-1.5 p-1 bg-slate-200 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setDetailFormat('80mm')}
                  className={cx(
                    'px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer',
                    detailFormat === '80mm'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-muted hover:text-slate-900 dark:hover:text-white'
                  )}
                >
                  🧾 80mm Thermal
                </button>
                <button
                  type="button"
                  onClick={() => setDetailFormat('A4')}
                  className={cx(
                    'px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer',
                    detailFormat === 'A4'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-muted hover:text-slate-900 dark:hover:text-white'
                  )}
                >
                  📄 Cash Memo / A4
                </button>
              </div>
              <span className="text-[11px] font-mono text-muted">
                #{detail.invoice_no}
              </span>
            </div>
          )}

          {detailLoading || detail?._loading ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-40" />
              <Skeleton className="h-6 w-2/3" />
            </div>
          ) : (
            detail && (
              <div className={cx(
                'flex justify-center rounded-[12px] p-2 sm:p-4 overflow-x-auto',
                detailFormat === 'A4' ? 'bg-white text-black' : 'bg-gray-100 dark:bg-white/5'
              )}>
                <Receipt sale={detail} store={store} format={detailFormat} />
              </div>
            )
          )}
        </div>
      </Modal>

      {/* Process Sales Return Modal */}
      <Modal
        open={!!returnModal}
        onClose={() => setReturnModal(null)}
        title={`↩️ Process Return — ${returnModal?.invoice_no || ''}`}
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setReturnModal(null)} disabled={returningBusy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submitReturn} disabled={returningBusy || refundTotal <= 0}>
              <IconCheck className="w-5 h-5" /> {returningBusy ? 'Processing…' : `Confirm Return (${fmtRs(refundTotal)})`}
            </Button>
          </>
        }
      >
        <form onSubmit={submitReturn} className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-line dark:border-white/10">
            <table className="w-full min-w-[540px] text-sm">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">Product</th>
                  <th className="th text-end">Sold</th>
                  <th className="th text-end">Return Qty</th>
                  <th className="th">Condition</th>
                  <th className="th text-end">Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {returnLines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="td">
                      <div className="font-bold">{l.name}</div>
                      {l.variant_name && (
                        <div className="mt-0.5"><Badge tone="accent">{l.variant_name}</Badge></div>
                      )}
                      {l.serial_no && <div className="text-[10px] font-mono text-purple-600 dark:text-purple-400">IMEI: {l.serial_no}</div>}
                      <div className="text-xs text-muted font-mono">
                        {fmtRs(l.refund_rate ?? l.rate)} each
                        {Number(l.refund_rate) !== Number(l.rate) && (
                          <span> ({lang === 'ur' ? 'ڈسکاؤنٹ کے بعد' : 'after discount'}; {fmtRs(l.rate)})</span>
                        )}
                      </div>
                      {(returnVariantOptions[l.product_id] || []).length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {!l.variant_id && (
                            <Select
                              value={l.picked_variant_id || ''}
                              onChange={(e) => updateReturnLine(idx, { picked_variant_id: e.target.value })}
                              className="!min-h-[36px] text-xs"
                              aria-label="Variant being returned"
                            >
                              <option value="">{lang === 'ur' ? 'ویرینٹ منتخب کریں (واپس ہونے والا)' : 'Pick returned variant…'}</option>
                              {(returnVariantOptions[l.product_id] || []).map((v) => (
                                <option key={v.id} value={v.id}>
                                  {variantDisplayName(v)} (stock {v.stock_qty ?? 0})
                                </option>
                              ))}
                            </Select>
                          )}
                          <Select
                            value={l.exchange_variant_id || ''}
                            onChange={(e) => updateReturnLine(idx, { exchange_variant_id: e.target.value })}
                            className="!min-h-[36px] text-xs"
                            aria-label="Exchange replacement variant"
                          >
                            <option value="">{lang === 'ur' ? 'تبادلہ نہیں (صرف واپسی)' : 'No exchange (return only)'}</option>
                            {(returnVariantOptions[l.product_id] || [])
                              .filter((v) => String(v.id) !== String(l.picked_variant_id || l.variant_id || ''))
                              .map((v) => (
                                <option key={v.id} value={v.id}>
                                  {lang === 'ur' ? 'تبادلہ:' : 'Exchange for:'} {variantDisplayName(v)} (stock {v.stock_qty ?? 0})
                                </option>
                              ))}
                          </Select>
                        </div>
                      )}
                    </td>
                    <td className="td text-end font-mono">
                      {l.sold_qty} {l.returned_qty > 0 ? <span className="text-xs text-rose-500">(-{l.returned_qty})</span> : ''}
                    </td>
                    <td className="td text-end">
                      <Input
                        type="number"
                        min="0"
                        max={l.max_qty}
                        step="any"
                        value={l.qty}
                        onChange={(e) => {
                          const v = Math.min(l.max_qty, Math.max(0, Number(e.target.value) || 0));
                          setReturnLines((prev) => prev.map((x, j) => (j === idx ? { ...x, qty: v } : x)));
                        }}
                        className="!w-24 ms-auto text-end font-mono"
                      />
                    </td>
                    <td className="td">
                      <Select
                        value={l.condition}
                        onChange={(e) => setReturnLines((prev) => prev.map((x, j) => (j === idx ? { ...x, condition: e.target.value } : x)))}
                        className="!min-h-[38px] text-xs"
                      >
                        <option value="good">✅ Good (Restock)</option>
                        <option value="damaged">⚠️ Damaged (No Restock)</option>
                      </Select>
                    </td>
                    <td className="td text-end font-mono font-bold text-rose-600 dark:text-rose-400">
                      {fmtRs(refundByLine.get(idx) || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {refundTotal > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
              <span className="font-bold">{lang === 'ur' ? 'کل واپسی' : 'Total Refund'}: {fmtRs(refundTotal)}</span>
              {refundCalc.khataPart > 0 && <span>📒 {lang === 'ur' ? 'کھاتہ میں جمع' : 'Khata credit'}: {fmtRs(refundCalc.khataPart)}</span>}
              {refundCalc.cashPart > 0 && <span>💵 {lang === 'ur' ? 'نقد واپسی' : 'Cash back'}: {fmtRs(refundCalc.cashPart)}</span>}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={lang === 'ur' ? 'واپسی / ریفنڈ طریقہ' : 'Refund Settlement Method'}>
              <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
                <option value="cash">💵 Cash Refund (نقد واپسی)</option>
                {returnModal?.customer_id && (
                  <option value="khata_credit">📒 Credit Customer Khata (کھاتہ میں جمع)</option>
                )}
              </Select>
            </Field>
            <Field label={lang === 'ur' ? 'واپسی کی وجہ' : 'Return Reason / Note'}>
              <Input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Defective / Size Exchange / Excess Qty" />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Return Credit Note Slip Modal */}
      <Modal
        open={!!returnSlip}
        onClose={() => setReturnSlip(null)}
        title={`Credit Note — ${returnSlip?.return_no || ''}`}
        footer={
          <Button variant="secondary" onClick={() => window.print()}>
            <IconPrint className="w-5 h-5" /> Print Credit Note
          </Button>
        }
      >
        {returnSlip && (
          <div id="receipt-print-area" className="bg-white text-black p-5 rounded-xl border border-black/15 font-mono text-sm space-y-3">
            <div className="text-center border-b border-dashed border-black/25 pb-3">
              <div className="font-extrabold text-base">{store?.store_name || 'Shopigo Commercial ERP'}</div>
              <div className="text-xs font-bold text-rose-700 mt-1">SALES RETURN / CREDIT NOTE</div>
              <div className="text-xs mt-1">Return #: <strong>{returnSlip.return_no}</strong> · Ref Invoice: <strong>{returnSlip.invoice_no}</strong></div>
              <div className="text-xs">Customer: {returnSlip.customer_name || 'Walk-in'} · {fmtDateTime(returnSlip.created_at)}</div>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-black/20">
                  <th className="text-start py-1">Item</th>
                  <th className="text-center py-1">Qty</th>
                  <th className="text-end py-1">Amt</th>
                </tr>
              </thead>
              <tbody>
                {(returnSlip.items || []).map((it, i) => (
                  <tr key={i} className="border-b border-black/10">
                    <td className="py-1">{it.name}{it.variant_name ? ` (${it.variant_name})` : ''} ({it.condition})</td>
                    <td className="text-center py-1">{it.qty}</td>
                    <td className="text-end py-1">{fmtRs(it.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between font-extrabold text-base border-t border-black/25 pt-2">
              <span>Total Refund ({returnSlip.refund_method === 'khata_credit' ? 'Khata Credit' : returnSlip.refund_method === 'folio' ? 'Folio Adjustment' : 'Cash'})</span>
              <span>{fmtRs(returnSlip.refund_total)}</span>
            </div>
            {(Number(returnSlip.khata_part) > 0 || Number(returnSlip.cash_part) > 0) && (
              <div className="text-xs space-y-0.5">
                {Number(returnSlip.khata_part) > 0 && <div className="flex justify-between"><span>Khata Credit</span><span>{fmtRs(returnSlip.khata_part)}</span></div>}
                {Number(returnSlip.cash_part) > 0 && <div className="flex justify-between"><span>Cash Refund</span><span>{fmtRs(returnSlip.cash_part)}</span></div>}
              </div>
            )}
            {returnSlip.reason && <div className="text-xs opacity-75">Reason: {returnSlip.reason}</div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
