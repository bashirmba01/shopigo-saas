/* NAV: path=/kds labelKey=nav.kds roles=admin,manager,cashier,chef packs=restaurant,hotel,all,campus */
/* I18N: {"en": {"nav.kds": "Kitchen & Dispatch", "kds.title": "Kitchen Display & Dispatch", "kds.new": "New", "kds.preparing": "Preparing", "kds.ready": "Ready / Packed", "kds.on_the_way": "On The Way", "kds.caughtUp": "All caught up", "kds.caughtUpHint": "No pending kitchen orders. Nice and quiet.", "kds.tapAdvance": "Tap to advance", "kds.order": "Orders", "kds.enablePack": "Restaurant or Hotel pack is not enabled. Enable it in Settings → Pack.", "kds.done": "Done", "kds.min": "min", "kds.dispatch": "Assign Rider", "kds.delivered": "Mark Delivered"}, "ur": {"nav.kds": "کچن و ڈسپیچ", "kds.title": "کچن ڈسپلے و لائیو ڈسپیچ", "kds.new": "نیا", "kds.preparing": "تیار ہو رہا ہے", "kds.ready": "تیار و پیک شدہ", "kds.on_the_way": "راستے میں ہے", "kds.caughtUp": "سب کچھ مکمل", "kds.caughtUpHint": "کوئی زیرِ التواء آرڈر نہیں۔", "kds.tapAdvance": "آگے بڑھانے کے لیے تھپتھپائیں", "kds.order": "آرڈرز", "kds.enablePack": "ریسٹورنٹ یا ہوٹل پیک فعال نہیں ہے۔", "kds.done": "مکمل", "kds.min": "منٹ", "kds.dispatch": "رائیڈر روانہ کریں", "kds.delivered": "ڈیلیور ہو گیا"}} */

import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api, settingsApi } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { Skeleton, EmptyState, cx } from '../components/ui';
import { IconCheck, IconClock } from '../components/icons';
import { chimeNew } from '../chime';

const PACKS = ['restaurant', 'hotel', 'campus', 'all'];
const BOARD = ['new', 'preparing', 'ready', 'on_the_way'];
const NEXT = { new: 'preparing', preparing: 'ready', ready: 'done', on_the_way: 'delivered' };
const DEFAULT_RED_AFTER_S = 15 * 60;

function elapsedParts(since, now) {
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return { s, label: `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` };
}

