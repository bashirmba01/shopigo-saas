// Payment Voucher — standalone print route: /print/voucher/:type/:id
// type = expense | supplier_payment. Rendered WITHOUT the app Shell.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, settingsApi, fmtRs, fmtDate, API_BASE } from '../../api';
import { useLang } from '../../lang';
import { useToast } from '../../toast';
import { amountToWords } from '../../utils/num2words';
import { IconPrint, IconChevronLeft } from '../../components/icons';
import './print.css';

const MODE_KEYS = { cash: 'vch.cash', bank: 'vch.bank', transfer: 'vch.transfer' };

export default function VoucherPrint() {
  const { type, id } = useParams();
  const { t, lang } = useLang();
  const toast = useToast();
  const [voucher, setVoucher] = useState(null);
  const [store, setStore] = useState({});
  const [loading, setLoading] = useState(true);
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [v, cfg] = await Promise.all([
          api(`/api/vouchers/${type}/${id}`),
          settingsApi.get().catch(() => ({})),
        ]);
        if (!alive) return;
        setVoucher(v);
        setStore(cfg || {});
      } catch (err) {
        if (!alive) return;
        if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [type, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const logo = store.logo || store.logo_url || null;
  const logoSrc = logo ? (String(logo).startsWith('http') || String(logo).startsWith('data:') ? logo : `${API_BASE}${logo}`) : null;
  const mode = String(voucher?.payment_mode || 'cash').toLowerCase();

  return (
    <div id="print-root">
      <div className="print-toolbar">
        <div className="pt-title">{t('vch.title')} · {voucher?.voucher_no || ''}</div>
        <div className="pt-actions">
          <button className="print-btn" onClick={() => window.history.back()}>
            <IconChevronLeft className="w-4 h-4" /> {t('vch.back')}
          </button>
          <button className="print-btn primary" onClick={() => window.print()}>
            <IconPrint className="w-4 h-4" /> {t('vch.print')}
          </button>
        </div>
      </div>

      <div className="print-preview-wrap">
        {loading ? (
          <div className="a4-sheet"><p>…</p></div>
        ) : !voucher ? (
          <div className="a4-sheet"><p>{t('vch.notFound')}</p></div>
        ) : (
          <div className="a4-sheet" dir={lang === 'ur' ? 'rtl' : 'ltr'}>
            {/* ===== Header ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '3px solid #0ea5e9', paddingBottom: 12, marginBottom: 16 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {logoSrc && <img src={logoSrc} alt="logo" style={{ width: 52, height: 52, objectFit: 'contain' }} />}
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800 }} className={fontCls}>{store.store_name || 'Shopigo'}</div>
                  {store.store_address && <div style={{ fontSize: 10 }}>{store.store_address}</div>}
                  {store.store_phone && <div style={{ fontSize: 10 }}>Tel: {store.store_phone}</div>}
                </div>
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 2, color: '#0ea5e9' }}>{t('vch.title')}</div>
            </div>

            {/* ===== Voucher meta ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, fontSize: 11 }}>
              <div><strong>{t('vch.voucherNo')}: </strong><span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{voucher.voucher_no}</span></div>
              <div><strong>{t('vch.date')}: </strong>{fmtDate(voucher.date)}</div>
              <div><strong>{t('vch.paymentMode')}: </strong>{t(MODE_KEYS[mode] || 'vch.cash')}</div>
            </div>

            {/* ===== Body ===== */}
            <div style={{ border: '2px solid #0f172a', borderRadius: 8, padding: 16, marginBottom: 16 }}>
              <div style={{ marginBottom: 12, fontSize: 12 }}>
                <strong>{t('vch.paidTo')}: </strong>
                <span style={{ fontSize: 14, fontWeight: 700, borderBottom: '1px dotted #111', padding: '0 12px' }}>{voucher.paid_to}</span>
              </div>
              <div style={{ marginBottom: 12, fontSize: 12 }}>
                <strong>{t('vch.amount')}: </strong>
                <span style={{ fontSize: 20, fontWeight: 800, fontFamily: 'monospace', border: '2px solid #0f172a', borderRadius: 6, padding: '2px 14px' }}>{fmtRs(voucher.amount)}</span>
              </div>
              <div style={{ marginBottom: 12, fontSize: 11.5 }}>
                <strong>{t('vch.inWords')}: </strong>
                <em>{amountToWords(voucher.amount)}</em>
              </div>
              <div style={{ fontSize: 11.5 }}>
                <strong>{t('vch.narration')}: </strong>
                <span style={{ borderBottom: '1px dotted #111', padding: '0 12px' }}>{voucher.narration || '—'}</span>
              </div>
            </div>

            <div style={{ fontSize: 10.5, color: '#4b5563', marginBottom: 24 }}>
              {t(voucher.type === 'expense' ? 'vch.expense' : 'vch.supplierPayment')}
              {voucher.prepared_by ? ` · ${t('vch.preparedBy')}: ${voucher.prepared_by}` : ''}
            </div>

            {/* ===== Signatures ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 64, fontSize: 11 }}>
              {[
                t('vch.preparedBy'),
                t('vch.approvedBy'),
                t('vch.receivedBy'),
              ].map((label) => (
                <div key={label} style={{ textAlign: 'center', width: 170 }}>
                  <div style={{ borderTop: '1px solid #111', paddingTop: 4, fontWeight: 700 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
