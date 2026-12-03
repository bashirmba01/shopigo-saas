import { useEffect, useState } from 'react';
import { salesApi, settingsApi, fmtRs, fmtDateTime } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import Receipt from '../components/Receipt';
import { db } from '../offline/db';
import { useOffline } from '../offline/useOffline';
import {
  Button, Modal, Skeleton, EmptyState, Badge, cx,
} from '../components/ui';
import { IconReceipt, IconPrint, IconChevronLeft } from '../components/icons';

const PAGE_SIZE = 15;

function methodBadge(method) {
  const m = String(method || '').toLowerCase();
  if (m === 'cash') return <Badge tone="green">Cash</Badge>;
  if (m === 'card') return <Badge tone="accent">Card</Badge>;
  if (m === 'split') return <Badge tone="amber">Split</Badge>;
  return <Badge>{method || '—'}</Badge>;
}

export default function Sales() {
  const { t, lang } = useLang();
  const toast = useToast();
  const { online } = useOffline();
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [store, setStore] = useState({});
  const [detailFormat, setDetailFormat] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_paper_size')) || '80mm');

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      // Offline: pending outbox sales (marked Pending) + last synced snapshot.
      if (!online) {
        try {
          const [outboxRows, cached] = await Promise.all([
            db.outbox.orderBy('id').reverse().toArray(),
            db.sales_cache.orderBy('id').reverse().toArray(),
          ]);
          if (!alive) return;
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
          if (alive) toast.error(err.message);
        } finally {
          if (alive) setLoading(false);
        }
        return;
      }
      try {
        const res = await salesApi.list({ page, limit: PAGE_SIZE });
        if (!alive) return;
        const data = Array.isArray(res) ? res : res?.data || [];
        const total = Number(res?.total ?? data.length);
        setRows(data);
        setTotalPages(Math.max(1, Math.ceil(total / (Number(res?.limit) || PAGE_SIZE))));
      } catch (err) {
        if (alive && err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [page, online]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    settingsApi
      .get()
      .then(setStore)
      .catch(() => {
        // Offline: store name/address for receipts from the local cache.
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

  // Offline receipt: build the receipt from the local row (outbox or
  // last-synced cache) — no server round-trip.
  const openDetailLocal = (sale) => {
    const items = (sale.items || []).map((it) => ({
      name: it.name || `#${it.product_id}`,
      variant_name: it.variant_name || '',
      qty: it.qty,
      rate: it.rate,
      line_discount: Number(it.line_discount) || 0,
      amount: it.amount ?? it.qty * it.rate,
    }));
    setDetail({
      id: sale._pending ? null : sale.id,
      invoice_no: sale.invoice_no,
      date: fmtDateTime(sale.created_at),
      cashier: sale.cashier_name || sale.cashier || '',
      customer_name: sale.customer_name || '',
      payment_method: sale.payment_method,
      items,
      subtotal: sale.subtotal,
      discount: sale.discount,
      promo_code: sale.promo_code || '',
      promo_discount: Number(sale.promo_discount) || 0,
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
      const items = (full.items || full.sale_items || []).map((it) => ({
        name: it.name || it.product_name || '—',
        variant_name: it.variant_name || '',
        qty: it.qty,
        rate: it.rate,
        line_discount: Number(it.line_discount) || 0,
        amount: it.amount ?? it.qty * it.rate,
      }));
      setDetail({
        id: full.id ?? sale.id,
        invoice_no: full.invoice_no || sale.invoice_no,
        date: fmtDateTime(full.created_at || full.date || sale.created_at),
        cashier: full.cashier_name || full.cashier || sale.cashier || '',
        customer_name: full.customer_name || '',
        payment_method: full.payment_method || sale.payment_method,
        items,
        subtotal: full.subtotal,
        discount: full.discount,
        promo_code: full.promo_code || '',
        promo_discount: Number(full.promo_discount) || 0,
        tax: full.tax,
        total: full.total,
        tendered: full.tendered,
        change: full.change,
        reprint: true,
      });
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>{t('sales.title')}</h1>
      {!online && (
        <div className="rounded-[12px] border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-800 dark:text-amber-300">
          Offline — showing local sales. Pending sales sync automatically when you're back online.
        </div>
      )}

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IconReceipt className="w-7 h-7" />}
              title={t('sales.noSales')}
              message={t('sales.noSalesHint')}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                  <tr>
                    <th className="th">{t('sales.invoice')}</th>
                    <th className="th">{t('sales.date')}</th>
                    <th className="th">{t('sales.cashier')}</th>
                    <th className="th text-end">{t('sales.items')}</th>
                    <th className="th text-end">{t('sales.total')}</th>
                    <th className="th text-end">{t('sales.method')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line dark:divide-white/10">
                  {rows.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => openDetail(s)}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition cursor-pointer"
                    >
                      <td className="td font-mono font-bold text-accent-dark dark:text-accent">
                        {s.invoice_no}
                        {s._pending && (
                          <Badge tone="amber" className="ms-2">Pending</Badge>
                        )}
                      </td>
                      <td className="td text-sm text-muted">{fmtDateTime(s.created_at || s.date)}</td>
                      <td className="td text-sm">{s.cashier_name || s.cashier || '—'}</td>
                      <td className="td text-end font-mono">{s.items_count ?? s.items?.length ?? '—'}</td>
                      <td className="td text-end font-mono font-bold">{fmtRs(s.total)}</td>
                      <td className="td text-end">{methodBadge(s.payment_method)}</td>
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

      {/* Detail modal */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={t('sales.detail')}
        wide={detailFormat === 'A4'}
        footer={
          detail && !detail._loading ? (
            <>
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
    </div>
  );
}
