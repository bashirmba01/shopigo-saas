import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api, API_BASE } from '../../api';
import { useLang } from '../../lang';
import { useToast } from '../../toast';
import { IconPrint, IconX } from '../../components/icons';
import './print.css';

export default function DeliveryChallanPrint() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useLang();
  const toast = useToast();

  const [order, setOrder] = useState(null);
  const [store, setStore] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [ord, cfg] = await Promise.all([
          api(`/api/distribution/orders/${id}`),
          api('/api/settings').catch(() => ({})),
        ]);
        if (!alive) return;
        setOrder(ord);
        setStore(cfg || {});
      } catch (err) {
        if (!alive) return;
        toast.error(err?.message || 'Failed to load delivery challan');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center text-sm font-bold">
        Loading Delivery Challan...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4 space-y-3">
        <p className="text-rose-400 font-bold">Delivery Challan not found</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-xl bg-slate-800 text-xs">
          Go Back
        </button>
      </div>
    );
  }

  const items = order.items || [];
  const totalCartons = items.reduce((s, it) => s + Number(it.qty_cartons || 0), 0);
  const totalPieces = items.reduce((s, it) => s + Number(it.qty_pieces || 0), 0);

  return (
    <div className="min-h-screen bg-slate-950 p-2 sm:p-6 text-slate-900 font-sans print:p-0 print:bg-white">
      {/* Screen Control Toolbar (hidden during print) */}
      <div className="max-w-4xl mx-auto mb-4 bg-slate-900 border border-slate-800 rounded-2xl p-3 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-bold text-amber-400">
            Challan #{order.challan_no || order.order_no}
          </span>
          <span className="text-xs text-slate-400">
            • {order.shop_name}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/25 cursor-pointer"
          >
            <IconPrint className="h-4 w-4" />
            <span>Print Challan / Gate Pass</span>
          </button>
          <button
            type="button"
            onClick={() => window.close()}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Official A4/A5 Printable Sheet */}
      <div className="max-w-4xl mx-auto bg-white p-6 sm:p-8 rounded-2xl shadow-2xl border border-slate-300 text-black space-y-4 print:shadow-none print:border-none print:p-0 print:max-w-full">
        {/* Header */}
        <div className="border-b-2 border-black pb-3 text-center space-y-1">
          <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider">
            {store.business_name || 'FMCG DISTRIBUTION & WHOLESALE AGENCY'}
          </h1>
          <p className="text-xs text-gray-700 font-medium">
            {store.address || 'Central Distribution Warehouse, Wholesale Market'} {store.phone ? `• Tel: ${store.phone}` : ''}
          </p>
          <div className="inline-block px-4 py-1 bg-black text-white font-mono font-black text-xs uppercase tracking-widest rounded mt-1">
            DELIVERY CHALLAN &amp; GATE PASS (ڈیلیوری چالان و گیٹ پاس)
          </div>
        </div>

        {/* Challan & Route Metadata */}
        <div className="grid grid-cols-2 gap-3 text-xs border-b border-gray-400 pb-3">
          <div className="space-y-1.5">
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Challan No (چالان نمبر):</span>
              <span className="font-mono font-black text-sm bg-black text-white px-1.5 rounded">{order.challan_no || order.order_no}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Order No (آرڈر نمبر):</span>
              <span className="font-mono font-bold">{order.order_no}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Order Booker (آرڈر برکر):</span>
              <strong>{order.booker_name}</strong> {order.booker_phone ? `(${order.booker_phone})` : ''}
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Route / Area (روٹ و علاقہ):</span>
              <span className="font-bold underline">{order.route_area || 'Market Route'}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Distributor / Driver:</span>
              <strong className="text-gray-900">{order.driver_name || 'Assigned Distributor'}</strong> {order.driver_phone ? `(${order.driver_phone})` : ''}
            </div>
            <div className="flex items-center">
              <span className="w-32 text-gray-600 font-bold">Vehicle / سوزوکی نمبر:</span>
              <span className="font-mono font-black bg-gray-200 text-black px-2 py-0.5 rounded border border-gray-400 text-xs">
                🚗 {order.vehicle_no ? `${order.vehicle_type || 'Vehicle'} - ${order.vehicle_no}` : (order.delivery_van || 'Assigned Delivery Vehicle')}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 border-s border-gray-300 ps-3">
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Retail Shop (دکان کا نام):</span>
              <strong className="text-sm uppercase font-black">{order.shop_name}</strong>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Shopkeeper (دکاندار):</span>
              <span>{order.shopkeeper_name || 'Owner'}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Phone (رابطہ نمبر):</span>
              <span className="font-mono font-bold">{order.phone || '—'}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Address (دکان کا پتہ):</span>
              <span className="leading-tight">{order.address}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Delivery Date (تاریخ):</span>
              <span className="font-mono">{order.delivery_date || new Date(order.created_at).toISOString().slice(0, 10)}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-gray-600 font-bold">Status (حیثیت):</span>
              <span className="font-mono font-bold uppercase text-[11px] px-2 py-0.5 rounded bg-gray-100 border border-gray-300">
                {order.status}
              </span>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse border border-black">
            <thead>
              <tr className="bg-gray-100 text-black border-b border-black font-black uppercase">
                <th className="p-1.5 border border-black text-center w-8">#</th>
                <th className="p-1.5 border border-black text-start">Company / Brand</th>
                <th className="p-1.5 border border-black text-start">Item Description &amp; Packing</th>
                <th className="p-1.5 border border-black text-center">Cartons</th>
                <th className="p-1.5 border border-black text-center">Pieces</th>
                <th className="p-1.5 border border-black text-end">Rate (TP)</th>
                <th className="p-1.5 border border-black text-center">Scheme</th>
                <th className="p-1.5 border border-black text-end">Total (Rs.)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => (
                <tr key={idx} className="border-b border-gray-400">
                  <td className="p-1.5 border border-black text-center font-mono">{idx + 1}</td>
                  <td className="p-1.5 border border-black font-bold uppercase">{it.company_brand}</td>
                  <td className="p-1.5 border border-black">
                    <strong className="block">{it.product_name}</strong>
                    {it.product_name_ur && <span className="text-[10px] text-gray-600 font-serif block">{it.product_name_ur}</span>}
                    <span className="text-[10px] text-gray-500">Packing: {it.pack_size} pcs/carton</span>
                  </td>
                  <td className="p-1.5 border border-black text-center font-mono font-bold text-sm">
                    {it.qty_cartons > 0 ? it.qty_cartons : '—'}
                  </td>
                  <td className="p-1.5 border border-black text-center font-mono">
                    {it.qty_pieces > 0 ? it.qty_pieces : '—'}
                  </td>
                  <td className="p-1.5 border border-black text-end font-mono">
                    {Number(it.unit_tp).toLocaleString()}
                  </td>
                  <td className="p-1.5 border border-black text-center text-[10px]">
                    {it.scheme_free_units > 0 ? `+${it.scheme_free_units} Free` : '—'}
                  </td>
                  <td className="p-1.5 border border-black text-end font-mono font-bold">
                    {Number(it.line_total).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-100 font-black border-t-2 border-black">
                <td colSpan={3} className="p-1.5 border border-black text-end uppercase">
                  Total Quantities:
                </td>
                <td className="p-1.5 border border-black text-center font-mono text-sm font-black">
                  {totalCartons} Ctn
                </td>
                <td className="p-1.5 border border-black text-center font-mono">
                  {totalPieces} Pcs
                </td>
                <td colSpan={2} className="p-1.5 border border-black text-end uppercase font-bold">
                  Net Payable:
                </td>
                <td className="p-1.5 border border-black text-end font-mono text-base font-black">
                  Rs. {Number((Array.isArray(order.items) && order.items.length > 0)
                    ? order.items.reduce((sum, it) => sum + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
                    : (order.total || 0)).toLocaleString()}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Terms & Khata Status */}
        <div className="flex justify-between items-start text-xs border border-gray-400 p-2.5 rounded bg-gray-50">
          <div>
            <span className="font-bold">Payment Terms: </span>
            <span className="uppercase font-mono font-bold">{order.payment_type?.replace('_', ' ')}</span>
            {order.payment_type === 'credit_khata' && (
              <span className="text-gray-700"> ({order.credit_days || 7} Days Credit Limit)</span>
            )}
            {order.booking_notes && (
              <p className="text-[11px] text-gray-700 mt-0.5">
                <strong>Instructions:</strong> {order.booking_notes}
              </p>
            )}
          </div>
          <div className="text-end font-mono text-xs">
            <span>Date &amp; Time: {new Date(order.created_at).toLocaleString()}</span>
          </div>
        </div>

        {/* 4 Official Signatures Box */}
        <div className="pt-8 grid grid-cols-4 gap-4 text-center text-xs">
          <div className="border-t border-black pt-1">
            <span className="font-bold block">Order Booker (آرڈر برکر)</span>
            <span className="text-[10px] text-gray-600">({order.booker_name || 'Booker'})</span>
          </div>
          <div className="border-t border-black pt-1">
            <span className="font-bold block">Warehouse Incharge (ویئر ہاؤس)</span>
            <span className="text-[10px] text-gray-600">(Packed &amp; Verified)</span>
          </div>
          <div className="border-t border-black pt-1">
            <span className="font-bold block">Distributor / Driver (ڈرائیور)</span>
            <span className="text-[10px] text-gray-600">
              {order.driver_name || 'Assigned Driver'}
              {order.vehicle_no ? ` (${order.vehicle_no})` : ''}
            </span>
          </div>
          <div className="border-t border-black pt-1">
            <span className="font-bold block">Shopkeeper Receiving (وصول کنندہ)</span>
            <span className="text-[10px] text-gray-600">(Signature &amp; Stamp / دستخط و مہر)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
