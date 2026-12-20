import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api, fmtRs } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';

// Haversine distance in km
function calculateDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`;
}

function cleanPhoneForWhatsApp(phone) {
  if (!phone) return '';
  let clean = phone.replace(/[^0-9]/g, '');
  if (clean.startsWith('0')) clean = '92' + clean.slice(1);
  return clean;
}

export default function RiderConsole() {
  const { lang, cycleLang } = useLang();
  const isUrdu = lang === 'ur';
  const toast = useToast();
  const [searchParams] = useSearchParams();

  // Rider state
  const [riders, setRiders] = useState([]);
  const [selectedRiderId, setSelectedRiderId] = useState(() => {
    return searchParams.get('rider_id') || localStorage.getItem('shopigo_rider_id') || '';
  });
  const [selectedRider, setSelectedRider] = useState(null);

  // Orders state
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'completed' | 'cash'

  // GPS Telemetry State
  const [isGpsActive, setIsGpsActive] = useState(false);
  const [riderCoords, setRiderCoords] = useState(null);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [lastBroadcast, setLastBroadcast] = useState(null);
  const [gpsError, setGpsError] = useState(null);
  const watchIdRef = useRef(null);
  const broadcastIntervalRef = useRef(null);

  // Delivery confirmation modal
  const [confirmOrder, setConfirmOrder] = useState(null);
  const [delivering, setDelivering] = useState(false);

  // Load riders list
  const loadRiders = useCallback(async () => {
    try {
      let data = null;
      try {
        data = await api('/api/restaurant/riders');
      } catch {
        data = await fetch('/api/public/restaurant/riders').then((r) => r.json());
      }
      const list = Array.isArray(data) ? data : data?.data || [];
      setRiders(list);
      if (!selectedRiderId && list.length > 0) {
        setSelectedRiderId(String(list[0].id));
      }
    } catch (err) {
      console.error('Failed to load riders', err);
    }
  }, [selectedRiderId]);

  useEffect(() => {
    loadRiders();
  }, [loadRiders]);

  // Update selected rider object
  useEffect(() => {
    if (selectedRiderId && riders.length > 0) {
      const found = riders.find((r) => String(r.id) === String(selectedRiderId));
      setSelectedRider(found || riders[0]);
      localStorage.setItem('shopigo_rider_id', String(selectedRiderId));
    }
  }, [selectedRiderId, riders]);

  // Load orders for selected rider
  const loadOrders = useCallback(async () => {
    try {
      let data = null;
      const param = selectedRiderId ? `?rider_id=${selectedRiderId}` : '';
      try {
        data = await api(`/api/restaurant/delivery-orders${param}`);
      } catch {
        data = await fetch(`/api/public/restaurant/rider/orders${param}`).then((r) => r.json());
      }
      const list = Array.isArray(data) ? data : data?.data || [];
      setOrders(list);
    } catch (err) {
      console.error('Failed to load rider orders', err);
    } finally {
      setLoading(false);
    }
  }, [selectedRiderId]);

  useEffect(() => {
    loadOrders();
    const interval = setInterval(loadOrders, 5000);
    return () => clearInterval(interval);
  }, [loadOrders]);

  // Filter orders
  const activeOrders = useMemo(() => {
    return orders.filter((o) => ['ready', 'on_the_way'].includes(o.status));
  }, [orders]);

  const completedOrders = useMemo(() => {
    return orders.filter((o) => o.status === 'delivered');
  }, [orders]);

  const totalCashCollectedToday = useMemo(() => {
    return completedOrders
      .filter((o) => (o.payment_method || 'cod').toLowerCase() === 'cod')
      .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  }, [completedOrders]);

  // Start GPS watching
  const startGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError(isUrdu ? 'براؤزر میں جی پی ایس سپورٹ نہیں ہے' : 'Geolocation is not supported by your browser');
      return;
    }

    setGpsError(null);
    setIsGpsActive(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speed: pos.coords.speed ? (pos.coords.speed * 3.6).toFixed(1) : null, // km/h
          accuracy: Math.round(pos.coords.accuracy),
        };
        setRiderCoords(coords);
        setGpsAccuracy(coords.accuracy);
      },
      (err) => {
        console.warn('GPS watch error:', err);
        setGpsError(err.message || 'GPS Signal Lost');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      }
    );
  }, [isUrdu]);

  const stopGps = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsGpsActive(false);
  }, []);

  // Broadcast coordinates for all active deliveries
  useEffect(() => {
    if (!isGpsActive || !riderCoords) return;

    const broadcast = async () => {
      if (activeOrders.length === 0) return;
      try {
        for (const order of activeOrders) {
          if (order.status !== 'on_the_way') continue;
          await fetch('/api/public/restaurant/rider/location', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              order_no: order.order_no,
              tracking_token: order.tracking_token,
              lat: riderCoords.lat,
              lng: riderCoords.lng,
            }),
          });
        }
        setLastBroadcast(new Date().toLocaleTimeString());
      } catch (err) {
        console.error('Broadcast failed:', err);
      }
    };

    broadcast();
    broadcastIntervalRef.current = setInterval(broadcast, 5000);
    return () => clearInterval(broadcastIntervalRef.current);
  }, [isGpsActive, riderCoords, activeOrders]);

  // Clean up GPS on unmount
  useEffect(() => {
    return () => {
      stopGps();
      if (broadcastIntervalRef.current) clearInterval(broadcastIntervalRef.current);
    };
  }, [stopGps]);

  // Handle Mark Delivered
  const handleDeliver = async (order) => {
    setDelivering(true);
    try {
      let res = null;
      try {
        res = await api(`/api/restaurant/kot/${order.id}/deliver`, { method: 'POST' });
      } catch {
        res = await fetch('/api/public/restaurant/rider/deliver', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: order.id,
            order_no: order.order_no,
            tracking_token: order.tracking_token,
            payment_method: order.payment_method || 'cash',
          }),
        }).then((r) => r.json());
      }

      if (res?.ok) {
        toast.success(
          isUrdu
            ? `آرڈر ${order.order_no || `#${order.id}`} کامیابی سے ڈلیور ہو گیا!`
            : `Order ${order.order_no || `#${order.id}`} marked delivered!`
        );
        setConfirmOrder(null);
        loadOrders();
      } else {
        toast.error(res?.error || 'Failed to complete delivery');
      }
    } catch (err) {
      toast.error(err?.message || 'Delivery confirmation failed');
    } finally {
      setDelivering(false);
    }
  };

  // Start trip for an order
  const handleStartTrip = async (order) => {
    try {
      let res = null;
      const payload = {
        rider_id: selectedRider?.id || 101,
        rider_name: selectedRider?.name || 'Rider',
        rider_phone: selectedRider?.phone || '',
        rider_vehicle: `${selectedRider?.vehicle_type || 'Bike'} (${selectedRider?.vehicle_no || 'Standard'})`,
      };
      try {
        res = await api(`/api/restaurant/kot/${order.id}/dispatch`, {
          method: 'POST',
          body: payload,
        });
      } catch {
        // Fallback update
        res = await fetch('/api/public/restaurant/rider/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_no: order.order_no,
            tracking_token: order.tracking_token,
            lat: riderCoords?.lat || 33.7167,
            lng: riderCoords?.lng || 73.0667,
          }),
        }).then((r) => r.json());
      }

      // Automatically activate GPS if not active
      if (!isGpsActive) {
        startGps();
      }

      toast.success(isUrdu ? 'روانہ ہو گئے! لائیو جی پی ایس آن ہے' : 'Dispatched! Live GPS tracking active');
      loadOrders();
    } catch (err) {
      toast.error(err?.message || 'Failed to start trip');
    }
  };

  return (
    <div className="preserve-dark min-h-dvh bg-neutral-950 text-white font-sans pb-24 select-none">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-neutral-900/90 backdrop-blur-md border-b border-neutral-800 px-4 py-3 shadow-lg">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xl shadow-inner">
              🛵
            </div>
            <div>
              <h1 className="text-base font-black tracking-tight leading-tight">
                {isUrdu ? 'رائیڈر کنسول و لائیو ٹریکر' : 'Rider Delivery Console'}
              </h1>
              <span className="text-[11px] text-amber-400 font-bold block">
                {selectedRider?.name || (isUrdu ? 'رائیڈر کا انتخاب کریں' : 'Select Rider')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={cycleLang}
              className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-bold border border-neutral-700 transition"
              title="Language: English / Roman Urdu / اردو"
            >
              {lang === 'en' ? 'English' : lang === 'ur-roman' ? 'Roman Urdu' : 'اردو'}
            </button>
            <Link
              to="/kds"
              className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-bold border border-neutral-700 transition"
              title={isUrdu ? 'کچن ڈسپلے' : 'KDS'}
            >
              🍳
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {/* Rider Selector & Duty Card */}
        <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                {isUrdu ? 'فعال رائیڈر منتخب کریں:' : 'Active Rider Profile:'}
              </label>
              <select
                value={selectedRiderId}
                onChange={(e) => setSelectedRiderId(e.target.value)}
                className="w-full bg-neutral-800 border border-neutral-700 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-amber-500"
              >
                {riders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.vehicle_no || r.phone || 'Bike'})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold text-neutral-400 mb-1">
                {isUrdu ? 'ڈیوٹی اسٹیٹس' : 'Duty Status'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-black text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {isUrdu ? 'آن ڈیوٹی' : 'On Duty'}
              </span>
            </div>
          </div>

          {/* GPS Broadcast Control Bar */}
          <div className="pt-2 border-t border-neutral-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div
                className={`w-3 h-3 rounded-full ${
                  isGpsActive ? 'bg-emerald-400 animate-ping' : 'bg-neutral-600'
                }`}
              />
              <div>
                <p className="text-xs font-bold text-neutral-200">
                  {isGpsActive
                    ? isUrdu
                      ? 'لائیو جی پی ایس فعال ہے'
                      : 'Live GPS Broadcasting'
                    : isUrdu
                    ? 'جی پی ایس بند ہے'
                    : 'GPS Inactive'}
                </p>
                {isGpsActive && (
                  <p className="text-[10px] font-mono text-emerald-400">
                    {gpsAccuracy ? `±${gpsAccuracy}m` : 'Locating...'} ·{' '}
                    {lastBroadcast ? `Sent: ${lastBroadcast}` : 'Ready'}
                  </p>
                )}
                {gpsError && <p className="text-[10px] text-red-400">{gpsError}</p>}
              </div>
            </div>

            <button
              onClick={isGpsActive ? stopGps : startGps}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer shadow-md ${
                isGpsActive
                  ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950 shadow-emerald-500/20'
              }`}
            >
              {isGpsActive
                ? isUrdu
                  ? '🛑 براڈکاسٹ بند کریں'
                  : '🛑 Stop GPS'
                : isUrdu
                ? '📡 لائیو لوکیشن آن کریں'
                : '📡 Start Live GPS'}
            </button>
          </div>
        </section>

        {/* Tab Navigation */}
        <div className="grid grid-cols-3 gap-2 bg-neutral-900 p-1.5 rounded-2xl border border-neutral-800">
          <button
            onClick={() => setActiveTab('active')}
            className={`py-2 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${
              activeTab === 'active'
                ? 'bg-amber-500 text-neutral-950 shadow-md shadow-amber-500/20'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>🛵 {isUrdu ? 'ایکٹو' : 'Active'}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                activeTab === 'active' ? 'bg-neutral-950 text-amber-400' : 'bg-neutral-800 text-neutral-300'
              }`}
            >
              {activeOrders.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('completed')}
            className={`py-2 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${
              activeTab === 'completed'
                ? 'bg-emerald-500 text-neutral-950 shadow-md shadow-emerald-500/20'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>✅ {isUrdu ? 'مکمل شدہ' : 'Done'}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                activeTab === 'completed' ? 'bg-neutral-950 text-emerald-400' : 'bg-neutral-800 text-neutral-300'
              }`}
            >
              {completedOrders.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('cash')}
            className={`py-2 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${
              activeTab === 'cash'
                ? 'bg-blue-500 text-white shadow-md shadow-blue-500/20'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>💰 {isUrdu ? 'کیش کھاتہ' : 'Cash'}</span>
          </button>
        </div>

        {/* Content based on Active Tab */}
        {activeTab === 'active' && (
          <div className="space-y-3">
            {activeOrders.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-neutral-800 flex items-center justify-center text-3xl mx-auto">
                  🎉
                </div>
                <h3 className="text-base font-bold text-neutral-200">
                  {isUrdu ? 'کوئی زیرِ التواء ڈلیوری نہیں ہے' : 'No Pending Deliveries'}
                </h3>
                <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                  {isUrdu
                    ? 'جب کچن یا کاؤنٹر سے نیا آرڈر آپ کو اسائن ہوگا تو فوراً یہاں ظاہر ہو جائے گا۔'
                    : 'New orders assigned to you will automatically ring and appear here.'}
                </p>
              </div>
            ) : (
              activeOrders.map((o) => {
                const distanceStr = calculateDistance(
                  riderCoords?.lat,
                  riderCoords?.lng,
                  o.delivery_lat,
                  o.delivery_lng
                );
                const isDispatched = o.status === 'on_the_way';
                const cleanPhone = cleanPhoneForWhatsApp(o.customer_phone);

                return (
                  <div
                    key={o.id}
                    className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 shadow-lg space-y-3 transition hover:border-neutral-700"
                  >
                    {/* Card Header */}
                    <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black font-mono text-amber-400">
                          {o.order_no || `#${o.id}`}
                        </span>
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300">
                          {o.order_type === 'room_service'
                            ? `🛎️ Room ${o.room_number || ''}`
                            : o.order_type === 'dinein'
                            ? `🍽️ Table ${o.table_name || ''}`
                            : '🛵 Delivery'}
                        </span>
                      </div>

                      <span
                        className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
                          isDispatched
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 animate-pulse'
                            : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        }`}
                      >
                        {isDispatched
                          ? isUrdu
                            ? 'راستے میں ہے'
                            : 'On The Way'
                          : isUrdu
                          ? 'کچن سے تیار'
                          : 'Ready at Kitchen'}
                      </span>
                    </div>

                    {/* Customer Info & Contact */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <h4 className="text-sm font-black text-white">
                          {o.customer_name || (isUrdu ? 'گاہک' : 'Valued Customer')}
                        </h4>
                        <p className="text-xs text-neutral-400 flex items-center gap-1">
                          <span>📍</span>
                          <span>{o.delivery_address || (o.room_number ? `Room ${o.room_number}` : 'Counter Pickup')}</span>
                        </p>
                        {distanceStr && (
                          <p className="text-[11px] font-bold text-amber-400 flex items-center gap-1">
                            <span>🧭</span>
                            <span>{distanceStr} {isUrdu ? 'فاصلہ باقی ہے' : 'away'}</span>
                          </p>
                        )}
                      </div>

                      {/* Quick Contact Buttons */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {o.customer_phone && (
                          <>
                            <a
                              href={`tel:${o.customer_phone}`}
                              className="w-9 h-9 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white flex items-center justify-center text-sm border border-neutral-700 transition"
                              title="Call Customer"
                            >
                              📞
                            </a>
                            <a
                              href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                                `Assalam-o-Alaikum ${o.customer_name || ''}, I am your delivery rider bringing your order ${o.order_no || `#${o.id}`}.`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="w-9 h-9 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 flex items-center justify-center text-sm border border-emerald-500/30 transition"
                              title="WhatsApp"
                            >
                              💬
                            </a>
                          </>
                        )}
                        {/* Google Maps Navigation */}
                        <a
                          href={
                            o.delivery_lat && o.delivery_lng
                              ? `https://www.google.com/maps/dir/?api=1&destination=${o.delivery_lat},${o.delivery_lng}`
                              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  o.delivery_address || ''
                                )}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="w-9 h-9 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 flex items-center justify-center text-sm border border-blue-500/30 transition"
                          title="Open Google Maps Navigation"
                        >
                          🗺️
                        </a>
                      </div>
                    </div>

                    {/* Order Items Preview */}
                    <div className="bg-neutral-950/60 rounded-xl p-2.5 border border-neutral-800/80 text-xs space-y-1">
                      <div className="font-bold text-neutral-400 text-[11px] mb-1">
                        {isUrdu ? 'آرڈر اشیاء:' : 'Items to Deliver:'}
                      </div>
                      {(o.items || []).map((it, idx) => (
                        <div key={idx} className="flex justify-between items-center text-neutral-300">
                          <span>
                            <strong className="text-amber-400 font-mono">{it.qty}×</strong>{' '}
                            {it.product_name}
                          </span>
                          <span className="font-mono text-neutral-400">{fmtRs(it.line_total || (it.rate * it.qty))}</span>
                        </div>
                      ))}
                      {o.cooking_notes && (
                        <p className="text-[11px] text-amber-300 font-bold bg-amber-500/10 rounded px-2 py-1 mt-1 border border-amber-500/20">
                          ✎ {o.cooking_notes}
                        </p>
                      )}
                    </div>

                    {/* Cash & Delivery Amount */}
                    <div className="flex items-center justify-between pt-1">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-neutral-400 block">
                          {o.payment_method === 'cod'
                            ? (isUrdu ? 'کیش وصول کریں (COD):' : 'Collect Cash on Delivery:')
                            : (isUrdu ? 'ادائیگی ہو چکی:' : 'Already Paid:')}
                        </span>
                        <span className="text-lg font-black font-mono text-emerald-400">
                          {fmtRs(o.total_amount || 0)}
                        </span>
                      </div>

                      {/* Action Button */}
                      {!isDispatched ? (
                        <button
                          onClick={() => handleStartTrip(o)}
                          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs transition shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>🛵</span>
                          <span>{isUrdu ? 'روانہ ہوں' : 'Start Delivery'}</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmOrder(o)}
                          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-black text-xs transition shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>✅</span>
                          <span>{isUrdu ? 'ڈیلیور ہو گیا' : 'Delivered'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Completed Deliveries Tab */}
        {activeTab === 'completed' && (
          <div className="space-y-3">
            {completedOrders.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-8 text-center text-neutral-400 text-xs">
                {isUrdu ? 'آج ابھی تک کوئی آرڈر مکمل نہیں ہوا' : 'No orders completed today yet.'}
              </div>
            ) : (
              completedOrders.map((o) => (
                <div
                  key={o.id}
                  className="bg-neutral-900 border border-neutral-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white">{o.order_no || `#${o.id}`}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                        {isUrdu ? 'مکمل شدہ' : 'Delivered'}
                      </span>
                    </div>
                    <p className="text-neutral-400">{o.customer_name} · {o.delivery_address || 'Walk-in'}</p>
                    <p className="text-[10px] text-neutral-500 font-mono">
                      {new Date(o.created_at).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="font-mono font-bold text-emerald-400 text-sm block">
                      {fmtRs(o.total_amount || 0)}
                    </span>
                    <span className="text-[10px] text-neutral-500 uppercase font-bold">
                      {o.payment_method || 'Cash'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Cash Khata & Reconciliation Tab */}
        {activeTab === 'cash' && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-neutral-200">
              {isUrdu ? 'آج کا کیش بیلنس و حساب' : 'Today’s Cash In Hand'}
            </h3>

            <div className="bg-neutral-950 p-4 rounded-xl border border-neutral-800 text-center space-y-1">
              <span className="text-xs text-neutral-400 font-bold uppercase">
                {isUrdu ? 'ہاتھ میں موجود کل کیش (کیشئر کو جمع کرائیں):' : 'Total Cash to Deposit to Cashier:'}
              </span>
              <div className="text-3xl font-black font-mono text-emerald-400">
                {fmtRs(totalCashCollectedToday)}
              </div>
              <p className="text-[11px] text-neutral-500">
                {completedOrders.length} {isUrdu ? 'آرڈرز کی کل رقم' : 'orders total delivered'}
              </p>
            </div>

            <div className="text-xs text-neutral-400 space-y-2">
              <p>
                💡 {isUrdu
                  ? 'تمام نقد رقم دن کے اختتام پر ریسٹورنٹ یا ہوٹل کے کاؤنٹر کیشئر کے حوالے کر کے ڈے کلوز کروائیں۔'
                  : 'Hand over all collected Cash on Delivery amounts to the main cashier at shift close.'}
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Confirmation Modal */}
      {confirmOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 text-2xl flex items-center justify-center mx-auto">
              ✅
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-black text-white">
                {isUrdu ? 'کیا آرڈر ڈیلیور ہو گیا؟' : 'Confirm Order Delivery?'}
              </h3>
              <p className="text-xs text-neutral-400">
                {confirmOrder.order_no} · {confirmOrder.customer_name}
              </p>
            </div>

            <div className="bg-neutral-950 p-3 rounded-2xl border border-neutral-800 text-center">
              <span className="text-[11px] text-neutral-400 font-bold block">
                {isUrdu ? 'گاہک سے وصول شدہ رقم:' : 'Amount Collected:'}
              </span>
              <span className="text-2xl font-black font-mono text-emerald-400">
                {fmtRs(confirmOrder.total_amount || 0)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                disabled={delivering}
                onClick={() => setConfirmOrder(null)}
                className="py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs transition cursor-pointer"
              >
                {isUrdu ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                disabled={delivering}
                onClick={() => handleDeliver(confirmOrder)}
                className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-black text-xs transition shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                {delivering ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : isUrdu ? 'ہاں، ڈیلیور ہو گیا' : 'Yes, Delivered'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
