import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api, fmtRs } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  IconSearch, IconCheck, IconPhone, IconMapPin, IconClock,
  IconReceipt, IconShare, IconX, IconTruck, IconBox
} from '../components/icons';
import { toWaNumber } from '../utils/waUtils';

export default function LiveOrderTracker() {
  const { token: urlToken } = useParams();
  const navigate = useNavigate();
  const { t } = useLang();
  const toast = useToast();

  const [inputToken, setInputToken] = useState(urlToken || '');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(!!urlToken);
  const [error, setError] = useState('');
  const pollTimerRef = useRef(null);

  const fetchOrder = async (searchKey) => {
    if (!searchKey) return;
    try {
      const data = await api(`/api/public/restaurant/track/${encodeURIComponent(searchKey.trim())}`);
      setOrder(data);
      setError('');
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Order not found. Please check Order Number or Token.');
      setOrder(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (urlToken) {
      setInputToken(urlToken);
      fetchOrder(urlToken);
      // Auto-poll every 4 seconds for live rider movement & status changes
      pollTimerRef.current = setInterval(() => {
        fetchOrder(urlToken);
      }, 4000);
    }
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [urlToken]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!inputToken.trim()) return;
    navigate(`/track/${encodeURIComponent(inputToken.trim())}`);
  };

  // Status mapping to steps 1..4
  const getStepIndex = (status) => {
    switch (status) {
      case 'new': return 1;
      case 'preparing': return 2;
      case 'ready': return 2;
      case 'on_the_way': return 3;
      case 'delivered': return 4;
      default: return 1;
    }
  };

  const stepIdx = order ? getStepIndex(order.status) : 1;

  // Approximate distance calculation between two lat/lng
  const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const R = 6371; // Earth radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return (R * c).toFixed(1);
  };

  const riderDistance = (order?.rider?.lat && order?.delivery_lat)
    ? calculateDistanceKm(order.rider.lat, order.rider.lng, order.delivery_lat, order.delivery_lng)
    : null;

  return (
    <div className="preserve-dark min-h-screen bg-slate-950 text-white font-sans selection:bg-amber-500 selection:text-black pb-24">
      {/* 1. TOP HEADER */}
      <header className="bg-slate-900 border-b border-slate-800 p-4 sticky top-0 z-30 shadow-xl">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => navigate('/food-menu')}>
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black text-xl shadow-lg shadow-amber-500/25">
              🛵
            </div>
            <div>
              <h1 className="text-base font-black text-white leading-tight">
                {order?.store?.name || 'Live Food Tracker'}
              </h1>
              <span className="text-[11px] text-amber-400 font-mono font-bold">
                Foodpanda Style Live Tracking
              </span>
            </div>
          </div>

          <button
            onClick={() => navigate('/food-menu')}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
          >
            ← {t('Order Food', 'نیا آرڈر دیں')}
          </button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* 2. ORDER SEARCH BAR (IF ACCESSED DIRECTLY OR TO SWITCH ORDER) */}
        <form onSubmit={handleSearch} className="bg-slate-900 border border-slate-800 p-2.5 rounded-2xl flex items-center gap-2">
          <IconSearch className="w-5 h-5 text-slate-500 ms-2" />
          <input
            type="text"
            placeholder={t('Enter Order # or Tracking Token (مثلاً FD-2026-0001)', 'آرڈر نمبر یا ٹوکن درج کریں...')}
            value={inputToken}
            onChange={(e) => setInputToken(e.target.value)}
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 outline-none font-mono"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer"
          >
            {t('Track (ٹریک کریں)', 'ٹریک کریں')}
          </button>
        </form>

        {loading && (
          <div className="p-16 text-center space-y-3">
            <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-xs text-slate-400 font-mono">Connecting to live kitchen & GPS rider telemetry...</p>
          </div>
        )}

        {error && !loading && (
          <div className="p-8 text-center bg-rose-950/20 border border-rose-500/30 rounded-3xl space-y-2">
            <div className="text-3xl">⚠️</div>
            <h3 className="font-bold text-sm text-rose-300">{error}</h3>
            <p className="text-xs text-slate-400">Please confirm your Order Number or ask the restaurant staff.</p>
          </div>
        )}

        {order && !loading && (
          <>
            {/* 3. ORDER STATUS CARD WITH ANIMATED PROGRESS BAR */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-7 space-y-6 shadow-2xl relative overflow-hidden">
              {/* Subtle top indicator glow */}
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500 via-emerald-500 to-cyan-500"></div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div>
                  <span className="font-mono text-xs font-black text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20">
                    {order.order_no}
                  </span>
                  <h2 className="text-xl font-black text-white mt-2">
                    {order.status === 'delivered' ? '✅ Order Delivered!' :
                     order.status === 'on_the_way' ? '🛵 Rider is on the Way!' :
                     order.status === 'ready' ? '📦 Food is Ready & Packed!' :
                     order.status === 'preparing' ? '👨‍🍳 Cooking in Kitchen...' :
                     '🕒 Order Received & Confirmed'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {order.customer_name} • {order.delivery_address || (order.room_number ? `Hotel Room #${order.room_number}` : 'Dine-In Table')}
                  </p>
                </div>

                <div className="text-end">
                  <span className="text-xs text-slate-400 block font-mono">Estimated Time</span>
                  <span className="text-lg font-black text-emerald-400 font-mono">
                    {order.status === 'delivered' ? 'Completed' : order.status === 'on_the_way' ? (riderDistance ? `~${Math.max(5, Math.round(riderDistance * 3))} mins` : '~15-20 mins') : '~25-35 mins'}
                  </span>
                </div>
              </div>

              {/* 4-Step Animated Progress Stepper */}
              <div className="grid grid-cols-4 gap-2 relative">
                {/* 1. Placed */}
                <div className="text-center space-y-1.5">
                  <div className={`w-10 h-10 rounded-2xl mx-auto flex items-center justify-center font-bold text-sm transition-all ${
                    stepIdx >= 1 ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30' : 'bg-slate-800 text-slate-500'
                  }`}>
                    {stepIdx > 1 ? '✓' : '1'}
                  </div>
                  <span className={`text-[11px] font-bold block ${stepIdx >= 1 ? 'text-white' : 'text-slate-500'}`}>
                    Order Placed
                  </span>
                  <span className="text-[10px] text-slate-500 block font-mono">
                    {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                {/* 2. Preparing */}
                <div className="text-center space-y-1.5">
                  <div className={`w-10 h-10 rounded-2xl mx-auto flex items-center justify-center font-bold text-sm transition-all ${
                    stepIdx >= 2 ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30' : 'bg-slate-800 text-slate-500'
                  }`}>
                    {stepIdx > 2 ? '✓' : '2'}
                  </div>
                  <span className={`text-[11px] font-bold block ${stepIdx >= 2 ? 'text-white' : 'text-slate-500'}`}>
                    Kitchen Cooking
                  </span>
                  <span className="text-[10px] text-slate-500 block font-mono">
                    Fresh &amp; Hot
                  </span>
                </div>

                {/* 3. On The Way */}
                <div className="text-center space-y-1.5">
                  <div className={`w-10 h-10 rounded-2xl mx-auto flex items-center justify-center font-bold text-sm transition-all ${
                    stepIdx >= 3 ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/30 animate-pulse' : 'bg-slate-800 text-slate-500'
                  }`}>
                    {stepIdx > 3 ? '✓' : '3'}
                  </div>
                  <span className={`text-[11px] font-bold block ${stepIdx >= 3 ? 'text-cyan-300 font-black' : 'text-slate-500'}`}>
                    Rider Dispatched
                  </span>
                  <span className="text-[10px] text-slate-500 block font-mono">
                    Live GPS Active
                  </span>
                </div>

                {/* 4. Delivered */}
                <div className="text-center space-y-1.5">
                  <div className={`w-10 h-10 rounded-2xl mx-auto flex items-center justify-center font-bold text-sm transition-all ${
                    stepIdx >= 4 ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30' : 'bg-slate-800 text-slate-500'
                  }`}>
                    {stepIdx >= 4 ? '✓' : '4'}
                  </div>
                  <span className={`text-[11px] font-bold block ${stepIdx >= 4 ? 'text-emerald-400' : 'text-slate-500'}`}>
                    Delivered
                  </span>
                  <span className="text-[10px] text-slate-500 block font-mono">
                    Enjoy Meal
                  </span>
                </div>
              </div>
            </div>

            {/* 4. INTERACTIVE LIVE GPS RADAR MAP */}
            {order.order_type === 'delivery' && (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping"></span>
                    <h3 className="font-black text-sm text-white">
                      Live Delivery Radar &amp; GPS Telemetry (لائیو رائیڈر نقشہ)
                    </h3>
                  </div>

                  <span className="text-[11px] font-mono text-cyan-400 bg-cyan-950/40 px-2.5 py-0.5 rounded-full border border-cyan-500/30">
                    Live Polling: 4s
                  </span>
                </div>

                {/* Live Visual Map Canvas */}
                <div className="relative w-full h-72 sm:h-80 rounded-2xl bg-gradient-to-b from-slate-950 to-slate-900 border border-slate-800 overflow-hidden flex flex-col justify-between p-4">
                  {/* Grid Lines Pattern simulating map radar */}
                  <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none"></div>

                  {/* Restaurant Marker (Top Left) */}
                  <div className="relative z-10 flex items-center gap-2 bg-slate-950/90 border border-slate-700/80 px-3 py-2 rounded-xl backdrop-blur-sm self-start shadow-lg">
                    <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-bold text-sm shadow">
                      🍽️
                    </div>
                    <div>
                      <span className="text-[11px] font-black text-white block">{order.store.name}</span>
                      <span className="text-[10px] text-slate-400 block font-mono">Kitchen Dispatch Point</span>
                    </div>
                  </div>

                  {/* Rider Moving Indicator in the middle */}
                  <div className="relative z-10 self-center flex flex-col items-center animate-bounce-subtle">
                    <div className="relative">
                      <div className="w-14 h-14 rounded-full bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-2xl shadow-xl shadow-cyan-500/20">
                        🛵
                      </div>
                      <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-slate-950 animate-ping"></span>
                    </div>
                    <div className="mt-1.5 bg-cyan-950/90 border border-cyan-500/40 px-3 py-1 rounded-xl text-center shadow-lg backdrop-blur-sm">
                      <span className="text-xs font-black text-cyan-300 block">
                        {order.rider?.name || 'Rider on the Way'}
                      </span>
                      <span className="text-[10px] text-slate-300 font-mono block">
                        {order.rider?.vehicle || 'Delivery Bike'} {riderDistance ? `• ${riderDistance} km away` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Customer Home Destination Marker (Bottom Right) */}
                  <div className="relative z-10 flex items-center gap-2 bg-slate-950/90 border border-emerald-500/50 px-3 py-2 rounded-xl backdrop-blur-sm self-end shadow-lg">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-bold text-sm shadow">
                      🏠
                    </div>
                    <div>
                      <span className="text-[11px] font-black text-white block">{order.customer_name}</span>
                      <span className="text-[10px] text-emerald-400 block font-mono truncate max-w-[200px]">
                        {order.delivery_address}
                      </span>
                    </div>
                  </div>
                </div>

                {/* External Open in Google Maps Button */}
                {order.delivery_lat && order.delivery_lng && (
                  <div className="flex justify-end">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_lat},${order.delivery_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-cyan-400 hover:text-cyan-300 font-bold flex items-center gap-1.5 transition"
                    >
                      <span>🗺️ Open Destination in Google Maps</span>
                      <span>→</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* 5. RIDER CONTACT CARD */}
            {order.rider && (
              <div className="p-5 rounded-3xl bg-slate-900 border border-cyan-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center text-2xl shrink-0">
                    🛵
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-black text-sm text-white">{order.rider.name}</h4>
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                        Delivery Partner
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      🚗 Vehicle: <strong className="text-amber-400 font-mono">{order.rider.vehicle}</strong>
                    </p>
                  </div>
                </div>

                {/* Quick Call & WhatsApp Buttons */}
                <div className="flex items-center gap-2">
                  {order.rider.phone && (
                    <>
                      <a
                        href={`tel:${order.rider.phone}`}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-600/25 transition cursor-pointer"
                      >
                        <IconPhone className="w-3.5 h-3.5" />
                        <span>Call Rider</span>
                      </a>
                      <a
                        href={`https://wa.me/${toWaNumber(order.rider.phone)}?text=${encodeURIComponent(`Hello ${order.rider.name}, I am tracking order #${order.order_no}. Please update regarding delivery.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 text-xs font-bold transition flex items-center gap-1"
                      >
                        <IconShare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* 6. ORDER SUMMARY & FINANCIAL BREAKDOWN */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <h4 className="font-black text-sm text-white flex items-center gap-2">
                  <IconReceipt className="w-4 h-4 text-amber-400" />
                  <span>Order Items &amp; Bill Breakdown</span>
                </h4>
                <span className="text-xs text-slate-400 uppercase font-mono font-bold">
                  {order.payment_method?.replace('_', ' ')}
                </span>
              </div>

              {/* Items List */}
              <div className="divide-y divide-slate-800/80">
                {(order.items || []).map((it, idx) => (
                  <div key={idx} className="py-2.5 first:pt-0 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-white">{it.qty}× {it.product_name}</span>
                      {it.notes && (
                        <span className="block text-[11px] text-amber-300 font-sans mt-0.5">
                          Note: {it.notes}
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-bold text-slate-300">
                      {fmtRs(Number(it.rate) * Number(it.qty))}
                    </span>
                  </div>
                ))}
              </div>

              {/* Cooking Notes */}
              {order.cooking_notes && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                  <strong>Special Instructions:</strong> {order.cooking_notes}
                </div>
              )}

              {/* Financial Totals */}
              <div className="pt-3 border-t border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Delivery Charges</span>
                  <span className="font-mono">
                    {order.delivery_charges > 0 ? fmtRs(order.delivery_charges) : 'FREE'}
                  </span>
                </div>
                <div className="flex justify-between text-base font-black text-white pt-2 border-t border-slate-800">
                  <span>Net Total Amount</span>
                  <span className="font-mono text-emerald-400">
                    {fmtRs(order.total_amount)}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
