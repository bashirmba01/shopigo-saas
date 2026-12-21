/* NAV: path=/alerts labelKey=nav.alerts roles=admin,manager packs=all */
import { useEffect, useState } from 'react';
import { api, fmtDateTime } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Select, Skeleton, EmptyState, Badge, cx,
} from '../components/ui';
import { IconBell, IconRefresh } from '../components/icons';
import { lowStockRows } from '../utils/variants';

const PAGE_SIZE = 25;

function statusBadge(status) {
  const s = String(status || '');
  if (s === 'sent') return <Badge tone="green">{s}</Badge>;
  if (s === 'failed') return <Badge tone="red">{s}</Badge>;
  if (s === 'sending') return <Badge tone="amber">{s}</Badge>;
  return <Badge>{s}</Badge>;
}

export default function Alerts() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(null);
  const [stockRows, setStockRows] = useState([]);
  const [stockLoading, setStockLoading] = useState(true);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const load = async (p = page, st = status) => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((p - 1) * PAGE_SIZE),
        ...(st ? { status: st } : {}),
      });
      const r = await api(`/api/alerts/log?${q}`);
      setRows(Array.isArray(r?.rows) ? r.rows : []);
      setTotal(Number(r?.total || 0));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadStock = async () => {
    setStockLoading(true);
    try {
      const r = await api('/api/products');
      const list = Array.isArray(r) ? r : r?.data || [];
      setStockRows(lowStockRows(list));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setStockLoading(false);
    }
  };

  useEffect(() => { load(1, status); setPage(1); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(page, status); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadStock(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = async (id) => {
    setRetrying(id);
    try {
      await api(`/api/alerts/retry/${id}`, { method: 'POST' });
      toast.success(t('alerts.retried'));
      load(page, status);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setRetrying(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
          {t('alerts.title')}
        </h1>
        <div className="flex items-center gap-3">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
            <option value="">{t('alerts.all')}</option>
            <option value="pending">pending</option>
            <option value="sending">sending</option>
            <option value="sent">sent</option>
            <option value="failed">failed</option>
          </Select>
          <Button variant="secondary" onClick={() => { load(page, status); loadStock(); }}>
            <IconRefresh className="w-5 h-5" />
          </Button>
        </div>
      </div>

      {/* Low stock per variant — a variant at 0 must alert even when the
          product total across other variants looks healthy. */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-line dark:border-white/10">
          <h2 className={cx('text-base font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
            {lang === 'ur' ? '📉 کم اسٹاک (ویرینٹ کے حساب سے)' : '📉 Low Stock (per variant)'}
          </h2>
          <div className="flex gap-2">
            <Badge tone="red">{stockRows.filter((r) => r.status === 'out').length} {lang === 'ur' ? 'ختم' : 'out'}</Badge>
            <Badge tone="amber">{stockRows.filter((r) => r.status === 'low').length} {lang === 'ur' ? 'کم' : 'low'}</Badge>
          </div>
        </div>
        {stockLoading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10" />)}
          </div>
        ) : stockRows.length === 0 ? (
          <div className="p-4 text-sm font-bold text-emerald-600 dark:text-emerald-400">
            ✅ {lang === 'ur' ? 'تمام اسٹاک ٹھیک ہے — کوئی ویرینٹ کم نہیں' : 'All stock healthy — no variant is low or out'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{lang === 'ur' ? 'پروڈکٹ' : 'Product'}</th>
                  <th className="th">{lang === 'ur' ? 'ویرینٹ' : 'Variant'}</th>
                  <th className="th text-end">{lang === 'ur' ? 'ویرینٹ اسٹاک' : 'Variant Stock'}</th>
                  <th className="th text-end">{lang === 'ur' ? 'پروڈکٹ کل' : 'Product Total'}</th>
                  <th className="th text-end">{lang === 'ur' ? 'حد' : 'Threshold'}</th>
                  <th className="th">{lang === 'ur' ? 'حالت' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {stockRows.map((r) => (
                  <tr key={`${r.product_id}-${r.variant_id ?? 'base'}`} className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition">
                    <td className="td font-bold">{r.product_name}</td>
                    <td className="td">
                      {r.has_variants ? (
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold">{r.variant_name}</span>
                          {r.size && <Badge>{r.size}</Badge>}
                          {r.color && <Badge tone="accent">{r.color}</Badge>}
                        </span>
                      ) : (
                        <span className="text-muted text-sm">—</span>
                      )}
                    </td>
                    <td className={cx('td text-end font-mono font-bold', r.status === 'out' ? 'text-danger' : 'text-warn')}>
                      {r.stock}
                    </td>
                    <td className="td text-end font-mono">{r.product_total}</td>
                    <td className="td text-end font-mono text-muted">{r.threshold}</td>
                    <td className="td">
                      {r.status === 'out'
                        ? <Badge tone="red">{lang === 'ur' ? 'ختم' : 'Out of stock'}</Badge>
                        : <Badge tone="amber">{lang === 'ur' ? 'کم اسٹاک' : 'Low'}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IconBell className="w-7 h-7" />}
              title={t('alerts.empty')}
              message={t('alerts.emptyHint')}
              actionLabel={t('prod.title')}
              actionTo="/products"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{t('alerts.to')}</th>
                  <th className="th">{t('alerts.channel')}</th>
                  <th className="th">{t('alerts.providerCol')}</th>
                  <th className="th">{t('alerts.template')}</th>
                  <th className="th">{t('alerts.status')}</th>
                  <th className="th text-end">{t('alerts.attempts')}</th>
                  <th className="th">{t('alerts.error')}</th>
                  <th className="th text-end">{t('alerts.time')}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {rows.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition">
                    <td className="td font-mono text-sm" dir="ltr">{m.to_phone || m.to || '—'}</td>
                    <td className="td"><Badge>{m.channel}</Badge></td>
                    <td className="td font-mono text-sm">{m.provider || '—'}</td>
                    <td className="td font-mono text-sm">
                      {m.template_key || '—'}
                      {m.wa_template_name && (
                        <span className="block text-xs text-muted" dir="ltr">{m.wa_template_name}</span>
                      )}
                    </td>
                    <td className="td">{statusBadge(m.status)}</td>
                    <td className="td text-end font-mono">{m.attempts}</td>
                    <td className="td text-sm text-red-700 dark:text-red-300 max-w-[240px] truncate" title={m.error || ''}>
                      {m.error || '—'}
                    </td>
                    <td className="td text-end text-sm whitespace-nowrap">{fmtDateTime(m.created_at)}</td>
                    <td className="td text-end whitespace-nowrap">
                      {m.status === 'failed' && (
                        <Button
                          variant="secondary"
                          className="!min-h-0 !py-1.5 !px-3 text-sm"
                          onClick={() => retry(m.id)}
                          disabled={retrying === m.id}
                        >
                          {t('alerts.retry')}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ‹
          </Button>
          <span className="text-sm text-muted font-mono" dir="ltr">{page} / {totalPages}</span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            ›
          </Button>
        </div>
      )}
    </div>
  );
}
