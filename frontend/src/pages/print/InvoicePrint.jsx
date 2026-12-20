// A4 Tax Invoice — standalone print route: /print/invoice/:saleId
// Rendered WITHOUT the app Shell. Screen shows a toolbar + scaled preview;
// print output is a single pure A4 document.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { salesApi, settingsApi, fmtRs, fmtDateTime, API_BASE } from '../../api';
import { useLang } from '../../lang';
import { useToast } from '../../toast';
import { amountToWords } from '../../utils/num2words';
import { logoScaleFromSettings, scaledLogoDims } from '../../utils/logo.js';
import { IconPrint, IconChevronLeft } from '../../components/icons';
import CashMemoInvoice from '../../components/CashMemoInvoice';
import { QRCodeSVG } from 'qrcode.react';
import './print.css';

function methodLabel(m) {
  const x = String(m || '').toLowerCase();
  if (x === 'cash') return 'Cash';
  if (x === 'card') return 'Card';
  if (x === 'bank') return 'Bank';
  if (x === 'transfer') return 'Transfer';
  if (x === 'split') return 'Split';
  if (x === 'khata') return 'Khata';
  return m || '—';
}

export default function InvoicePrint() {
  const { saleId } = useParams();
  const { t, lang } = useLang();
  const toast = useToast();
  const [sale, setSale] = useState(null);
  const [store, setStore] = useState({});
  const [loading, setLoading] = useState(true);
  const [invoiceStyle, setInvoiceStyle] = useState('cashmemo'); // 'cashmemo' | 'standard'
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [s, cfg] = await Promise.all([
          salesApi.get(saleId),
          settingsApi.get().catch(() => ({})),
        ]);
        if (!alive) return;
        setSale(s);
        setStore(cfg || {});
      } catch (err) {
        if (!alive) return;
        if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [saleId]); // eslint-disable-line react-hooks/exhaustive-deps

  const logo = store.logo || store.logo_url || null;
  const logoSrc = logo ? (String(logo).startsWith('http') || String(logo).startsWith('data:') ? logo : `${API_BASE}${logo}`) : null;
  const logoDims = scaledLogoDims(56, 56, logoScaleFromSettings(store));

  const items = (sale?.items || []).map((it) => ({
    name: it.product_name || it.name || '—',
    variant: it.variant_name || '',
    qty: Number(it.qty) || 0,
    rate: Number(it.rate) || 0,
    lineDiscount: Number(it.line_discount) || 0,
    amount: Number(it.total ?? (Number(it.qty) || 0) * (Number(it.rate) || 0)),
  }));
  const lineSaved = items.reduce((s, it) => s + it.lineDiscount, 0);
  const subtotal = Number(sale?.subtotal) || 0;
  const discount = Number(sale?.discount) || 0;
  const promoDiscount = Number(sale?.promo_discount) || 0;
  const promoCode = sale?.promo_code || null;
  const tax = Number(sale?.tax) || 0;
  const grandTotal = Number(sale?.total) || 0;
  const loyaltyDiscount = Number(sale?.loyalty_discount) || 0;
  const saved = lineSaved + discount + promoDiscount + loyaltyDiscount;

  return (
    <div id="print-root">
      <div className="print-toolbar">
        <div className="pt-title">{invoiceStyle === 'cashmemo' ? (store.cashmemo_title || 'Cash Memo/Invoice') : t('inv.taxInvoice')} · {sale?.invoice_no || ''}</div>
        <div className="pt-actions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', background: 'rgba(255,255,255,0.1)', padding: 3, borderRadius: 8, marginRight: 8 }}>
            <button
              type="button"
              style={{
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                background: invoiceStyle === 'cashmemo' ? '#fff' : 'transparent',
                color: invoiceStyle === 'cashmemo' ? '#0f172a' : '#fff',
              }}
              onClick={() => setInvoiceStyle('cashmemo')}
            >
              📄 Cash Memo (Commercial)
            </button>
            <button
              type="button"
              style={{
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                background: invoiceStyle === 'standard' ? '#fff' : 'transparent',
                color: invoiceStyle === 'standard' ? '#0f172a' : '#fff',
              }}
              onClick={() => setInvoiceStyle('standard')}
            >
              📑 Tax Invoice
            </button>
          </div>
          <button className="print-btn" onClick={() => window.history.back()}>
            <IconChevronLeft className="w-4 h-4" /> {t('inv.back')}
          </button>
          <button className="print-btn primary" onClick={() => window.print()}>
            <IconPrint className="w-4 h-4" /> {t('inv.print')}
          </button>
        </div>
      </div>

      <div className="print-preview-wrap">
        {loading ? (
          <div className="a4-sheet"><p>…</p></div>
        ) : !sale ? (
          <div className="a4-sheet"><p>Sale not found.</p></div>
        ) : invoiceStyle === 'cashmemo' ? (
          <div className="a4-sheet" style={{ padding: '8mm', background: '#fff' }}>
            <CashMemoInvoice sale={sale} store={store} />
          </div>
        ) : (
          <div className="a4-sheet" dir={lang === 'ur' ? 'rtl' : 'ltr'}>
            {/* ===== Letterhead ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '3px solid #0ea5e9', paddingBottom: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {logoSrc && (
                  <img src={logoSrc} alt="logo" style={{ width: logoDims.width, height: logoDims.height, objectFit: 'contain' }} />
                )}
                <div>
                  <div style={{ fontSize: 20, fontWeight: 800 }} className={fontCls}>{store.store_name || 'Shopigo'}</div>
                  {store.store_address && <div style={{ fontSize: 10 }}>{store.store_address}</div>}
                  {store.store_phone && <div style={{ fontSize: 10 }}>Tel: {store.store_phone}</div>}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 2, color: '#0ea5e9' }}>{t('inv.taxInvoice')}</div>
                {sale.voided ? <div style={{ color: '#dc2626', fontWeight: 800 }}>{t('inv.voided')}</div> : null}
                <table style={{ fontSize: 10, marginTop: 6, marginLeft: 'auto' }}>
                  <tbody>
                    <tr><td style={{ fontWeight: 700, paddingRight: 8 }}>{t('inv.invoiceNo')}:</td><td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{sale.invoice_no}</td></tr>
                    <tr><td style={{ fontWeight: 700, paddingRight: 8 }}>{t('inv.date')}:</td><td>{fmtDateTime(sale.created_at)}</td></tr>
                    <tr><td style={{ fontWeight: 700, paddingRight: 8 }}>{t('inv.cashier')}:</td><td>{sale.cashier_name || '—'}</td></tr>
                    <tr><td style={{ fontWeight: 700, paddingRight: 8 }}>{t('inv.paymentMethod')}:</td><td>{methodLabel(sale.payment_method)}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* ===== Bill to ===== */}
            <div style={{ border: '1px solid #d1d5db', borderRadius: 6, padding: '8px 12px', marginBottom: 12, fontSize: 10.5 }}>
              <span style={{ fontWeight: 700 }}>{t('inv.billTo')}: </span>
              <span style={{ fontWeight: 700, fontSize: 12 }}>{sale.customer_name || t('inv.walkIn')}</span>
              {sale.customer_phone && (
                <span style={{ color: '#475569', marginInlineStart: 8, fontSize: 11 }}>
                  ({sale.customer_phone})
                </span>
              )}
            </div>

            {/* ===== Items ===== */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, marginBottom: 12 }}>
              <thead>
                <tr style={{ background: '#0f172a', color: '#fff' }}>
                  <th style={{ textAlign: 'left', padding: '7px 8px', width: 36 }}>#</th>
                  <th style={{ textAlign: 'left', padding: '7px 8px' }}>{t('inv.item')}</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', width: 60 }}>{t('inv.qty')}</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', width: 90 }}>{t('inv.rate')}</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', width: 90 }}>{t('inv.disc')}</th>
                  <th style={{ textAlign: 'right', padding: '7px 8px', width: 110 }}>{t('inv.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #e5e7eb' }}>
                    <td style={{ padding: '7px 8px' }}>{i + 1}</td>
                    <td style={{ padding: '7px 8px' }}>
                      <div style={{ fontWeight: 600 }}>{it.name}</div>
                      {it.variant && <div style={{ fontSize: 9, color: '#6b7280' }}>{it.variant}</div>}
                    </td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontFamily: 'monospace' }}>{it.qty}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontFamily: 'monospace' }}>{it.rate.toLocaleString('en-PK')}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontFamily: 'monospace', color: it.lineDiscount > 0 ? '#059669' : '#6b7280' }}>{it.lineDiscount > 0 ? `− ${it.lineDiscount.toLocaleString('en-PK')}` : '—'}</td>
                    <td style={{ padding: '7px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{it.amount.toLocaleString('en-PK')}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* ===== Totals + Dynamic Raast / Digital QR ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ padding: 6, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, display: 'inline-block' }}>
                  <QRCodeSVG
                    value={
                      store.raast_id
                        ? `raast://pay?id=${encodeURIComponent(store.raast_id)}&am=${grandTotal}&ref=${encodeURIComponent(sale?.invoice_no || '')}&name=${encodeURIComponent(store.store_name || 'Shopigo Merchant')}`
                        : `https://shopigo.app/pay/${sale?.id || ''}?amt=${grandTotal}&ref=${encodeURIComponent(sale?.invoice_no || '')}`
                    }
                    size={105}
                    level="M"
                  />
                </div>
                <div style={{ fontSize: 9, fontWeight: 700, color: '#1e293b' }}>
                  {store.raast_id
                    ? '📱 Scan to Pay (Raast / Banking)'
                    : (sale?.fbr_invoice_no ? `✅ FBR POS Verified #${sale.fbr_invoice_no}` : '📱 Digital Invoice Verification QR')}
                </div>
                <div style={{ fontSize: 8, color: '#64748b', fontFamily: 'monospace' }}>
                  {store.raast_id
                    ? `Raast ID: ${store.raast_id}`
                    : (sale?.fbr_pos_id ? `FBR POS ID: ${sale.fbr_pos_id}` : `Ref: ${sale?.invoice_no}`)}
                </div>
              </div>
              <table style={{ fontSize: 11, minWidth: 260 }}>
                <tbody>
                  <tr><td style={{ padding: '4px 12px 4px 0' }}>{t('inv.subtotal')}</td><td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{fmtRs(subtotal)}</td></tr>
                  {discount > 0 && (
                    <tr><td style={{ padding: '4px 12px 4px 0' }}>{t('inv.discount')}</td><td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>− {fmtRs(discount)}</td></tr>
                  )}
                  {promoDiscount > 0 && (
                    <tr><td style={{ padding: '4px 12px 4px 0' }}>{t('inv.promoDiscount')}{promoCode ? ` (${promoCode})` : ''}</td><td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>− {fmtRs(promoDiscount)}</td></tr>
                  )}
                  {loyaltyDiscount > 0 && (
                    <tr><td style={{ padding: '4px 12px 4px 0' }}>Loyalty{sale?.loyalty_points_redeemed ? ` (${sale.loyalty_points_redeemed} pts)` : ''}</td><td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>− {fmtRs(loyaltyDiscount)}</td></tr>
                  )}
                  {tax > 0 && (
                    <tr><td style={{ padding: '4px 12px 4px 0' }}>{t('inv.tax')}</td><td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{fmtRs(tax)}</td></tr>
                  )}
                  <tr style={{ borderTop: '2px solid #0f172a' }}>
                    <td style={{ padding: '8px 12px 4px 0', fontWeight: 800, fontSize: 14 }}>{t('inv.grandTotal')}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: 16 }}>{fmtRs(grandTotal)}</td>
                  </tr>
                  {saved > 0 && (
                    <tr><td colSpan={2} style={{ textAlign: 'right', fontSize: 10, color: '#059669', fontWeight: 700 }}>{t('inv.youSaved')} {fmtRs(saved)} 🎉</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* ===== Amount in words ===== */}
            <div style={{ border: '1px solid #d1d5db', borderRadius: 6, padding: '8px 12px', marginBottom: 12, fontSize: 10.5, background: '#f9fafb' }}>
              <span style={{ fontWeight: 700 }}>{t('inv.amountInWords')}: </span>
              <em>{amountToWords(grandTotal)}</em>
            </div>

            {/* ===== Terms ===== */}
            <div style={{ fontSize: 9.5, marginBottom: 16 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>{t('inv.terms')}</div>
              <ol style={{ margin: 0, paddingLeft: 18, color: '#374151' }}>
                <li>{t('inv.term1')}</li>
                <li>{t('inv.term2')}</li>
                <li>{t('inv.term3')}</li>
                <li>{t('inv.term4')}</li>
              </ol>
            </div>

            {/* ===== Signatures ===== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, marginBottom: 12, fontSize: 10.5 }}>
              <div style={{ textAlign: 'center', width: 180 }}>
                <div style={{ borderTop: '1px solid #111', paddingTop: 4, fontWeight: 700 }}>{t('inv.customer')}</div>
              </div>
              <div style={{ textAlign: 'center', width: 180 }}>
                <div style={{ borderTop: '1px solid #111', paddingTop: 4, fontWeight: 700 }}>{t('inv.cashierSign')}</div>
              </div>
            </div>

            <div style={{ textAlign: 'center', fontSize: 10, color: '#6b7280', borderTop: '1px dashed #d1d5db', paddingTop: 8 }}>
              {t('inv.footer')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
