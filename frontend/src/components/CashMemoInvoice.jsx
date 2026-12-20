import { fmtRs, getCurrencySymbol, assetUrl } from '../api';
import { scaledLogoDims } from '../utils/logo.js';
import { resolveSlipHeader, brandNameFontPx, headerAlignClasses } from '../utils/slipHeader.js';

/**
 * DEFAULT CONFIGURATION PRESETS FOR DIFFERENT BUSINESS TYPES
 */
export const CASHMEMO_PRESETS = {
  wholesale: {
    id: 'wholesale',
    nameEn: 'Wholesale & Distribution',
    nameUr: 'ہول سیل و ڈسٹری بیوشن',
    icon: '📦',
    title: 'Cash Memo/Invoice',
    columns: {
      sku: true,
      ctn: true,
      box_qty: true,
      free_units: true,
      trade_price: true,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: true,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: true,
      delivery_date: true,
      channel: true,
      promotions_box: true,
      signatures: true,
    },
  },
  hardware: {
    id: 'hardware',
    nameEn: 'Hardware & Sanitary Store',
    nameUr: 'ہارڈویئر و سینیٹری بلنگ',
    icon: '🔧',
    title: 'Commercial Cash Memo',
    columns: {
      sku: true,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: true,
      channel: true,
      promotions_box: false,
      signatures: true,
    },
  },
  grocery: {
    id: 'grocery',
    nameEn: 'Supermarket & Grocery',
    nameUr: 'سپر مارکیٹ و گروسری',
    icon: '🛒',
    title: 'Cash Memo/Invoice',
    columns: {
      sku: true,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: false,
      channel: true,
      promotions_box: true,
      signatures: false,
    },
  },
  garments: {
    id: 'garments',
    nameEn: 'Garments & Apparel Boutique',
    nameUr: 'گارمنٹس و فیشن کاؤنٹر',
    icon: '👗',
    title: 'Sales Cash Memo',
    columns: {
      sku: true,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: false,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: false,
      channel: false,
      promotions_box: false,
      signatures: true,
    },
  },
  chakki: {
    id: 'chakki',
    nameEn: 'Atta Chakki & Grain Traders',
    nameUr: 'آٹا چکی و غلہ منڈی انوائس',
    icon: '🌾',
    title: 'Milling & Grain Cash Memo',
    columns: {
      sku: false,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: true,
      total_discount: false,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: true,
      channel: false,
      promotions_box: false,
      signatures: true,
    },
  },
  electronics: {
    id: 'electronics',
    nameEn: 'Electronics & Mobiles',
    nameUr: 'الیکٹرانکس و موبائل کیش میمو',
    icon: '📱',
    title: 'Electronics Sales Invoice',
    columns: {
      sku: true,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: true,
      channel: true,
      promotions_box: false,
      signatures: true,
    },
  },
  services: {
    id: 'services',
    nameEn: 'Services & Salon',
    nameUr: 'سروسز و سیلون کیش میمو',
    icon: '💇',
    title: 'Service Cash Memo',
    columns: {
      sku: false,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: false,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: false,
      channel: false,
      promotions_box: true,
      signatures: false,
    },
  },
  cosmetics: {
    id: 'cosmetics',
    nameEn: 'Cosmetics & Beauty Store',
    nameUr: 'کاسمیٹکس، میک اپ و بیوٹی کیش میمو',
    icon: '💄',
    title: 'Cosmetics Cash Memo/Invoice',
    columns: {
      sku: true,
      ctn: false,
      box_qty: true,
      free_units: false,
      trade_price: true,
      gross_amount: true,
      total_discount: true,
      net_amount: true,
      net_unit_price: false,
    },
    sections: {
      distributor_header: true,
      customer_details: true,
      route_pjp: false,
      delivery_date: false,
      channel: true,
      promotions_box: true,
      signatures: false,
    },
  },
};

/**
 * Load Cash Memo Configuration from LocalStorage / Store Settings
 */