export default function KDS() {
  const { t, lang } = useLang();
  const isUrdu = lang === 'ur';
  const toast = useToast();
  const [pack, setPack] = useState(undefined);
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [redAfterS, setRedAfterS] = useState(DEFAULT_RED_AFTER_S);
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'dinein' | 'delivery' | 'room_service'
  const prevIds = useRef(new Set());

  // Dispatch modal
  const [dispatchOrder, setDispatchOrder] = useState(null);
  const [riders, setRiders] = useState([]);
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [vehicleNo, setVehicleNo] = useState('Honda 125 (ISB-4521)');
  const [dispatching, setDispatching] = useState(false);

  useEffect(() => {
    let alive = true;
    settingsApi
      .get()
      .then((s) => {
        if (!alive) return;
        setPack(s?.business_pack ?? null);
        const mins = Number(s?.kot_ready_threshold_min);
        if (Number.isFinite(mins) && mins > 0) setRedAfterS(mins * 60);
      })
      .catch(() => alive && setPack(null));
    return () => { alive = false; };
  }, []);

  // Load riders for dispatch
  useEffect(() => {
    let alive = true;
    const fetchRiders = async () => {
      try {
        let list = [];
        try {
          list = await api('/api/restaurant/riders');
        } catch {
          const res = await fetch('/api/public/restaurant/riders');
          list = await res.json();
        }
        if (alive && Array.isArray(list) && list.length > 0) {
          setRiders(list);
          setSelectedRiderId(String(list[0].id));
        }
      } catch (err) {
        console.error('Failed to load riders in KDS', err);
      }
    };
    fetchRiders();
    return () => { alive = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await api('/api/kot?status=');
      const list = Array.isArray(data) ? data : data?.data || [];
      const open = list.filter((o) => BOARD.includes(o.status));
      setOrders(open);
      const ids = new Set(open.map((o) => o.id));
      const fresh = open.filter((o) => !prevIds.current.has(o.id));
      if (prevIds.current.size > 0 && fresh.length > 0) chimeNew();
      prevIds.current = ids;
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  }, [toast]);

  useEffect(() => {
    if (!PACKS.includes(pack)) return;
    load();
    const poll = setInterval(load, 4000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [pack, load]);

  const advance = async (order) => {
    // If order is ready and is delivery, prompt dispatch modal instead of skipping
    if (order.status === 'ready' && order.order_type === 'delivery') {
      setDispatchOrder(order);
      return;
    }

    try {
      if (order.status === 'on_the_way') {
        await api(`/api/restaurant/kot/${order.id}/deliver`, { method: 'POST' });
        toast.success(isUrdu ? 'آرڈر ڈیلیور ہو گیا!' : 'Order marked delivered!');
      } else {
        await api(`/api/kot/${order.id}`, { method: 'PUT', body: { status: NEXT[order.status] || 'done' } });
      }
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const handleDispatchSubmit = async () => {
    if (!dispatchOrder) return;
    setDispatching(true);
    try {
      const rider = riders.find((r) => String(r.id) === String(selectedRiderId)) || riders[0];
      await api(`/api/restaurant/kot/${dispatchOrder.id}/dispatch`, {
        method: 'POST',
        body: {
          rider_id: rider?.id || 101,
          rider_name: rider?.name || 'Rider',
          rider_phone: rider?.phone || '',
          rider_vehicle: vehicleNo || `${rider?.vehicle_type || 'Bike'} (${rider?.vehicle_no || ''})`,
        },
      });

      toast.success(
        isUrdu
          ? `آرڈر ${dispatchOrder.order_no || `#${dispatchOrder.id}`} رائیڈر کو تفویض کر دیا گیا!`
          : `Order dispatched to rider ${rider?.name || ''}!`
      );
      setDispatchOrder(null);
      load();
    } catch (err) {
      toast.error(err?.message || 'Dispatch failed');
    } finally {
      setDispatching(false);
    }
  };

  const handleCopyTrackLink = (order) => {
    const token = order.tracking_token || order.order_no;
    const url = `${window.location.origin}/track/${token}`;
    navigator.clipboard.writeText(url);
    toast.success(isUrdu ? 'لائیو ٹریکنگ لنک کاپی ہو گیا!' : 'Live tracking link copied!');
  };

  if (pack === undefined) return <Skeleton className="h-64" />;
  if (!PACKS.includes(pack)) {
    return (
      <EmptyState
        icon={<IconCheck className="w-7 h-7" />}
        title={t('kds.title')}
        message={t('kds.enablePack')}
      />
    );
  }

  // Filter orders by order type
  const filteredOrders = orders.filter((o) => {
    if (typeFilter === 'all') return true;
    if (typeFilter === 'dinein') return o.order_type === 'dinein' || (!o.order_type && o.table_id);
    if (typeFilter === 'delivery') return o.order_type === 'delivery';
    if (typeFilter === 'room_service') return o.order_type === 'room_service' || o.room_id;
    return true;
  });

  const cols = BOARD.map((st) => ({
    status: st,
    orders: filteredOrders.filter((o) => o.status === st),
  }));

  const total = filteredOrders.length;

  return (
    <div className="bg-neutral-950 text-white rounded-[14px] p-4 sm:p-5 min-h-[calc(100dvh-8.5rem)] flex flex-col font-sans select-none">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-neutral-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xl shadow-inner">
            🍳
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black tracking-tight">{t('kds.title')}</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-neutral-800 text-amber-400 font-mono font-black text-xs border border-neutral-700">
                {total} {t('kds.order')}
              </span>
            </div>
            <p className="text-xs text-neutral-400">
              {isUrdu ? 'فوڈ پانڈا لائیو کچن ڈسپلے و رائیڈر ٹریکنگ' : 'Live Kitchen Display, Table KOT & Rider Dispatch System'}
            </p>
          </div>
        </div>

        {/* Quick Action Links & Filter Tabs */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Quick links to Rider & Food Menu */}
          <Link
            to="/rider"
            target="_blank"
            className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-amber-400 flex items-center gap-1.5 transition"
          >
            <span>🛵</span>
            <span>{isUrdu ? 'رائیڈر کنسول' : 'Rider Console'}</span>
          </Link>
          <Link
            to="/food-menu"
            target="_blank"
            className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-emerald-400 flex items-center gap-1.5 transition"
          >
            <span>📋</span>
            <span>{isUrdu ? 'آن لائن مینو' : 'Online Menu'}</span>
          </Link>

          <div className="flex items-center gap-2 text-neutral-400 text-xs font-mono bg-neutral-900 px-3 py-1.5 rounded-xl border border-neutral-800">
            <IconClock className="w-3.5 h-3.5 text-amber-400" />
            {new Date(now).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        {[
          { id: 'all', labelEn: 'All Orders', labelUr: 'تمام آرڈرز', icon: '📋' },
          { id: 'dinein', labelEn: 'Dine-in (Tables)', labelUr: '🍽️ ڈائن ان (ٹیبلز)', icon: '🍽️' },
          { id: 'delivery', labelEn: 'Home Delivery', labelUr: '🛵 ہوم ڈلیوری', icon: '🛵' },
          { id: 'room_service', labelEn: 'Room Service', labelUr: '🛎️ روم سروس', icon: '🛎️' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setTypeFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              typeFilter === tab.id
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            {isUrdu ? tab.labelUr : tab.labelEn}
          </button>
        ))}
      </div>

      {/* Main Board Columns */}
      {total === 0 ? (
        <div className="flex-1 grid place-items-center py-16">
          <div className="text-center space-y-3">
            <div className="w-20 h-20 rounded-3xl bg-emerald-500/15 border border-emerald-500/30 grid place-items-center text-emerald-400 mx-auto text-4xl shadow-xl shadow-emerald-500/10">
              <IconCheck className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-black text-white">{t('kds.caughtUp')}</h2>
            <p className="text-neutral-400 text-xs max-w-sm mx-auto">{t('kds.caughtUpHint')}</p>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-4 gap-3.5 flex-1 items-start overflow-x-auto">
          {cols.map((col) => {
            const isDeliveryCol = col.status === 'on_the_way';
            return (
              <section
                key={col.status}
                className="bg-neutral-900/60 border border-neutral-800/80 rounded-2xl p-3 min-h-[300px] flex flex-col"
              >
                <div className="flex items-center justify-between mb-3 px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <h2 className="font-black text-xs uppercase tracking-wider text-neutral-300">
                      {col.status === 'on_the_way'
                        ? (isUrdu ? 'راستے میں ہے (ڈسپیچ)' : 'On The Way (Rider)')
                        : col.status === 'ready'
                        ? (isUrdu ? 'تیار و پیک شدہ' : 'Ready / Packed')
                        : t(`kds.${col.status}`)}
                    </h2>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 font-mono text-xs font-bold border border-neutral-700">
                    {col.orders.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1">
                  {col.orders
                    .slice()
                    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
                    .map((o) => {
                      const e = elapsedParts(o.created_at, now);
                      const late = e.s >= redAfterS;
                      const isDeliv = o.order_type === 'delivery';
                      const isRoom = o.order_type === 'room_service' || o.room_id;

                      return (
                        <div
                          key={o.id}
                          className="w-full text-start bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 hover:border-neutral-700 transition shadow-md space-y-2.5"
                        >
                          {/* Card Header */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-base text-white">
                                {o.order_no || (o.table_name || (o.room_number ? `Room ${o.room_number}` : `#${o.id}`))}
                              </span>
                            </div>
                            <span
                              className={cx(
                                'font-mono font-black text-sm tabular-nums px-2 py-0.5 rounded-md',
                                late ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-neutral-800 text-neutral-300'
                              )}
                            >
                              {e.label}
                            </span>
                          </div>

                          {/* Order Type & Badges */}
                          <div className="flex items-center justify-between text-[11px] text-neutral-400 font-mono">
                            <span className="flex items-center gap-1">
                              {isDeliv ? '🛵 Home Delivery' : isRoom ? `🛎️ Room ${o.room_number || ''}` : `🍽️ ${o.table_name || 'Dine-in'}`}
                            </span>
                            {o.total_amount > 0 && (
                              <span className="font-bold text-emerald-400">Rs. {Number(o.total_amount).toLocaleString()}</span>
                            )}
                          </div>

                          {/* Customer Details for Delivery */}
                          {o.customer_name && (
                            <div className="bg-neutral-950/70 p-2 rounded-lg border border-neutral-800/80 text-[11px] space-y-0.5">
                              <p className="font-bold text-white truncate">{o.customer_name} {o.customer_phone ? `(${o.customer_phone})` : ''}</p>
                              {o.delivery_address && (
                                <p className="text-neutral-400 truncate">📍 {o.delivery_address}</p>
                              )}
                            </div>
                          )}

                          {/* Dispatched Rider Info if on the way */}
                          {o.status === 'on_the_way' && (
                            <div className="bg-amber-500/10 border border-amber-500/20 p-2 rounded-lg text-[11px] text-amber-300 space-y-0.5">
                              <div className="flex items-center justify-between">
                                <span className="font-bold">🛵 {o.rider_name || 'Assigned Rider'}</span>
                                <span className="text-[10px] text-amber-400 font-mono">{o.rider_phone || ''}</span>
                              </div>
                              <p className="text-[10px] text-amber-400/80 truncate">{o.rider_vehicle || 'Motorcycle'}</p>
                            </div>
                          )}

                          {/* Items List */}
                          <ul className="space-y-1 text-xs border-t border-neutral-800/80 pt-2">
                            {(o.items || []).map((it, i) => (
                              <li key={i} className="flex justify-between items-start gap-1">
                                <div>
                                  <span className="font-bold text-amber-400 font-mono">{it.qty}×</span>{' '}
                                  <span className="font-medium text-neutral-200">{it.product_name}</span>
                                  {it.notes && (
                                    <span className="block text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded px-1.5 py-0.5 mt-0.5">
                                      ✎ {it.notes}
                                    </span>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>

                          {/* Card Action Buttons */}
                          <div className="border-t border-neutral-800/80 pt-2 flex items-center justify-between gap-1.5">
                            {/* Copy Tracking link */}
                            {(o.tracking_token || o.order_no) && (
                              <button
                                onClick={() => handleCopyTrackLink(o)}
                                title={isUrdu ? 'ٹریکنگ لنک کاپی کریں' : 'Copy Tracking Link'}
                                className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                              >
                                <span>🔗</span>
                                <span className="hidden sm:inline">{isUrdu ? 'ٹریک' : 'Track'}</span>
                              </button>
                            )}

                            {/* Main Advance / Action Button */}
                            {col.status === 'ready' && isDeliv ? (
                              <button
                                onClick={() => setDispatchOrder(o)}
                                className="flex-1 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs transition flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                              >
                                <span>🛵</span>
                                <span>{isUrdu ? 'رائیڈر روانہ کریں' : 'Dispatch Rider'}</span>
                              </button>
                            ) : col.status === 'on_the_way' ? (
                              <button
                                onClick={() => advance(o)}
                                className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-black text-xs transition flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer"
                              >
                                <span>✅</span>
                                <span>{isUrdu ? 'ڈیلیور مکمل' : 'Mark Delivered'}</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => advance(o)}
                                className="flex-1 py-1.5 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <span>{t('kds.tapAdvance')}</span>
                                <span>→</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Dispatch Rider Modal */}
      {dispatchOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center text-lg">
                  🛵
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    {isUrdu ? 'رائیڈر کو ڈسپیچ کریں' : 'Dispatch Order to Rider'}
                  </h3>
                  <span className="text-xs text-amber-400 font-mono font-bold">
                    {dispatchOrder.order_no || `#${dispatchOrder.id}`}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setDispatchOrder(null)}
                className="text-neutral-400 hover:text-white text-lg font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Customer & Address Details */}
            <div className="bg-neutral-950 p-3 rounded-2xl border border-neutral-800 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-neutral-400">{isUrdu ? 'گاہک:' : 'Customer:'}</span>
                <span className="font-bold text-white">{dispatchOrder.customer_name} ({dispatchOrder.customer_phone})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">{isUrdu ? 'پتہ:' : 'Address:'}</span>
                <span className="font-bold text-neutral-300 text-right">{dispatchOrder.delivery_address || 'Direct'}</span>
              </div>
              <div className="flex justify-between border-t border-neutral-800/80 pt-1 text-emerald-400 font-bold">
                <span>{isUrdu ? 'کل رقم:' : 'Total Bill:'}</span>
                <span className="font-mono">Rs. {Number(dispatchOrder.total_amount).toLocaleString()}</span>
              </div>
            </div>

            {/* Rider Selector */}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-400 font-bold mb-1">
                  {isUrdu ? 'رائیڈر منتخب کریں:' : 'Select Delivery Rider:'}
                </label>
                <select
                  value={selectedRiderId}
                  onChange={(e) => {
                    setSelectedRiderId(e.target.value);
                    const found = riders.find((r) => String(r.id) === String(e.target.value));
                    if (found?.vehicle_no) setVehicleNo(`${found.vehicle_type || 'Bike'} (${found.vehicle_no})`);
                  }}
                  className="w-full bg-neutral-800 border border-neutral-700 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-amber-500"
                >
                  {riders.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.phone || '0300-XXXXXXX'} ({r.vehicle_no || 'Bike'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-400 font-bold mb-1">
                  {isUrdu ? 'سواری و گاڑی نمبر:' : 'Vehicle Details:'}
                </label>
                <input
                  type="text"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  className="w-full bg-neutral-800 border border-neutral-700 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-amber-500"
                  placeholder="e.g. Honda 125 (ISB-4521)"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                disabled={dispatching}
                onClick={() => setDispatchOrder(null)}
                className="py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs transition cursor-pointer"
              >
                {isUrdu ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                disabled={dispatching}
                onClick={handleDispatchSubmit}
                className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs transition shadow-lg shadow-amber-500/20 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>🚀</span>
                <span>{dispatching ? (isUrdu ? 'روانہ ہو رہا ہے...' : 'Dispatching...') : isUrdu ? 'روانہ کریں' : 'Dispatch Rider'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
