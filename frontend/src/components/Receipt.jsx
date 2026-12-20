import { fmtRs, assetUrl } from '../api';
import { scaledLogoDims } from '../utils/logo.js';
import { resolveSlipHeader, brandNameFontPx, headerAlignClasses } from '../utils/slipHeader.js';
import CashMemoInvoice from './CashMemoInvoice';
import { QRCodeSVG } from 'qrcode.react';

/**
 * Receipt Component.
 * Supports both 80mm thermal receipt and A4 Commercial Cash Memo/Invoice.
 */
export default function Receipt({ sale, store, format, configOverride }) {
  if (!sale) return null;

  const activeFormat =
    format ||
    sale?.format ||
    store?.paper_size ||
    (typeof window !== 'undefined' && localStorage.getItem('shopigo_paper_size')) ||
    '80mm';

  if (activeFormat === 'A4' || activeFormat === 'cashmemo_a4' || activeFormat === 'cashmemo') {
    return <CashMemoInvoice sale={sale} store={store} configOverride={configOverride} isPreview={!!configOverride} />;
  }

  const s = sale;
  const methodLabel =
    s.payment_method === 'cash'
      ? 'Cash'
      : s.payment_method === 'card'
      ? `Card (${s.card_network || 'POS'})`
      : s.payment_method === 'credit'
      ? 'Customer Khata (Udhar)'
      : 'Split';

  // Total customer savings: line discounts + bill discount + promo discount.
  const lineSaved = (s.items || []).reduce((a, it) => a + (Number(it.line_discount) || 0), 0);
  const saved = lineSaved + (Number(s.discount) || 0) + (Number(s.promo_discount) || 0) + (Number(s.loyalty_discount) || 0);

  const slipHeader = resolveSlipHeader(store);
  const logoDims = scaledLogoDims(150, 48, slipHeader.logoScale);
  const headerImageWidth = Math.min(300, Math.round(260 * (slipHeader.customImageScale / 100)));
  const headerImageHeight = Math.round(84 * (slipHeader.customImageScale / 100));
  const alignCls = headerAlignClasses(slipHeader.align);
  const storeTitle = store?.store_name || store?.school_name || localStorage.getItem('shopigo_store_name') || 'Shopigo';

  return (
    <div id="receipt-print-area" className="receipt-80">
      <div className={alignCls.block}>
        {slipHeader.showCustomImage && (
          <div className={`flex ${alignCls.row} mb-1.5`}>
            <img
              src={assetUrl(slipHeader.customImage)}
              alt="Header"
              className="object-contain"
              style={{ height: headerImageHeight, maxWidth: headerImageWidth }}
            />
          </div>
        )}
        {slipHeader.showLogo && (
          <div className={`flex ${alignCls.row} mb-1.5`}>
            <img
              src={assetUrl(slipHeader.logoPath)}
              alt="Logo"
              className="object-contain"
              style={{ height: logoDims.height, maxWidth: logoDims.width }}
            />
          </div>
        )}
        {slipHeader.showBrandName && (
          <div
            className="leading-tight"
            style={{
              fontSize: brandNameFontPx(18, slipHeader.brandNameScale),
              fontWeight: slipHeader.brandBold ? 800 : 600,
            }}
          >
            {storeTitle}
          </div>
        )}
        {store?.school_name_ur && (
          <div className="text-xs font-urdu opacity-90 leading-tight mt-0.5">{store.school_name_ur}</div>
        )}
        {store?.receipt_header && (
          <div className="text-xs opacity-90 italic mt-0.5 font-medium">{store.receipt_header}</div>
        )}
        {(store?.school_address || store?.store_address || (typeof window !== 'undefined' && localStorage.getItem('shopigo_store_address'))) && (
          <div className="text-[11px] opacity-75 mt-0.5">{store?.school_address || store?.store_address || localStorage.getItem('shopigo_store_address')}</div>
        )}
        {(store?.school_phone || store?.store_phone || (typeof window !== 'undefined' && localStorage.getItem('shopigo_store_phone'))) && (
          <div className="text-[11px] opacity-75 font-mono">{store?.school_phone || store?.store_phone || localStorage.getItem('shopigo_store_phone')}</div>
        )}
        {s.reprint && <div className="font-bold tracking-widest mt-1">*** REPRINT ***</div>}
        {s.pending_sync && (
          <div className="font-bold tracking-widest mt-1 text-amber-700 dark:text-amber-400">
            *** PENDING SYNC ***
          </div>
        )}
        <div className="text-xs mt-1 opacity-80">{s.date || ''}</div>
        <div className="text-xs opacity-80">
          Invoice: <span className="font-bold">{s.invoice_no || '-'}</span>
        </div>
        <div className="text-xs opacity-80">
          Cashier: {s.cashier || '-'} · Customer: {s.customer_name || 'Walk-in'}
        </div>
      </div>

      <div className="receipt-sep" />

      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-xs opacity-70">
            <th className="font-semibold pb-1">Item</th>
            <th className="font-semibold pb-1 text-center">Qty</th>
            <th className="font-semibold pb-1 text-right">Rate</th>
            <th className="font-semibold pb-1 text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          {(s.items || []).map((it, i) => (
            <tr key={i} className="align-top">
              <td className="py-0.5 pe-2">
                <div className="font-medium leading-tight">{it.name}</div>
                {it.variant_name && <div className="text-xs opacity-70">{it.variant_name}</div>}
                {Number(it.line_discount) > 0 && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 font-mono">disc −{Number(it.line_discount).toLocaleString('en-PK')}</div>
                )}
              </td>
              <td className="py-0.5 text-center font-mono">{it.qty}</td>
              <td className="py-0.5 text-right font-mono">{Number(it.rate).toLocaleString('en-PK')}</td>
              <td className="py-0.5 text-right font-mono">{Number(it.amount).toLocaleString('en-PK')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="receipt-sep" />

      <div className="receipt-total text-[13px] space-y-0.5">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="font-mono">{fmtRs(s.subtotal)}</span>
        </div>
        {Number(s.discount) > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span className="font-mono">− {fmtRs(s.discount)}</span>
          </div>
        )}
        {Number(s.promo_discount) > 0 && (
          <div className="flex justify-between">
            <span>Promo{s.promo_code ? ` (${s.promo_code})` : ''}</span>
            <span className="font-mono">− {fmtRs(s.promo_discount)}</span>
          </div>
        )}
        {Number(s.loyalty_discount) > 0 && (
          <div className="flex justify-between">
            <span>Loyalty{s.loyalty_points_redeemed ? ` (${s.loyalty_points_redeemed} pts)` : ''}</span>
            <span className="font-mono">− {fmtRs(s.loyalty_discount)}</span>
          </div>
        )}
        {Number(s.tax) > 0 && (
          <div className="flex justify-between">
            <span>Tax</span>
            <span className="font-mono">+ {fmtRs(s.tax)}</span>
          </div>
        )}
        <div className="flex justify-between font-extrabold text-base pt-1">
          <span>Total</span>
          <span className="font-mono">{fmtRs(s.total)}</span>
        </div>
        <div className="flex justify-between text-xs opacity-80">
          <span>Paid ({methodLabel})</span>
          <span className="font-mono">{fmtRs(s.paid_amount ?? s.tendered)}</span>
        </div>
        {Number(s.due_amount) > 0 && (
          <div className="flex justify-between text-xs font-bold text-rose-600">
            <span>Remaining Due (باقی ادھار)</span>
            <span className="font-mono">{fmtRs(s.due_amount)}</span>
          </div>
        )}
        {Number(s.customer_balance) > 0 && (
          <div className="flex justify-between text-xs font-bold opacity-90">
            <span>Total Khata (کل واجب الادا)</span>
            <span className="font-mono">{fmtRs(s.customer_balance)}</span>
          </div>
        )}
        {s.card_auth_code && (
          <div className="flex justify-between text-[11px] opacity-75 font-mono">
            <span>Auth / Ref #</span>
            <span>{s.card_auth_code}</span>
          </div>
        )}
        {Number(s.change) > 0 && (
          <div className="flex justify-between text-xs opacity-80">
            <span>Change</span>
            <span className="font-mono">{fmtRs(s.change)}</span>
          </div>
        )}
      </div>

      <div className="receipt-sep" />

      {/* Raast / Digital Instant Payment QR Code */}
      <div className="flex flex-col items-center justify-center my-1.5 text-center">
        <div className="p-1 bg-white border border-black/20 rounded inline-block">
          <QRCodeSVG
            value={
              store?.raast_id
                ? `raast://pay?id=${encodeURIComponent(store.raast_id)}&am=${s.total}&ref=${encodeURIComponent(s.invoice_no || '')}&name=${encodeURIComponent(storeTitle)}`
                : `https://shopigo.app/pay/${s.id || ''}?amt=${s.total}&ref=${encodeURIComponent(s.invoice_no || '')}`
            }
            size={88}
            level="M"
          />
        </div>
        <div className="text-[10px] font-bold mt-1 text-black">
          {store?.raast_id ? '📱 Scan to Pay via Raast / Banking' : '📱 Scan for Instant Digital Pay'}
        </div>
        {store?.raast_id && (
          <div className="text-[9px] font-mono opacity-80">Raast ID: {store.raast_id}</div>
        )}
      </div>

      <div className="receipt-sep" />
      {saved > 0 && (
        <div className="receipt-footer text-center font-extrabold text-sm mt-1">
          🎉 You saved {fmtRs(saved)}
        </div>
      )}
      <div className="receipt-footer text-center text-xs opacity-85">
        {store?.receipt_footer ? (
          <div className="whitespace-pre-line font-medium">{store.receipt_footer}</div>
        ) : (
          <div>Thank you for shopping with us!</div>
        )}
        <div className="mt-1 text-[10px] opacity-60">Powered by Shopigo POS & ERP</div>
      </div>
    </div>
  );
}