export function getCashMemoConfig(store) {
  const savedCols = typeof window !== 'undefined' ? localStorage.getItem('shopigo_cashmemo_columns') : null;
  const savedSections = typeof window !== 'undefined' ? localStorage.getItem('shopigo_cashmemo_sections') : null;
  const savedTitle = typeof window !== 'undefined' ? localStorage.getItem('shopigo_cashmemo_title') : null;

  const defaultCols = CASHMEMO_PRESETS.wholesale.columns;
  const defaultSections = CASHMEMO_PRESETS.wholesale.sections;

  let columns = defaultCols;
  let sections = defaultSections;

  try {
    if (savedCols) columns = { ...defaultCols, ...JSON.parse(savedCols) };
    else if (store?.cashmemo_columns) columns = { ...defaultCols, ...store.cashmemo_columns };
  } catch {}

  try {
    if (savedSections) sections = { ...defaultSections, ...JSON.parse(savedSections) };
    else if (store?.cashmemo_sections) sections = { ...defaultSections, ...store.cashmemo_sections };
  } catch {}

  const title = savedTitle || store?.cashmemo_title || 'Cash Memo/Invoice';
  const orderBookerDefault = (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_order_booker')) || store?.cashmemo_order_booker || '';
  const deliveryStaffDefault = (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_delivered_by')) || store?.cashmemo_delivered_by || '';
  const channelDefault = (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_channel')) || store?.cashmemo_channel || 'Retail';

  return { columns, sections, title, orderBookerDefault, deliveryStaffDefault, channelDefault };
}

/**
 * CashMemoInvoice Component
 * Renders an exact commercial A4/A5 Cash Memo matching the real-world wholesale & distribution invoice.
 */
export default function CashMemoInvoice({ sale, store, configOverride, isPreview = false }) {
  if (!sale) return null;

  const cfg = configOverride || getCashMemoConfig(store);
  const cols = cfg.columns || CASHMEMO_PRESETS.wholesale.columns;
  const sects = cfg.sections || CASHMEMO_PRESETS.wholesale.sections;

  const s = sale;
  const slipHeader = resolveSlipHeader(store);
  const logoPath = slipHeader.logoPath;
  const showLogo = slipHeader.showLogo;
  const logoDims = scaledLogoDims(120, 48, slipHeader.logoScale);
  const alignCls = headerAlignClasses(slipHeader.align);

  const distributorName = store?.store_name || store?.distributor_name || (typeof window !== 'undefined' && localStorage.getItem('shopigo_store_name')) || 'Shopigo Store';
  const distributorAddress = store?.store_address || store?.distributor_address || (typeof window !== 'undefined' && localStorage.getItem('shopigo_store_address')) || '';
  const distributorContact = store?.store_phone || store?.distributor_phone || (typeof window !== 'undefined' && localStorage.getItem('shopigo_store_phone')) || '';

  const customerName = s.customer_name || s.customer || 'Walk-in Customer';
  const customerCode = s.customer_code || s.store_code || (s.customer_id ? String(s.customer_id).toUpperCase() : 'WALK-IN');
  const customerAddress = s.customer_address || s.address || '';
  const customerPhone = s.customer_phone || s.phone || '';

  const invoiceNo = s.invoice_no || 'INV-DRAFT';
  const invoiceDate = s.date ? String(s.date).split(' ')[0] : new Date().toLocaleDateString('en-PK');
  const deliveryDate = s.delivery_date || s.deliveryDate || '';
  const pjpName = s.pjp_name || s.pjpName || s.order_booker || cfg.orderBookerDefault || '—';
  const channel = s.channel || cfg.channelDefault;
  const orderBookerName = s.order_booker || pjpName || cfg.orderBookerDefault || '—';
  const deliveredByName = s.delivered_by || s.delivery_staff || cfg.deliveryStaffDefault || '—';

  // Process item lines
  const rawItems = s.items || [];
  const items = rawItems.map((it, idx) => {
    const qty = Number(it.qty) || 1;
    const rate = Number(it.rate || it.price) || 0;
    const lineDisc = Number(it.line_discount || it.discount) || 0;
    const gross = Number(it.amount || it.gross || qty * rate);
    const net = Number(it.net || (gross - lineDisc));
    const netUnit = qty > 0 ? (net / qty) : rate;
    const ctn = it.ctn ?? (it.pack_size ? Math.floor(qty / it.pack_size) : '-');
    const freeUnits = it.free_units ?? it.freeUnits ?? '-';
    const sku = it.sku || it.sku_code || it.code || `SKU${String(idx + 1).padStart(5, '0')}`;

    return {
      name: it.name || it.product_name || 'Item',
      variant_name: it.variant_name || '',
      sku,
      ctn,
      box_qty: qty,
      free_units: freeUnits,
      trade_price: rate,
      gross_amount: gross,
      total_discount: lineDisc,
      net_amount: net,
      net_unit_price: netUnit,
      promo_note: it.promo_note || '',
    };
  });

  // Calculate totals for table summary row
  const totalCtn = items.reduce((sum, it) => sum + (typeof it.ctn === 'number' ? it.ctn : 0), 0);
  const totalBox = items.reduce((sum, it) => sum + it.box_qty, 0);
  const totalFree = items.reduce((sum, it) => sum + (typeof it.free_units === 'number' ? it.free_units : 0), 0);
  const totalGross = items.reduce((sum, it) => sum + it.gross_amount, 0);
  const totalLineDisc = items.reduce((sum, it) => sum + it.total_discount, 0);
  const totalNet = items.reduce((sum, it) => sum + it.net_amount, 0);

  // Overall Financials
  const billDiscount = Number(s.discount) || 0;
  const promoDiscount = Number(s.promo_discount) || 0;
  const overallDiscount = totalLineDisc + billDiscount + promoDiscount;
  const grossFinal = totalGross > 0 ? totalGross : (Number(s.subtotal) || 0);
  const netInvoiceAmount = s.total !== undefined ? Number(s.total) : (grossFinal - overallDiscount);
  const specialTo = Number(s.tax || s.special_to || 0);

  // Build promotions breakdown list
  const promotionsList = [];
  items.forEach((it, idx) => {
    if (it.total_discount > 0) {
      promotionsList.push({
        label: `(${String.fromCharCode(97 + idx)}) ${it.name} (${fmtRs(it.total_discount)} Discount)`,
        amount: it.total_discount,
      });
    }
  });
  if (billDiscount > 0) {
    promotionsList.push({
      label: `(d) Bill Level Discount`,
      amount: billDiscount,
    });
  }
  if (promoDiscount > 0) {
    promotionsList.push({
      label: `(e) Promo Code (${s.promo_code || 'Special Offer'})`,
      amount: promoDiscount,
    });
  }

  return (
    <div
      id="cashmemo-print-area"
      className="bg-white text-black font-sans leading-tight print:p-0 print:m-0 w-full max-w-[850px] mx-auto text-[11px] select-text shadow-sm print:shadow-none"
      style={{ boxSizing: 'border-box' }}
    >
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #cashmemo-print-area, #cashmemo-print-area * {
            visibility: visible !important;
          }
          #cashmemo-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 8mm !important;
            background: #fff !important;
            color: #000 !important;
            font-size: 10.5px !important;
          }
          @page {
            size: A4 portrait;
            margin: 6mm 8mm;
          }
        }
      `}</style>

      {/* SLIP HEADER: custom image banner (mode: custom_image) */}
      {slipHeader.showCustomImage && (
        <div className={`flex ${alignCls.row} pb-2`}>
          <img
            src={assetUrl(slipHeader.customImage)}
            alt="Header"
            className="object-contain"
            style={{
              height: Math.round(64 * (slipHeader.customImageScale / 100)),
              maxWidth: Math.min(720, Math.round(480 * (slipHeader.customImageScale / 100))),
            }}
          />
        </div>
      )}

      {/* DOCUMENT TITLE */}
      <div className="text-center py-2 relative">
        <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-black">
          {(s.payment_method === 'credit' || Number(s.due_amount) > 0)
            ? 'KHATA / UDHAR INVOICE'
            : (cfg.title || 'Cash Memo/Invoice')}
        </h1>
        {showLogo && (
          <div className="absolute right-0 top-1 hidden sm:block">
            <img src={assetUrl(logoPath)} alt="Logo" className="object-contain" style={{ height: logoDims.height, maxWidth: logoDims.width }} />
          </div>
        )}
      </div>

      {/* HEADER DETAILS: 2-COLUMN COMMERCIAL BOX */}
      <div className="border border-black grid grid-cols-1 sm:grid-cols-2 text-[10.5px] leading-snug">
        {/* LEFT COLUMN: Distributor & Customer / Store details */}
        <div className="p-2 border-b sm:border-b-0 sm:border-r border-black space-y-1">
          {sects.distributor_header && (
            <>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Distributor Name:</span>
                <span
                  className="uppercase text-black"
                  style={{
                    fontSize: brandNameFontPx(11, slipHeader.brandNameScale),
                    fontWeight: slipHeader.brandBold ? 800 : 600,
                  }}
                >
                  {distributorName}
                </span>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Distributor Address:</span>
                <span>{distributorAddress}</span>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Distributor Contact:</span>
                <span className="font-mono">{distributorContact}</span>
              </div>
              <div className="border-t border-dashed border-gray-400 my-1 pt-0.5" />
            </>
          )}

          {sects.customer_details && (
            <>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Store Code:</span>
                <span className="font-mono font-bold">{customerCode}</span>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Store Name:</span>
                <span className="font-extrabold uppercase text-black">{customerName}</span>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Store Address:</span>
                <span>{customerAddress}</span>
              </div>
              <div className="grid grid-cols-[130px_1fr] gap-1">
                <span className="font-bold text-gray-800">Store Contact:</span>
                <span className="font-mono">{customerPhone}</span>
              </div>
            </>
          )}
        </div>

        {/* RIGHT COLUMN: Invoice Metadata */}
        <div className="p-2 flex flex-col justify-between space-y-1">
          <div className="space-y-1">
            <div className="grid grid-cols-[110px_1fr] gap-1">
              <span className="font-bold text-gray-800">Invoice No:</span>
              <span className="font-mono font-extrabold text-black">{invoiceNo}</span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-1">
              <span className="font-bold text-gray-800">Invoice Date:</span>
              <span className="font-mono">{invoiceDate}</span>
            </div>
            {sects.delivery_date && (
              <div className="grid grid-cols-[110px_1fr] gap-1">
                <span className="font-bold text-gray-800">Delivery Date:</span>
                <span className="font-mono">{deliveryDate}</span>
              </div>
            )}
            {sects.route_pjp && (
              <div className="grid grid-cols-[110px_1fr] gap-1">
                <span className="font-bold text-gray-800">PJP Name:</span>
                <span className="font-bold">{pjpName}</span>
              </div>
            )}
            {sects.channel && (
              <div className="grid grid-cols-[110px_1fr] gap-1">
                <span className="font-bold text-gray-800">Channel:</span>
                <span className="capitalize">{channel}</span>
              </div>
            )}
          </div>

          {/* Customer verification tag */}
          <div className="text-end pt-2 pe-3">
            <span className="font-urdu text-sm opacity-80">{customerName}</span>
          </div>
        </div>
      </div>

      {/* ITEMS TABLE WITH CONFIGURABLE COLUMNS */}
      <div className="mt-2 overflow-x-auto border-t border-b border-l border-r border-black">
        <table className="w-full border-collapse text-[10px] sm:text-[10.5px]">
          <thead>
            <tr className="bg-gray-100/90 text-black border-b border-black font-bold">
              <th className="p-1.5 border-r border-black text-start">Item / Product Name</th>
              {cols.sku && <th className="p-1.5 border-r border-black text-center w-20">SKU Code</th>}
              {cols.ctn && <th className="p-1.5 border-r border-black text-center w-12">CTN</th>}
              {cols.box_qty && <th className="p-1.5 border-r border-black text-center w-12">Box</th>}
              {cols.free_units && <th className="p-1.5 border-r border-black text-center w-14">Free Units</th>}
              {cols.trade_price && <th className="p-1.5 border-r border-black text-end w-20">T.P. Per Box</th>}
              {cols.gross_amount && <th className="p-1.5 border-r border-black text-end w-20">Gross Amount</th>}
              {cols.total_discount && <th className="p-1.5 border-r border-black text-end w-18">Total Discount</th>}
              {cols.net_amount && <th className="p-1.5 border-r border-black text-end w-20">Net Amount</th>}
              {cols.net_unit_price && <th className="p-1.5 text-end w-20">N.P Per Box</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={idx} className="border-b border-black/80 hover:bg-gray-50/50">
                <td className="p-1.5 border-r border-black font-semibold uppercase">
                  <div>{it.name}</div>
                  {it.variant_name && <div className="text-[9px] text-gray-600 font-normal">{it.variant_name}</div>}
                </td>
                {cols.sku && <td className="p-1.5 border-r border-black text-center font-mono">{it.sku}</td>}
                {cols.ctn && <td className="p-1.5 border-r border-black text-center font-mono">{it.ctn}</td>}
                {cols.box_qty && <td className="p-1.5 border-r border-black text-center font-mono font-bold">{it.box_qty}</td>}
                {cols.free_units && <td className="p-1.5 border-r border-black text-center font-mono">{it.free_units}</td>}
                {cols.trade_price && <td className="p-1.5 border-r border-black text-end font-mono">{it.trade_price.toFixed(2)}</td>}
                {cols.gross_amount && <td className="p-1.5 border-r border-black text-end font-mono">{it.gross_amount.toFixed(2)}</td>}
                {cols.total_discount && (
                  <td className="p-1.5 border-r border-black text-end font-mono">
                    {it.total_discount > 0 ? it.total_discount.toFixed(2) : '-'}
                  </td>
                )}
                {cols.net_amount && <td className="p-1.5 border-r border-black text-end font-mono font-bold">{it.net_amount.toFixed(2)}</td>}
                {cols.net_unit_price && <td className="p-1.5 text-end font-mono">{it.net_unit_price.toFixed(2)}</td>}
              </tr>
            ))}

            {/* TABLE TOTAL ROW */}
            <tr className="bg-gray-100 font-black border-t-2 border-black">
              <td className="p-1.5 border-r border-black text-center uppercase">Total</td>
              {cols.sku && <td className="p-1.5 border-r border-black text-center font-mono">-</td>}
              {cols.ctn && <td className="p-1.5 border-r border-black text-center font-mono">{totalCtn > 0 ? totalCtn : '-'}</td>}
              {cols.box_qty && <td className="p-1.5 border-r border-black text-center font-mono">{totalBox}</td>}
              {cols.free_units && <td className="p-1.5 border-r border-black text-center font-mono">{totalFree > 0 ? totalFree : '-'}</td>}
              {cols.trade_price && <td className="p-1.5 border-r border-black text-end font-mono">-</td>}
              {cols.gross_amount && <td className="p-1.5 border-r border-black text-end font-mono">{totalGross.toLocaleString('en-PK', { minimumFractionDigits: 2 })}</td>}
              {cols.total_discount && (
                <td className="p-1.5 border-r border-black text-end font-mono">
                  {totalLineDisc > 0 ? totalLineDisc.toFixed(2) : '-'}
                </td>
              )}
              {cols.net_amount && <td className="p-1.5 border-r border-black text-end font-mono">{totalNet.toLocaleString('en-PK', { minimumFractionDigits: 2 })}</td>}
              {cols.net_unit_price && <td className="p-1.5 text-end font-mono">-</td>}
            </tr>
          </tbody>
        </table>
      </div>

      {/* LOWER SECTION: PROMOTIONS SUMMARY (LEFT) & FINANCIALS SUMMARY (RIGHT) */}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
        {/* LEFT: Promotions Applied Box */}
        {sects.promotions_box ? (
          <div className="border border-black">
            <div className="bg-gray-100 p-1 border-b border-black font-bold text-center text-[10px] uppercase">
              Promotions Applied
            </div>
            <div className="grid grid-cols-[1fr_80px] p-1 border-b border-black font-bold text-[9.5px]">
              <span>Discount Summary</span>
              <span className="text-end">Amount</span>
            </div>
            <div className="p-1 space-y-1 text-[9.5px] min-h-[48px]">
              {promotionsList.length > 0 ? (
                promotionsList.map((p, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="truncate pe-2">{p.label}</span>
                    <span className="font-mono font-bold">{p.amount.toFixed(2)}</span>
                  </div>
                ))
              ) : (
                <div className="text-gray-500 italic">No promotional slabs applied</div>
              )}
            </div>
            <div className="border-t border-black bg-gray-50 p-1 flex justify-between font-extrabold text-[10px]">
              <span>Total Discount</span>
              <span className="font-mono">{overallDiscount.toFixed(2)}</span>
            </div>
          </div>
        ) : <div />}

        {/* RIGHT: Financial Summary Box */}
        <div className="border border-black font-mono text-[10.5px]">
          <div className="grid grid-cols-[140px_1fr] border-b border-black p-1">
            <span className="font-sans font-bold">Gross Amount:</span>
            <span className="text-end font-extrabold">{grossFinal.toLocaleString('en-PK', { minimumFractionDigits: 2 })}</span>
          </div>
          <div className="grid grid-cols-[140px_1fr] border-b border-black p-1">
            <span className="font-sans font-bold">Total Discount:</span>
            <span className="text-end font-extrabold">{overallDiscount.toFixed(2)}</span>
          </div>
          <div className="grid grid-cols-[140px_1fr] border-b border-black p-1 bg-gray-50">
            <span className="font-sans font-bold">Subtotal After Discount:</span>
            <span className="text-end font-extrabold">{(grossFinal - overallDiscount).toLocaleString('en-PK', { maximumFractionDigits: 2 })}</span>
          </div>
          {specialTo > 0 && (
            <div className="grid grid-cols-[140px_1fr] border-b border-black p-1">
              <span className="font-sans font-bold">Special TO:</span>
              <span className="text-end font-bold">{specialTo.toFixed(2)}</span>
            </div>
          )}
          <div className="grid grid-cols-[140px_1fr] p-1 bg-gray-100 font-extrabold text-[11.5px]">
            <span className="font-sans font-black">Net Invoice Amount:</span>
            <span className="text-end font-black">{netInvoiceAmount.toLocaleString('en-PK', { maximumFractionDigits: 2 })}</span>
          </div>
          {s.paid_amount !== undefined && (
            <div className="grid grid-cols-[140px_1fr] border-t border-black p-1">
              <span className="font-sans font-bold">Paid Amount:</span>
              <span className="text-end font-bold">{Number(s.paid_amount).toLocaleString('en-PK', { minimumFractionDigits: 2 })}</span>
            </div>
          )}
          {Number(s.due_amount) > 0 && (
            <div className="grid grid-cols-[140px_1fr] border-t border-black p-1 text-rose-700 bg-rose-50">
              <span className="font-sans font-black">This Bill Due:</span>
              <span className="text-end font-black">{Number(s.due_amount).toLocaleString('en-PK', { minimumFractionDigits: 2 })}</span>
            </div>
          )}
          {s.customer_balance !== undefined && Number(s.customer_balance) > 0 && (
            <div className="grid grid-cols-[140px_1fr] border-t border-black p-1 text-rose-900 bg-rose-100">
              <span className="font-sans font-black">Total Khata Balance:</span>
              <span className="text-end font-black">{Number(s.customer_balance).toLocaleString('en-PK', { minimumFractionDigits: 2 })}</span>
            </div>
          )}
        </div>
      </div>

      {/* SIGNATURES FOOTER (TRIPLE BOX) */}
      {sects.signatures && (
        <div className="mt-8 pt-2 grid grid-cols-3 gap-4 text-center text-[10px]">
          <div className="space-y-6">
            <div className="text-xs font-bold font-mono">{orderBookerName}</div>
            <div className="border-t border-black pt-1 font-extrabold uppercase">
              Checked By Order Booker
            </div>
          </div>

          <div className="space-y-6">
            <div className="text-xs font-bold font-mono">{deliveredByName}</div>
            <div className="border-t border-black pt-1 font-extrabold uppercase">
              Delivered By
            </div>
          </div>

          <div className="space-y-6">
            <div className="text-xs font-bold opacity-0">Stamp</div>
            <div className="border-t border-black pt-1 font-extrabold uppercase">
              Shop Keeper
            </div>
          </div>
        </div>
      )}

      {/* FOOTER NOTE / AUDIT URL */}
      <div className="mt-6 text-center text-[9px] text-gray-500 font-mono border-t border-gray-300 pt-2">
        <span>Shopigo ERP · Intelligent Multi-Trade Invoice System · Authorized Copy</span>
      </div>
    </div>
  );
}
