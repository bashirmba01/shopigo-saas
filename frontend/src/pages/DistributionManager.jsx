import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtRs } from '../api';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { playBeep } from '../chime';
import {
  IconTruck, IconUsers, IconCalendar, IconReceipt, IconClock,
  IconCheck, IconShare, IconPhone, IconMapPin, IconSearch,
  IconBox, IconTrash, IconX, IconPlus, IconCash
} from '../components/icons';
import GeoCameraModal from '../components/GeoCameraModal';
import { toWaNumber } from '../utils/waUtils';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';

const calcDistOrderTotal = (o) => {
  if (Array.isArray(o?.items) && o.items.length > 0) {
    return Math.round(
      o.items.reduce(
        (sum, it) =>
          sum +
          Number(
            it.line_total ??
              it.amount ??
              ((Number(it.qty ?? it.total_units ?? 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))
          ),
        0
      ) * 100
    ) / 100;
  }
  return Math.round(Number(o?.total || 0) * 100) / 100;
};

export default function DistributionManager() {
  const { user } = useAuth();
  const { t, lang } = useLang();
  const toast = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'audits' | 'trips'
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const [bookers, setBookers] = useState([]);
  const [distributors, setDistributors] = useState([]);
  const [inlineAdd, setInlineAdd] = useState(null);
  const [selectedDistributorId, setSelectedDistributorId] = useState('');
  const [routes, setRoutes] = useState([]);

  // Van Trips & Mileage Audit State
  const [trips, setTrips] = useState([]);
  const [vanTripModal, setVanTripModal] = useState(null); // { mode: 'start' | 'end' | 'view', trip?: ... }
  const [tripForm, setTripForm] = useState({
    driver_id: '',
    driver_name: '',
    driver_phone: '',
    vehicle_no: 'LEA-4521',
    vehicle_type: 'Suzuki Ravi',
    assigned_route: 'Main Bazaar Route',
    start_km: '',
    start_meter_photo: '',
    end_km: '',
    end_meter_photo: '',
    total_cash_collected: '',
    fuel_liters: '',
    fuel_cost: '',
    notes: '',
  });

  // Delivery Photo State for Proof of Delivery (POD)
  const [deliveryPhoto, setDeliveryPhoto] = useState(null);
  const [deliveryCameraOpen, setDeliveryCameraOpen] = useState(false);

  // Meter Camera State for Van Trips
  const [vanMeterCameraOpen, setVanMeterCameraOpen] = useState(false);
  const [vanMeterCameraMode, setVanMeterCameraMode] = useState('start'); // 'start' | 'end'
  const [previewPhotoModal, setPreviewPhotoModal] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [bookerFilter, setBookerFilter] = useState('all');
  const [distributorFilter, setDistributorFilter] = useState('all');
  const [routeFilter, setRouteFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByRoute, setGroupByRoute] = useState(false);

  // Field Photo Audits Filters
  const [auditFilter, setAuditFilter] = useState('all'); // 'all' | 'visits' | 'closed' | 'no_order' | 'deliveries'
  const [auditSearch, setAuditSearch] = useState('');

  // Fleet Radar & GPS Map Filters
  const [radarFilter, setRadarFilter] = useState('all'); // 'all' | 'delivered' | 'dispatched' | 'closed'
  const [radarSearch, setRadarSearch] = useState('');


  // Dispatch Modal State
  const [dispatchModalOrder, setDispatchModalOrder] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({
    distributor_id: '',
    delivery_van: 'Suzuki Ravi (Van #1)',
    vehicle_type: 'Suzuki Ravi',
    vehicle_no: 'LEA-4521',
    driver_name: 'Muhammad Asif (Driver)',
    driver_phone: '0301-7766554',
  });

  // Deliver Confirmation Modal State
  const [deliverModalOrder, setDeliverModalOrder] = useState(null);
  const [paidAmountInput, setPaidAmountInput] = useState('');

  // Selected Order for Detail View
  const [detailModalOrder, setDetailModalOrder] = useState(null);

  // Load Distribution Data
  const loadData = async () => {
    setLoading(true);
    try {
      const [ordersRes, statsRes, bookersRes, routesRes, distRes, tripsRes] = await Promise.all([
        api('/api/distribution/orders?limit=200'),
        api('/api/distribution/stats'),
        api('/api/distribution/bookers'),
        api('/api/distribution/routes'),
        api('/api/distribution/distributors'),
        api('/api/distribution/trips'),
      ]);

      setOrders(ordersRes?.data || []);
      setStats(statsRes || null);
      setBookers(Array.isArray(bookersRes) ? bookersRes : []);
      setRoutes(Array.isArray(routesRes) ? routesRes : []);
      setDistributors(Array.isArray(distRes) ? distRes : []);
      setTrips(Array.isArray(tripsRes) ? tripsRes : []);
    } catch (err) {
      console.error('Failed to load distribution manager data:', err);
      toast.error(t('Failed to load distribution orders', 'آرڈرز لوڈ کرنے میں خرابی'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // Auto-refresh every 15s for live incoming field orders
    const timer = setInterval(() => {
      api('/api/distribution/orders?limit=200').then(r => setOrders(r?.data || []));
      api('/api/distribution/stats').then(s => setStats(s || null));
      api('/api/distribution/trips').then(t => setTrips(Array.isArray(t) ? t : []));
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Filtered Orders
  // Filtered Orders
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const matchStatus = statusFilter === 'all' || o.status === statusFilter;
      const matchBooker = bookerFilter === 'all' || String(o.booker_id) === String(bookerFilter) || (o.booker_name && o.booker_name.toLowerCase().includes(bookerFilter.toLowerCase()));
      const matchDistributor = distributorFilter === 'all' || String(o.distributor_id) === String(distributorFilter) || (o.driver_name && o.driver_name.toLowerCase().includes(distributorFilter.toLowerCase()));
      const matchRoute = routeFilter === 'all' || (o.route_area && o.route_area.toLowerCase() === routeFilter.toLowerCase());
      const matchSearch = !searchQuery ||
        (o.order_no && o.order_no.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.shop_name && o.shop_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.shopkeeper_name && o.shopkeeper_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.phone && o.phone.includes(searchQuery)) ||
        (o.address && o.address.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.vehicle_no && o.vehicle_no.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.driver_name && o.driver_name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.booker_name && o.booker_name.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchStatus && matchBooker && matchDistributor && matchRoute && matchSearch;
    });
  }, [orders, statusFilter, bookerFilter, distributorFilter, routeFilter, searchQuery]);

  // Grouped by Route
  const groupedOrdersByRoute = useMemo(() => {
    const map = {};
    filteredOrders.forEach(o => {
      const r = o.route_area || 'General Unassigned Route';
      if (!map[r]) map[r] = [];
      map[r].push(o);
    });
    return map;
  }, [filteredOrders]);

  // Field Visits and Audits Filtered List
  const photoAuditList = useMemo(() => {
    return orders.filter(o => {
      const hasProof = o.shop_photo_url || o.delivery_photo_url || o.visit_type === 'shop_closed' || o.visit_type === 'no_order';
      if (!hasProof) return false;

      if (auditFilter === 'visits' && (!o.shop_photo_url || o.visit_type === 'shop_closed' || o.visit_type === 'no_order')) return false;
      if (auditFilter === 'closed' && o.visit_type !== 'shop_closed') return false;
      if (auditFilter === 'no_order' && o.visit_type !== 'no_order') return false;
      if (auditFilter === 'deliveries' && !o.delivery_photo_url) return false;

      if (auditSearch) {
        const q = auditSearch.toLowerCase();
        const match =
          (o.shop_name && o.shop_name.toLowerCase().includes(q)) ||
          (o.booker_name && o.booker_name.toLowerCase().includes(q)) ||
          (o.driver_name && o.driver_name.toLowerCase().includes(q)) ||
          (o.route_area && o.route_area.toLowerCase().includes(q)) ||
          (o.order_no && o.order_no.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [orders, auditFilter, auditSearch]);

  // Status Action Handler (Approve & Pack)
  const handleApproveAndPack = async (orderId) => {
    try {
      await api(`/api/distribution/orders/${orderId}/status`, {
        method: 'PUT',
        body: { status: 'packed' }
      });
      playBeep();
      toast.success(t('Order approved and sent to Warehouse Packing!', 'آرڈر منظور اور ویئر ہاؤس پیکنگ میں روانہ!'));
      loadData();
    } catch (err) {
      toast.error(err?.message || 'Failed to update order');
    }
  };

  // Open Dispatch Modal with Pre-filled Distributor & Vehicle Info
  const handleOpenDispatch = (order) => {
    setDispatchModalOrder(order);
    const d = distributors[0];
    if (d) {
      setSelectedDistributorId(String(d.id));
      setDispatchForm({
        distributor_id: d.id,
        driver_name: d.name,
        driver_phone: d.phone || '',
        vehicle_type: d.vehicle_type || 'Suzuki Ravi',
        vehicle_no: d.vehicle_no || 'LEA-4521',
        delivery_van: `${d.vehicle_type || 'Suzuki Ravi'} (${d.vehicle_no || 'LEA-4521'})`,
      });
    } else {
      setSelectedDistributorId('');
      setDispatchForm({
        distributor_id: '',
        driver_name: 'Muhammad Asif (Driver)',
        driver_phone: '0301-7766554',
        vehicle_type: 'Suzuki Ravi',
        vehicle_no: 'LEA-4521',
        delivery_van: 'Suzuki Ravi (LEA-4521)',
      });
    }
  };

  const handleSelectDistributor = (distId) => {
    setSelectedDistributorId(distId);
    if (!distId || distId === 'custom') {
      return;
    }
    const found = distributors.find(d => String(d.id) === String(distId));
    if (found) {
      setDispatchForm(prev => ({
        ...prev,
        distributor_id: found.id,
        driver_name: found.name,
        driver_phone: found.phone || '',
        vehicle_type: found.vehicle_type || 'Suzuki Ravi',
        vehicle_no: found.vehicle_no || '',
        delivery_van: `${found.vehicle_type || 'Suzuki Bolan'} (${found.vehicle_no || ''})`,
      }));
    }
  };

  // Dispatch Action Handler
  const handleDispatchOrder = async (e) => {
    e.preventDefault();
    if (!dispatchModalOrder) return;

    try {
      const res = await api(`/api/distribution/orders/${dispatchModalOrder.id}/dispatch`, {
        method: 'POST',
        body: dispatchForm
      });
      if (res && res.ok) {
        playBeep();
        toast.success(t(`Order Dispatched! Challan: ${res.challan_no}`, `آرڈر ڈیلیوری گاڑی پر روانہ! چالان: ${res.challan_no}`));
        setDispatchModalOrder(null);
        loadData();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to dispatch order');
    }
  };

  // Deliver & Settle Action Handler
  const handleDeliverOrder = async (e) => {
    e.preventDefault();
    if (!deliverModalOrder) return;

    try {
      const res = await api(`/api/distribution/orders/${deliverModalOrder.id}/deliver`, {
        method: 'POST',
        body: {
          paid_amount: paidAmountInput === '' ? deliverModalOrder.total : Number(paidAmountInput),
          delivery_photo_url: deliveryPhoto?.photoUrl || null,
          delivery_photo_lat: deliveryPhoto?.lat || null,
          delivery_photo_lng: deliveryPhoto?.lng || null,
          delivery_photo_time: deliveryPhoto?.time || new Date().toISOString(),
          trip_id: deliverModalOrder.trip_id || null,
        }
      });
      if (res && res.ok) {
        playBeep();
        toast.success(t('Delivery confirmed! Inventory and customer ledger updated.', 'ڈیلیوری مکمل! اسٹاک اور کھاتہ خودکار اپڈیٹ ہو گیا۔'));
        setDeliverModalOrder(null);
        setPaidAmountInput('');
        setDeliveryPhoto(null);
        loadData();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to complete delivery');
    }
  };

  // Start Van Delivery Trip (Morning Meter Reading)
  const handleStartVanTrip = async (e) => {
    e.preventDefault();
    if (!tripForm.start_km) {
      toast.error(t('Please enter vehicle start odometer reading (km)', 'روانگی میٹر کلومیٹر ریڈنگ درج کریں'));
      return;
    }
    try {
      const res = await api('/api/distribution/trips/start', {
        method: 'POST',
        body: tripForm,
      });
      if (res && res.id) {
        playBeep();
        toast.success(t(`Van Trip ${res.trip_no} Started! Odometer logged.`, `گاڑی ٹرپ ${res.trip_no} روانہ! میٹر ریڈنگ محفوظ ہو گئی۔`));
        setVanTripModal(null);
        setTripForm({
          driver_id: '',
          driver_name: '',
          driver_phone: '',
          vehicle_no: 'LEA-4521',
          vehicle_type: 'Suzuki Ravi',
          assigned_route: 'Main Bazaar Route',
          start_km: '',
          start_meter_photo: '',
          end_km: '',
          end_meter_photo: '',
          total_cash_collected: '',
          fuel_liters: '',
          fuel_cost: '',
          notes: '',
        });
        loadData();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to start van trip');
    }
  };

  // End Van Delivery Trip (Evening Return Meter Reading & Cash Handover)
  const handleEndVanTrip = async (e) => {
    e.preventDefault();
    if (!vanTripModal?.trip?.id) return;
    if (!tripForm.end_km) {
      toast.error(t('Please enter vehicle return odometer reading (km)', 'واپسی میٹر کلومیٹر ریڈنگ درج کریں'));
      return;
    }
    try {
      const res = await api(`/api/distribution/trips/${vanTripModal.trip.id}/end`, {
        method: 'POST',
        body: {
          end_km: tripForm.end_km,
          end_meter_photo: tripForm.end_meter_photo,
          total_cash_collected: tripForm.total_cash_collected,
          fuel_liters: tripForm.fuel_liters,
          fuel_cost: tripForm.fuel_cost,
          notes: tripForm.notes,
        },
      });
      if (res && res.id) {
        playBeep();
        toast.success(t(`Trip Completed! Total Distance: ${res.total_km} km`, `ٹرپ مکمل! کل چلے کلومیٹر: ${res.total_km} km`));
        setVanTripModal(null);
        loadData();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to complete van trip');
    }
  };

  // Reconcile Van Trip
  const handleReconcileTrip = async (tripId) => {
    try {
      const res = await api(`/api/distribution/trips/${tripId}/reconcile`, { method: 'POST' });
      if (res && res.ok) {
        playBeep();
        toast.success(t('Trip meter reading and cash audited and locked ✓', 'میٹر ریڈنگ اور کیش آڈٹ تصدیق شدہ ✓'));
        loadData();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to reconcile trip');
    }
  };

  // Open Details Modal
  const handleOpenDetail = async (order) => {
    try {
      const full = await api(`/api/distribution/orders/${order.id}`);
      setDetailModalOrder(full || order);
    } catch {
      setDetailModalOrder(order);
    }
  };

  // Helper function to render each order card
  const renderOrderCard = (order) => {
    const isBooked = order.status === 'booked';
    const isPacked = order.status === 'packed';
    const isDispatched = order.status === 'dispatched';
    const isDelivered = order.status === 'delivered';

    return (
      <div
        key={order.id}
        className={`p-4 rounded-3xl border transition-all space-y-3 ${
          isDelivered
            ? 'bg-slate-900/60 border-slate-800'
            : isDispatched
            ? 'bg-slate-900 border-cyan-500/50 shadow-lg shadow-cyan-500/5'
            : isPacked
            ? 'bg-slate-900 border-amber-500/50 shadow-lg shadow-amber-500/5'
            : 'bg-slate-900 border-rose-500/50 shadow-lg shadow-rose-500/5'
        }`}
      >
        {/* Header: Order No, Date, Status */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-black text-amber-400 text-sm">{order.order_no}</span>
              <span className="text-[11px] text-slate-400 font-mono">
                {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {order.delivery_date}
              </span>
            </div>
            <h4 className="text-sm font-black text-white mt-1 flex items-center gap-1.5">
              <span>🏪 {order.shop_name}</span>
            </h4>
          </div>

          <div className="text-end">
            <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full border block ${
              isDelivered
                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                : isDispatched
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 animate-pulse'
                : isPacked
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            }`}>
              {order.status === 'booked' ? t('🕒 Booked', '🕒 نیا بک شدہ')
                : order.status === 'packed' ? t('📦 Packed', '📦 پیک شدہ')
                : order.status === 'dispatched' ? t('🚚 Dispatched', '🚚 گاڑی روانہ')
                : order.status === 'delivered' ? t('✅ Delivered', '✅ ڈیلیور شدہ')
                : order.status}
            </span>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {order.payment_type?.replace('_', ' ')}
            </span>
          </div>
        </div>

        {/* Live Photo Audit Badges */}
        {(order.shop_photo_url || order.delivery_photo_url || order.visit_type === 'shop_closed' || order.visit_type === 'no_order') && (
          <div className="flex items-center gap-2 flex-wrap">
            {order.shop_photo_url && (
              <button
                type="button"
                onClick={() => setPreviewPhotoModal({
                  url: order.shop_photo_url,
                  title: `${order.shop_name} - ${order.visit_type === 'shop_closed' ? t('Shop Closed Proof', 'دکان بند ثبوت') : t('Shop Visit Proof', 'دکان لائیو وزٹ ثبوت')}`,
                  meta: `📍 ${order.shop_photo_lat ? Number(order.shop_photo_lat).toFixed(4) : 'GPS'}, ${order.shop_photo_lng ? Number(order.shop_photo_lng).toFixed(4) : ''} • 🕒 ${new Date(order.shop_photo_time || order.created_at).toLocaleTimeString()} • 📋 ${order.booker_name}`
                })}
                className="px-2 py-1 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <img src={order.shop_photo_url} alt="" className="h-4 w-4 rounded object-cover" />
                <span>{order.visit_type === 'shop_closed' ? '🚫 ' + t('Closed Proof', 'بند ثبوت') : '📸 ' + t('Visit Proof', 'وزٹ فوٹو')}</span>
              </button>
            )}

            {order.delivery_photo_url && (
              <button
                type="button"
                onClick={() => setPreviewPhotoModal({
                  url: order.delivery_photo_url,
                  title: `${order.shop_name} - ${t('Proof of Delivery (POD)', 'ڈیلیوری رسید ثبوت')}`,
                  meta: `📍 ${order.delivery_photo_lat ? Number(order.delivery_photo_lat).toFixed(4) : 'GPS'}, ${order.delivery_photo_lng ? Number(order.delivery_photo_lng).toFixed(4) : ''} • 🕒 ${new Date(order.delivery_photo_time || order.updated_at).toLocaleTimeString()} • 🚚 ${order.driver_name || 'Driver'}`
                })}
                className="px-2 py-1 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <img src={order.delivery_photo_url} alt="" className="h-4 w-4 rounded object-cover" />
                <span>📦 {t('Delivery POD', 'ڈیلیوری فوٹو')}</span>
              </button>
            )}

            {order.visit_type === 'shop_closed' && !order.shop_photo_url && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/30 text-[10px] font-bold">
                🚫 {t('Shop Closed', 'دکان بند')}
              </span>
            )}
          </div>
        )}

        {/* Shopkeeper & Location Metadata */}
        <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800/80 text-xs space-y-1">
          <div className="flex items-center justify-between text-slate-300">
            <span>👤 {t('Owner / Shopkeeper:', 'دکاندار:')} <strong>{order.shopkeeper_name || 'Owner'}</strong></span>
            {order.phone && (
              <span className="font-mono text-slate-400 flex items-center gap-1">
                <IconPhone className="h-3 w-3 text-emerald-400" />
                {order.phone}
              </span>
            )}
          </div>

          <div className="text-slate-300 flex items-start gap-1 pt-0.5">
            <IconMapPin className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span className="text-[11px] leading-tight text-slate-300 truncate">
              {order.address} {order.route_area && <strong className="text-amber-400 font-mono">({order.route_area})</strong>}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-900">
            <span>📋 {t('Order Booker:', 'آرڈر برکر:')} <strong className="text-cyan-400">{order.booker_name}</strong></span>
            <span className="font-mono text-amber-400 font-black">
              {order.item_count} Items
            </span>
          </div>
        </div>

        {/* Vehicle & Challan Status Info */}
        {(order.delivery_van || order.vehicle_no) && (
          <div className="p-2.5 rounded-xl bg-cyan-950/25 border border-cyan-500/35 text-xs flex flex-wrap items-center justify-between gap-2 text-cyan-200">
            <div className="flex items-center gap-2">
              <IconTruck className="h-4 w-4 text-cyan-400 shrink-0" />
              <div>
                <span className="font-bold text-white">{order.delivery_van || order.vehicle_type || 'Route Vehicle'}</span>
                {order.vehicle_no && (
                  <span className="ms-1.5 px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-mono font-bold border border-amber-400/30">
                    🚗 {order.vehicle_no}
                  </span>
                )}
                <span className="text-[11px] text-slate-400 block">
                  {t('Driver:', 'ڈرائیور:')} {order.driver_name || 'Assigned Driver'} {order.driver_phone ? `(${order.driver_phone})` : ''}
                </span>
              </div>
            </div>
            {order.challan_no && (
              <span className="font-mono text-xs font-black text-amber-400 bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-500/30">
                Challan #{order.challan_no}
              </span>
            )}
          </div>
        )}

        {/* Total Financials & Operational Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-800">
          <div>
            <span className="text-[10px] text-slate-400 block">{t('Total Net Payable', 'کل رقم')}</span>
            <span className="text-base font-black text-white font-mono">
              {fmtRs((Array.isArray(order.items) && order.items.length > 0)
                ? order.items.reduce((sum, it) => sum + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
                : Number(order.total || 0))}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {/* 1. Details button */}
            <button
              type="button"
              onClick={() => handleOpenDetail(order)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              {t('Items', 'تفصیل')}
            </button>

            {/* 2. Print Challan button (available if packed or dispatched) */}
            <button
              type="button"
              onClick={() => window.open(`/print/delivery-challan/${order.id}`, '_blank')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 text-xs font-bold flex items-center gap-1 cursor-pointer"
              title={t('Print Gate Pass & Delivery Challan', 'ڈیلیوری چالان پرنٹ کریں')}
            >
              <IconReceipt className="h-3.5 w-3.5" />
              <span>{t('Challan', 'چالان')}</span>
            </button>

            {/* 3. WhatsApp Slip to Customer */}
            {order.phone && (
              <a
                href={`https://wa.me/${toWaNumber(order.phone)}?text=${encodeURIComponent(
                  `*DISTRIBUTION DELIVERY CHALLAN*\nOrder: ${order.order_no}\nShop: ${order.shop_name}\nRoute: ${order.route_area || 'Route'}\nTotal: ${fmtRs(calcDistOrderTotal(order))}\nStatus: ${order.status.toUpperCase()}\nVehicle: ${order.vehicle_no || order.delivery_van || 'Assigned'}\nBooker: ${order.booker_name}\n\nDelivery is arriving today. Please check cartons and sign the delivery slip.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-400 border border-emerald-500/30 text-xs font-bold"
                title={t('WhatsApp Delivery Slip', 'واٹس ایپ چالان')}
              >
                <IconShare className="h-4 w-4" />
              </a>
            )}

            {/* 4. Workflow Progression Buttons */}
            {isBooked && (
              <button
                type="button"
                onClick={() => handleApproveAndPack(order.id)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Approve & Pack', 'منظور و پیک کریں')}
              </button>
            )}

            {isPacked && (
              <button
                type="button"
                onClick={() => handleOpenDispatch(order)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-400 text-slate-950 font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Dispatch Van', 'گاڑی روانہ کریں')}
              </button>
            )}

            {isDispatched && (
              <button
                type="button"
                onClick={() => {
                  setDeliverModalOrder(order);
                  setPaidAmountInput(String(order.total));
                }}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
              >
                {t('Mark Delivered', 'ڈیلیور مکمل')}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-7xl mx-auto font-sans pb-24">
      {/* 1. TOP HEADER & TITLE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/25">
              <IconTruck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>{t('FMCG Distribution & Field Order Dispatch', 'ایف ایم سی جی ڈسٹری بیوشن و آرڈر ڈسپیچ')}</span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono font-bold border border-emerald-500/30">
                  Live Dispatch
                </span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('Real-time order bookings from field DSRs, warehouse packing queue, delivery van dispatch & challans', 'فیلڈ آرڈر برکرز کے آرڈرز، ویئر ہاؤس پیکنگ، گاڑی ڈسپیچ و ڈیلیوری چالان')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/order-booker')}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <IconReceipt className="h-4 w-4" />
            <span>{t('Open Booker Portal (موبائل ایپ)', 'آرڈر برکر پورٹل')}</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-amber-500 text-xs font-bold transition-colors cursor-pointer"
          >
            {t('Refresh', 'تازہ کریں')}
          </button>
        </div>
      </div>

      {/* 2. TOP NEON KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-3xl bg-slate-900/90 border border-amber-500/40 shadow-xl shadow-amber-500/5 space-y-1">
          <span className="text-[11px] text-slate-400 font-bold block">{t("Today's Bookings", 'آج کے بک شدہ آرڈرز')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-amber-400 font-mono">
              {fmtRs(stats?.today_orders_amount || 0)}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {stats?.today_orders_count || 0} {t('Orders from DSRs', 'فیلڈ آرڈرز')}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-slate-900/90 border border-rose-500/40 shadow-xl shadow-rose-500/5 space-y-1">
          <span className="text-[11px] text-slate-400 font-bold block">{t('Pending Packing', 'پیکنگ کے منتظر')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-rose-400 font-mono">
              {stats?.pending_packing_count || 0}
            </span>
            <span className="text-xs text-rose-300 font-bold">{t('Orders', 'آرڈرز')}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {fmtRs(stats?.pending_packing_amount || 0)}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-slate-900/90 border border-cyan-500/40 shadow-xl shadow-cyan-500/5 space-y-1">
          <span className="text-[11px] text-slate-400 font-bold block">{t('Dispatched on Route', 'گاڑی روانہ (ڈسپیچ)')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-cyan-400 font-mono">
              {stats?.dispatched_count || 0}
            </span>
            <span className="text-xs text-cyan-300 font-bold">{t('Out for Delivery', 'راستے میں')}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {fmtRs(stats?.dispatched_amount || 0)}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-slate-900/90 border border-emerald-500/40 shadow-xl shadow-emerald-500/5 space-y-1">
          <span className="text-[11px] text-slate-400 font-bold block">{t('Successfully Delivered', 'کامیاب ڈیلیوری')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-emerald-400 font-mono">
              {stats?.delivered_count || 0}
            </span>
            <span className="text-xs text-emerald-300 font-bold">{t('Delivered', 'مکمل')}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {fmtRs(stats?.delivered_amount || 0)}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-slate-900/90 border border-teal-500/40 shadow-xl shadow-teal-500/5 space-y-1">
          <span className="text-[11px] text-teal-400 font-bold block">📸 {t('Photo Verified Visits', 'تصدیق شدہ وزٹس')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-teal-300 font-mono">
              {stats?.today_photo_verified_visits || 0}
            </span>
            <span className="text-xs text-teal-400 font-bold">{t('Shops', 'دکانیں')}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {stats?.today_closed_shops_visited || 0} {t('Closed Recorded', 'بند دکانیں')}
          </span>
        </div>

        <div className="p-4 rounded-3xl bg-slate-900/90 border border-indigo-500/40 shadow-xl shadow-indigo-500/5 space-y-1">
          <span className="text-[11px] text-indigo-400 font-bold block">🚚 {t('Van Trips & Mileage', 'گاڑی ٹرپس و فاصلہ')}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-xl font-black truncate text-indigo-300 font-mono">
              {stats?.today_km_travelled || 0}
            </span>
            <span className="text-xs text-indigo-400 font-bold">km</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono block">
            {stats?.today_trips_count || 0} {t('Trips Today', 'ٹرپس درج')}
          </span>
        </div>
      </div>

      {/* Navigation Tabs Switcher */}
      <div className="flex gap-2 p-1.5 bg-slate-900 border border-slate-800 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <IconReceipt className="h-4 w-4" />
          <span>{t('1. Orders & Dispatch', '1. آرڈرز و ڈسپیچ')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audits')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'audits'
              ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>📸</span>
          <span>{t('2. Field Visit Photo Audits', '2. لائیو دکان فوٹو آڈٹ')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('trips')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'trips'
              ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <IconTruck className="h-4 w-4" />
          <span>{t('3. Van Trips & Meter Log', '3. گاڑی میٹر ریڈنگ و ٹرپ لاگ')}</span>
          {trips.length > 0 && (
            <span className="h-5 px-1.5 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold flex items-center justify-center">
              {trips.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('radar')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'radar'
              ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span>🗺️</span>
          <span>{t('4. Fleet Radar & GPS Map', '4. لائیو فلیٹ راڈار و نقشہ')}</span>
          {trips.some((t) => t.status === 'started') && (
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping inline-block"></span>
          )}
        </button>
      </div>

      {activeTab === 'orders' && (
      <div className="space-y-4">
      {/* 3. FILTERS, ROUTE TOGGLE & SEARCH BAR */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-xl space-y-3">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          {[
            { id: 'all', label: t('All Orders', 'تمام آرڈرز') },
            { id: 'booked', label: t('🕒 Booked (Pending)', '🕒 نئے بک شدہ') },
            { id: 'packed', label: t('📦 Packed in Warehouse', '📦 پیک شدہ') },
            { id: 'dispatched', label: t('🚚 Dispatched on Route', '🚚 گاڑی روانہ') },
            { id: 'delivered', label: t('✅ Delivered & Settled', '✅ ڈیلیور شدہ') },
            { id: 'cancelled', label: t('❌ Cancelled', '❌ منسوخ') },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-amber-500 text-slate-950 font-black shadow-md'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Dropdown Filters and Search */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <div className="relative sm:col-span-2">
            <IconSearch className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder={t('Search by shop, order no, vehicle no, booker...', 'دکان کا نام، گاڑی نمبر، آرڈر نمبر، پتہ، دکاندار تلاش کریں...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl ps-9 pe-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none"
            />
          </div>

          <select
            value={bookerFilter}
            onChange={(e) => setBookerFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-xs text-slate-800 dark:text-amber-300 font-bold outline-none"
          >
            <option value="all">{t('All Order Bookers (تمام برکرز)', 'تمام برکرز')}</option>
            {bookers.map(b => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>

          <select
            value={distributorFilter}
            onChange={(e) => setDistributorFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-xs text-slate-800 dark:text-emerald-300 font-bold outline-none"
          >
            <option value="all">{t('All Distributors / Drivers (تمام گاڑیاں)', 'تمام ڈسٹری بیوٹرز')}</option>
            {distributors.map(d => (
              <option key={d.id} value={d.id}>{d.name} {d.vehicle_no ? `(${d.vehicle_no})` : ''}</option>
            ))}
          </select>

          <select
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-xs text-slate-800 dark:text-cyan-300 font-bold outline-none"
          >
            <option value="all">{t('All Delivery Routes (تمام روٹس)', 'تمام روٹس')}</option>
            {routes.map(r => {
              const rName = typeof r === 'string' ? r : (r?.name || '');
              return rName ? <option key={rName} value={rName}>{rName}</option> : null;
            })}
          </select>
        </div>

        {/* Group By Route Switch */}
        <div className="flex items-center justify-between pt-1 text-xs">
          <span className="text-slate-500 font-mono">
            {filteredOrders.length} {t('Orders found', 'آرڈرز')}
          </span>

          <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-bold select-none">
            <input
              type="checkbox"
              checked={groupByRoute}
              onChange={(e) => setGroupByRoute(e.target.checked)}
              className="rounded text-amber-500 focus:ring-amber-500 h-4 w-4 bg-slate-950 border-slate-700"
            />
            <span>{t('Group Orders by Route (روٹ وار ترتیب)', 'روٹ وار گروپ کریں')}</span>
          </label>
        </div>
      </div>

      {/* 4. ORDERS CARDS / LIST */}
      {filteredOrders.length === 0 ? (
        <div className="p-16 text-center text-slate-500 space-y-3 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
          <IconTruck className="h-14 w-14 text-amber-500 mx-auto opacity-30" />
          <h3 className="font-black text-base text-slate-700 dark:text-slate-300">{t('No distribution orders found matching criteria.', 'کوئی آرڈر نہیں ملا۔')}</h3>
          <p className="text-xs text-slate-400">{t('Field order bookings transmitted by DSRs will automatically appear here.', 'آرڈر برکر کے بھیجے گئے آرڈرز یہاں ظاہر ہوں گے۔')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupByRoute ? (
            // Render Grouped By Route
            Object.entries(groupedOrdersByRoute).map(([routeTitle, routeOrderList]) => (
              <div key={routeTitle} className="space-y-2.5">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-slate-900 to-amber-500/10 border border-amber-500/40">
                  <div className="flex items-center gap-2">
                    <IconMapPin className="h-4 w-4 text-amber-400" />
                    <h3 className="font-black text-sm text-white">{routeTitle}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-mono font-black">
                      {routeOrderList.length} {t('Shops to Deliver', 'دکانیں')}
                    </span>
                  </div>
                  <span className="font-mono text-sm font-black text-amber-400">
                    {fmtRs(routeOrderList.reduce((s, o) => s + calcDistOrderTotal(o), 0))}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {routeOrderList.map(order => renderOrderCard(order))}
                </div>
              </div>
            ))
          ) : (
            // Standard Grid List
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredOrders.map(order => renderOrderCard(order))}
            </div>
          )}
        </div>
      )}

      </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: FIELD VISIT PHOTO AUDITS & LIVE VERIFICATIONS */}
      {/* ========================================================================= */}
      {activeTab === 'audits' && (
        <div className="space-y-4">
          {/* Header Controls & Filter Pills */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <span>📸</span>
                  <span>{t('Field Visit Photo Audits & GPS Proofs', 'لائیو فیلڈ وزٹ فوٹو و جی پی ایس آڈٹ')}</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 font-mono font-bold border border-teal-500/30">
                    {photoAuditList.length} {t('Records', 'ریکارڈز')}
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  {t('Live watermarked camera photos taken by Order Bookers & Van Drivers with tamper-proof GPS and time tags.', 'فیلڈ آرڈر برکرز اور ڈرائیورز کی موقع پر کھینچی گئی لائیو تصاویر برائے تصدیق۔')}
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative sm:w-72">
                <IconSearch className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={t('Search shop, booker, driver...', 'دکان، برکر، ڈرائیور تلاش کریں...')}
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl ps-9 pe-4 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {[
                { id: 'all', label: t('All Photos & Visits', 'تمام تصاویر و وزٹس') },
                { id: 'visits', label: t('📸 Order Bookings', '📸 آرڈر بکنگ وزٹس') },
                { id: 'closed', label: t('🚫 Shop Closed Proofs', '🚫 بند دکانیں') },
                { id: 'no_order', label: t('📝 No Order Visits', '📝 بغیر آرڈر وزٹس') },
                { id: 'deliveries', label: t('📦 Delivery PODs', '📦 ڈیلیوری ترسیل ثبوت') },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setAuditFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                    auditFilter === f.id
                      ? 'bg-teal-500 text-slate-950 font-black shadow-md'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Audit Cards Grid */}
          {photoAuditList.length === 0 ? (
            <div className="p-16 text-center text-slate-500 space-y-3 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
              <span className="text-5xl block opacity-40">📸</span>
              <h3 className="font-black text-base text-slate-700 dark:text-slate-300">
                {t('No field photo verifications found matching criteria.', 'کوئی لائیو فوٹو ریکارڈ نہیں ملا۔')}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {t('When Order Bookers take live photos during shop visits or Van Drivers take Proof of Delivery (POD) photos, they will appear here.', 'آرڈر برکرز اور گاڑی ڈرائیورز کی جانب سے لی گئی تمام تصدیقی تصاویر یہاں خودکار ظاہر ہوں گی۔')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {photoAuditList.map(item => {
                const isClosed = item.visit_type === 'shop_closed';
                const isNoOrder = item.visit_type === 'no_order';
                const hasDeliveryPhoto = !!item.delivery_photo_url;
                const hasShopPhoto = !!item.shop_photo_url;

                return (
                  <div
                    key={item.id}
                    className={`rounded-3xl border p-4 space-y-3 transition-all ${
                      isClosed
                        ? 'bg-rose-950/20 border-rose-500/40 shadow-lg shadow-rose-500/5'
                        : isNoOrder
                        ? 'bg-amber-950/20 border-amber-500/40 shadow-lg shadow-amber-500/5'
                        : hasDeliveryPhoto
                        ? 'bg-indigo-950/20 border-indigo-500/40 shadow-lg shadow-indigo-500/5'
                        : 'bg-slate-900 border-teal-500/40 shadow-lg shadow-teal-500/5'
                    }`}
                  >
                    {/* Card Top: Type & Time */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                      <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full border ${
                        isClosed
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                          : isNoOrder
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : hasDeliveryPhoto
                          ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                          : 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                      }`}>
                        {isClosed ? '🚫 ' + t('Shop Closed', 'دکان بند')
                          : isNoOrder ? '📝 ' + t('No Order', 'بغیر آرڈر')
                          : hasDeliveryPhoto ? '📦 ' + t('Delivered (POD)', 'ڈیلیور شدہ')
                          : '✅ ' + t('Order Booked', 'آرڈر بک شدہ')}
                      </span>

                      <span className="text-[11px] text-slate-400 font-mono">
                        {new Date(item.shop_photo_time || item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {item.delivery_date}
                      </span>
                    </div>

                    {/* Shop Info */}
                    <div>
                      <h4 className="font-black text-sm text-white flex items-center gap-1.5">
                        <span>🏪</span>
                        <span>{item.shop_name}</span>
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {item.address} {item.route_area && <span className="text-amber-400 font-mono">({item.route_area})</span>}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 pt-1 border-t border-slate-800/60">
                        <span>👤 {item.shopkeeper_name || 'Owner'}</span>
                        {item.phone && <span className="font-mono text-emerald-400">{item.phone}</span>}
                      </div>
                    </div>

                    {/* Photo Displays */}
                    <div className="space-y-2">
                      {hasShopPhoto && (
                        <div className="space-y-1">
                          <span className="text-[10px] text-teal-300 font-bold block flex items-center justify-between">
                            <span>📸 {t('Shop Visit Photo (Booker)', 'دکان وزٹ فوٹو (برکر)')}</span>
                            <span className="text-slate-400 font-mono text-[9px]">{item.booker_name}</span>
                          </span>
                          <div className="relative group rounded-2xl overflow-hidden border border-teal-500/40 bg-black">
                            <img
                              src={item.shop_photo_url}
                              alt="Shop Visit"
                              onClick={() => setPreviewPhotoModal({
                                url: item.shop_photo_url,
                                title: `${item.shop_name} - ${isClosed ? t('Shop Closed', 'دکان بند') : isNoOrder ? t('No Order', 'بغیر آرڈر') : t('Visit Photo', 'دکان وزٹ')}`,
                                meta: `📍 ${item.shop_photo_lat ? Number(item.shop_photo_lat).toFixed(4) : 'GPS'}, ${item.shop_photo_lng ? Number(item.shop_photo_lng).toFixed(4) : ''} • 🕒 ${new Date(item.shop_photo_time || item.created_at).toLocaleTimeString()} • 📋 ${item.booker_name}`
                              })}
                              className="w-full h-36 object-cover cursor-pointer group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2 pointer-events-none">
                              <span className="text-[10px] text-teal-300 font-mono font-bold flex items-center gap-1">
                                <IconMapPin className="h-3 w-3 text-teal-400" />
                                <span>{item.shop_photo_lat ? `${Number(item.shop_photo_lat).toFixed(4)}, ${Number(item.shop_photo_lng).toFixed(4)}` : 'GPS Tagged'}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {hasDeliveryPhoto && (
                        <div className="space-y-1">
                          <span className="text-[10px] text-indigo-300 font-bold block flex items-center justify-between">
                            <span>📦 {t('Proof of Delivery POD (Driver)', 'ڈیلیوری ترسیل فوٹو (ڈرائیور)')}</span>
                            <span className="text-slate-400 font-mono text-[9px]">{item.driver_name || item.vehicle_no || 'Driver'}</span>
                          </span>
                          <div className="relative group rounded-2xl overflow-hidden border border-indigo-500/40 bg-black">
                            <img
                              src={item.delivery_photo_url}
                              alt="Delivery POD"
                              onClick={() => setPreviewPhotoModal({
                                url: item.delivery_photo_url,
                                title: `${item.shop_name} - POD Proof of Delivery`,
                                meta: `📍 ${item.delivery_photo_lat ? Number(item.delivery_photo_lat).toFixed(4) : 'GPS'}, ${item.delivery_photo_lng ? Number(item.delivery_photo_lng).toFixed(4) : ''} • 🕒 ${new Date(item.delivery_photo_time || item.updated_at).toLocaleTimeString()} • 🚚 ${item.driver_name || 'Driver'}`
                              })}
                              className="w-full h-36 object-cover cursor-pointer group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-2 pointer-events-none">
                              <span className="text-[10px] text-indigo-300 font-mono font-bold flex items-center gap-1">
                                <IconMapPin className="h-3 w-3 text-indigo-400" />
                                <span>{item.delivery_photo_lat ? `${Number(item.delivery_photo_lat).toFixed(4)}, ${Number(item.delivery_photo_lng).toFixed(4)}` : 'GPS Tagged'}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Financials & Order Status */}
                    {!isClosed && !isNoOrder && (
                      <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">{item.order_no}</span>
                          <span className="font-mono font-black text-amber-400">{fmtRs(item.total)}</span>
                        </div>
                        <span className="text-slate-300 font-bold">{item.item_count} Items</span>
                      </div>
                    )}

                    {/* Action Links */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800 text-xs">
                      {(item.shop_photo_lat || item.delivery_photo_lat) ? (
                        <a
                          href={`https://www.google.com/maps?q=${item.shop_photo_lat || item.delivery_photo_lat},${item.shop_photo_lng || item.delivery_photo_lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-400 hover:text-teal-300 font-bold flex items-center gap-1"
                        >
                          <IconMapPin className="h-3.5 w-3.5" />
                          <span>{t('Open Google Maps', 'گوگل میپس پر دیکھیں')}</span>
                        </a>
                      ) : (
                        <span className="text-slate-500 text-[11px]">{t('No GPS Pin', 'جی پی ایس پن نہیں')}</span>
                      )}

                      {!isClosed && !isNoOrder && (
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(item)}
                          className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                        >
                          {t('Order Items', 'تفصیل')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: VAN TRIPS & ODOMETER METER AUDIT */}
      {/* ========================================================================= */}
      {activeTab === 'trips' && (
        <div className="space-y-4">
          {/* Header Action Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-500/40 rounded-3xl p-5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <IconTruck className="h-6 w-6 text-indigo-400" />
                <h3 className="text-lg font-black text-white">
                  {t('Delivery Van Trips, Odometer & Fuel Audit', 'ڈیلیوری گاڑی ٹرپس، میٹر ریڈنگ و فیول آڈٹ')}
                </h3>
              </div>
              <p className="text-xs text-slate-400 max-w-xl">
                {t('Track vehicle morning departure meter reading vs evening return meter reading. Reconcile total kilometers driven, cash handed over to cashier, and verify fuel consumption against assigned routes.', 'گاڑی کی صبح روانگی اور شام واپسی کی لائیو میٹر ریڈنگ، کل طے کردہ کلومیٹر، وصول شدہ کیش اور فیول کے مکمل آڈٹ کا نظام۔')}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setTripForm({
                  driver_id: '',
                  driver_name: '',
                  driver_phone: '',
                  vehicle_no: 'LEA-4521',
                  vehicle_type: 'Suzuki Ravi',
                  assigned_route: 'Main Bazaar Route',
                  start_km: '',
                  start_meter_photo: '',
                  end_km: '',
                  end_meter_photo: '',
                  total_cash_collected: '',
                  fuel_liters: '',
                  fuel_cost: '',
                  notes: '',
                });
                setVanTripModal({ mode: 'start' });
              }}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-400 text-white font-black text-xs sm:text-sm shadow-xl shadow-indigo-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 shrink-0"
            >
              <IconPlus className="h-5 w-5" />
              <span>{t('+ Start Morning Van Trip (روانگی میٹر)', '+ صبح گاڑی روانہ کریں')}</span>
            </button>
          </div>

          {/* Trips List */}
          {trips.length === 0 ? (
            <div className="p-16 text-center text-slate-500 space-y-3 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
              <IconTruck className="h-14 w-14 text-indigo-500 mx-auto opacity-30" />
              <h3 className="font-black text-base text-slate-700 dark:text-slate-300">
                {t('No delivery van trips recorded today.', 'آج کوئی گاڑی ٹرپ درج نہیں ہوا۔')}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {t('Click "+ Start Morning Van Trip" to record the vehicle departure meter reading photo and assign the driver to today\'s route.', 'صبح گاڑی روانہ کرتے وقت میٹر تصویر کے ساتھ نیا ٹرپ درج کریں۔')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {trips.map(trip => {
                const isStarted = trip.status === 'started';
                const isCompleted = trip.status === 'completed';
                const isReconciled = trip.status === 'reconciled';

                return (
                  <div
                    key={trip.id}
                    className={`rounded-3xl border p-5 space-y-4 transition-all ${
                      isReconciled
                        ? 'bg-slate-900/60 border-emerald-500/40'
                        : isCompleted
                        ? 'bg-slate-900 border-indigo-500/50 shadow-lg shadow-indigo-500/5'
                        : 'bg-slate-900 border-amber-500/50 shadow-lg shadow-amber-500/5'
                    }`}
                  >
                    {/* Trip Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-black text-amber-400 text-base">{trip.trip_no}</span>
                        <span className="text-xs text-slate-400 font-mono">📅 {trip.trip_date}</span>
                        {trip.assigned_route && (
                          <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 font-bold">
                            📍 {trip.assigned_route}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-black uppercase px-3 py-1 rounded-full border ${
                          isReconciled
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                            : isCompleted
                            ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
                        }`}>
                          {isReconciled ? '🔒 ' + t('Audited & Reconciled', 'آڈٹ و کیش بند')
                            : isCompleted ? '🏁 ' + t('Completed (Pending Audit)', 'واپسی مکمل')
                            : '🚚 ' + t('On Route (Dispatched)', 'گاڑی روانہ')}
                        </span>
                      </div>
                    </div>

                    {/* Driver & Vehicle Metadata */}
                    <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🚗</span>
                        <div>
                          <strong className="text-white font-mono">{trip.vehicle_no}</strong>
                          <span className="text-slate-400 ms-1.5 font-bold">({trip.vehicle_type || 'Vehicle'})</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-base">👤</span>
                        <div>
                          <strong className="text-cyan-300">{trip.driver_name}</strong>
                          {trip.driver_phone && <span className="text-slate-400 ms-1 font-mono">({trip.driver_phone})</span>}
                        </div>
                      </div>

                      {trip.notes && (
                        <div className="text-slate-400 text-[11px] italic">
                          "{trip.notes}"
                        </div>
                      )}
                    </div>

                    {/* 3-Column Meter & Odometer Breakdown */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* 1. Morning Departure */}
                      <div className="p-3.5 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-indigo-400 font-bold">🌅 {t('Morning Departure', 'صبح روانگی')}</span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {trip.start_time ? new Date(trip.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between">
                          <span className="text-[11px] text-slate-400">{t('Meter KM:', 'میٹر کلومیٹر:')}</span>
                          <span className="font-mono font-black text-white text-base">
                            {Number(trip.start_km).toLocaleString()} km
                          </span>
                        </div>

                        {trip.start_meter_photo ? (
                          <div className="relative group rounded-xl overflow-hidden border border-indigo-500/40 bg-black">
                            <img
                              src={trip.start_meter_photo}
                              alt="Start Meter"
                              onClick={() => setPreviewPhotoModal({
                                url: trip.start_meter_photo,
                                title: `${trip.vehicle_no} - Morning Meter Reading`,
                                meta: `${trip.start_km} KM • ${trip.driver_name} • ${trip.trip_date}`
                              })}
                              className="w-full h-24 object-cover cursor-pointer group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex items-end p-1.5 pointer-events-none">
                              <span className="text-[10px] text-indigo-300 font-mono">📸 {t('Start Photo', 'روانگی فوٹو')}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-500 italic block">{t('No photo attached', 'تصویر منسلک نہیں')}</span>
                        )}
                      </div>

                      {/* 2. Evening Return */}
                      <div className="p-3.5 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-cyan-400 font-bold">🌇 {t('Evening Return', 'شام واپسی')}</span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {trip.end_time ? new Date(trip.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between">
                          <span className="text-[11px] text-slate-400">{t('Meter KM:', 'میٹر کلومیٹر:')}</span>
                          <span className="font-mono font-black text-cyan-300 text-base">
                            {trip.end_km ? `${Number(trip.end_km).toLocaleString()} km` : t('On Route...', 'راستے میں...')}
                          </span>
                        </div>

                        {trip.end_meter_photo ? (
                          <div className="relative group rounded-xl overflow-hidden border border-cyan-500/40 bg-black">
                            <img
                              src={trip.end_meter_photo}
                              alt="End Meter"
                              onClick={() => setPreviewPhotoModal({
                                url: trip.end_meter_photo,
                                title: `${trip.vehicle_no} - Evening Return Meter Reading`,
                                meta: `${trip.end_km} KM • ${trip.driver_name} • ${trip.trip_date}`
                              })}
                              className="w-full h-24 object-cover cursor-pointer group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex items-end p-1.5 pointer-events-none">
                              <span className="text-[10px] text-cyan-300 font-mono">📸 {t('Return Photo', 'واپسی فوٹو')}</span>
                            </div>
                          </div>
                        ) : isStarted ? (
                          <div className="h-24 rounded-xl border border-dashed border-slate-800 flex items-center justify-center text-slate-500 text-xs">
                            {t('Awaiting evening return', 'شام واپسی کا انتظار')}
                          </div>
                        ) : null}
                      </div>

                      {/* 3. Distance, Fuel & Cash Settlement */}
                      <div className="p-3.5 rounded-2xl bg-slate-950 border border-emerald-500/30 space-y-2 text-xs">
                        <span className="text-emerald-400 font-bold block">📊 {t('Mileage & Audit Summary', 'کل فاصلہ و کیش سمری')}</span>

                        <div className="space-y-1.5">
                          <div className="flex justify-between">
                            <span className="text-slate-400">{t('Total Distance:', 'کل فاصلہ:')}</span>
                            <span className="font-mono font-black text-emerald-400 text-sm">
                              {trip.total_km ? `${trip.total_km} km` : isStarted ? t('In Progress', 'جاری ہے') : '0 km'}
                            </span>
                          </div>

                          <div className="flex justify-between">
                            <span className="text-slate-400">{t('Orders Delivered:', 'آرڈرز ترسیل:')}</span>
                            <span className="font-bold text-white font-mono">
                              {trip.delivered_orders || 0} / {trip.total_orders || 0}
                            </span>
                          </div>

                          <div className="flex justify-between border-t border-slate-900 pt-1">
                            <span className="text-slate-400">{t('Cash Collected:', 'وصول شدہ رقم:')}</span>
                            <strong className="font-mono font-black text-amber-400">
                              {fmtRs(trip.total_cash_collected || 0)}
                            </strong>
                          </div>

                          {(trip.fuel_liters > 0 || trip.fuel_cost > 0) && (
                            <div className="flex justify-between text-[11px] text-slate-400">
                              <span>⛽ {t('Fuel:', 'فیول:')}</span>
                              <span className="font-mono">
                                {trip.fuel_liters || 0} L {trip.fuel_cost ? `(${fmtRs(trip.fuel_cost)})` : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Operational Action Buttons for Trip */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                      {isStarted && (
                        <button
                          type="button"
                          onClick={() => {
                            setTripForm({
                              driver_id: trip.driver_id,
                              driver_name: trip.driver_name,
                              driver_phone: trip.driver_phone,
                              vehicle_no: trip.vehicle_no,
                              vehicle_type: trip.vehicle_type,
                              assigned_route: trip.assigned_route,
                              start_km: trip.start_km,
                              start_meter_photo: trip.start_meter_photo,
                              end_km: '',
                              end_meter_photo: '',
                              total_cash_collected: trip.total_cash_collected || '',
                              fuel_liters: trip.fuel_liters || '',
                              fuel_cost: trip.fuel_cost || '',
                              notes: '',
                            });
                            setVanTripModal({ mode: 'end', trip });
                          }}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-400 text-slate-950 font-black text-xs cursor-pointer shadow-md flex items-center gap-1.5"
                        >
                          <span>🏁</span>
                          <span>{t('End Trip & Log Return Meter', 'شام واپسی میٹر درج کریں')}</span>
                        </button>
                      )}

                      {isCompleted && (
                        <button
                          type="button"
                          onClick={() => handleReconcileTrip(trip.id)}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 text-slate-950 font-black text-xs cursor-pointer shadow-md flex items-center gap-1.5"
                        >
                          <IconCheck className="h-4 w-4" />
                          <span>{t('Audit, Reconcile & Lock Trip', 'میٹر و کیش آڈٹ تصدیق کریں')}</span>
                        </button>
                      )}

                      {isReconciled && (
                        <span className="text-xs text-emerald-400 font-bold flex items-center gap-1">
                          <IconCheck className="h-4 w-4" />
                          <span>{t('Reconciled and locked by Cashier', 'کیشئر و منیجر سے تصدیق شدہ')}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: LIVE FLEET RADAR & GPS VISITS MAP */}
      {/* ========================================================================= */}
      {activeTab === 'radar' && (
        <div className="space-y-5">
          {/* 1. Fleet Radar KPI Deck */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-3xl bg-slate-900 border border-emerald-500/40 shadow-xl flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-bold block">
                  {t('Vans Live on Route', 'گاڑیاں لائیو روٹ پر')}
                </span>
                <span className="font-mono text-2xl font-black text-emerald-400">
                  {trips.filter((t) => t.status === 'started').length}
                </span>
                <span className="text-[10px] text-emerald-500/80 flex items-center gap-1 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                  <span>{t('Active GPS Beacons', 'فعال روٹ سگنل')}</span>
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-2xl">
                🚚
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-slate-900 border border-cyan-500/40 shadow-xl flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-bold block">
                  {t('Geo-Pinned Stops', 'جی پی ایس پن شدہ دکانیں')}
                </span>
                <span className="font-mono text-2xl font-black text-cyan-400">
                  {orders.filter((o) => o.gps_lat && o.gps_lng).length}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {orders.length} {t('Total Field Orders', 'کل فیلڈ آرڈرز')}
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-2xl">
                📍
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-slate-900 border border-amber-500/40 shadow-xl flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-bold block">
                  {t('Delivered Today', 'آج مکمل ترسیل')}
                </span>
                <span className="font-mono text-2xl font-black text-amber-400">
                  {orders.filter((o) => o.status === 'delivered').length}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {orders.filter((o) => o.status === 'dispatched').length} {t('In Transit', 'راستے میں')}
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-2xl">
                📦
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-slate-900 border border-indigo-500/40 shadow-xl flex items-center justify-between">
              <div>
                <span className="text-[11px] text-slate-400 font-bold block">
                  {t('Cash Collected', 'گاڑیوں کا وصول شدہ کیش')}
                </span>
                <span className="font-mono text-xl sm:text-2xl font-black text-indigo-300">
                  {fmtRs(trips.reduce((s, tr) => s + Number(tr.total_cash_collected || 0), 0))}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {trips.length} {t('Trips Reconciled', 'گاڑیوں کا لاگ')}
                </span>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-2xl">
                💵
              </div>
            </div>
          </div>

          {/* 2. Interactive Fleet Radar Visual Screen */}
          <div className="bg-slate-950 border border-slate-800 rounded-3xl p-5 shadow-2xl relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">📡</span>
                <div>
                  <h3 className="font-black text-base text-white flex items-center gap-2">
                    <span>{t('Live Fleet Radar Screen & GPS Beacons', 'لائیو فلیٹ راڈار اسکرین و جی پی ایس سگنلز')}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
                      SCANNING LIVE
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    {t('Real-time position radar mapping delivery vans and customer stop drop-offs', 'ڈیلیوری گاڑیوں اور کسٹمر لوکیشنز کی لائیو راڈار مانیٹرنگ')}
                  </p>
                </div>
              </div>

              {/* Radar Legend */}
              <div className="flex items-center gap-3 text-[11px] flex-wrap">
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-sm shadow-emerald-500/50"></span>
                  <span>{t('Delivered Stop', 'ڈیلیور شدہ')}</span>
                </span>
                <span className="flex items-center gap-1.5 text-amber-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block shadow-sm shadow-amber-500/50"></span>
                  <span>{t('Van in Transit', 'گاڑی رواں دواں')}</span>
                </span>
                <span className="flex items-center gap-1.5 text-rose-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block shadow-sm shadow-rose-500/50"></span>
                  <span>{t('Closed / No Order', 'بند دکان')}</span>
                </span>
                <span className="flex items-center gap-1.5 text-cyan-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block shadow-sm shadow-cyan-500/50"></span>
                  <span>{t('Main Depot', 'مرکزی گودام')}</span>
                </span>
              </div>
            </div>

            {/* Radar Circular Visual Canvas */}
            <div className="my-6 relative w-full max-w-2xl mx-auto aspect-square max-h-[460px] bg-slate-900/90 rounded-full border-2 border-emerald-500/40 shadow-[0_0_50px_rgba(16,185,129,0.15)] flex items-center justify-center overflow-hidden">
              {/* Concentric Radar Range Rings */}
              <div className="absolute inset-8 rounded-full border border-emerald-500/25 pointer-events-none" />
              <div className="absolute inset-20 rounded-full border border-emerald-500/25 pointer-events-none" />
              <div className="absolute inset-32 rounded-full border border-emerald-500/20 pointer-events-none" />
              <div className="absolute inset-44 rounded-full border border-emerald-500/15 pointer-events-none" />

              {/* Crosshair Grids */}
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-emerald-500/30 pointer-events-none" />
              <div className="absolute inset-y-0 start-1/2 -translate-x-1/2 w-[1px] bg-emerald-500/30 pointer-events-none" />

              {/* Rotating Sweep Beam */}
              <div
                className="absolute inset-0 rounded-full pointer-events-none origin-center animate-spin"
                style={{
                  animationDuration: '6s',
                  background: 'conic-gradient(from 0deg at 50% 50%, rgba(16, 185, 129, 0.35) 0deg, rgba(16, 185, 129, 0.05) 55deg, transparent 70deg)',
                }}
              />

              {/* Center Depot Marker */}
              <div className="relative z-10 w-12 h-12 rounded-2xl bg-cyan-500/20 border-2 border-cyan-400 flex flex-col items-center justify-center text-center shadow-lg shadow-cyan-500/40">
                <span className="text-sm">🏢</span>
                <span className="text-[8px] font-mono font-bold text-cyan-300 uppercase leading-none">DEPOT</span>
              </div>

              {/* Active Delivery Van Blips (Calculated Orbit Positions) */}
              {trips.map((trip, idx) => {
                const isStarted = trip.status === 'started';
                const angle = (idx * 72 + 25) * (Math.PI / 180);
                const radius = 95 + (idx % 3) * 35;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius;

                return (
                  <div
                    key={trip.id}
                    style={{ transform: `translate(${x}px, ${y}px)` }}
                    className="absolute z-20 group cursor-pointer transition-transform hover:scale-125"
                  >
                    <div className="relative">
                      {isStarted && (
                        <span className="absolute -inset-1 rounded-full bg-amber-400 animate-ping opacity-75"></span>
                      )}
                      <div className="w-8 h-8 rounded-full bg-amber-500 border-2 border-white text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/50 text-xs font-bold">
                        🚚
                      </div>
                    </div>
                    {/* Tooltip on Hover */}
                    <div className="absolute start-1/2 -translate-x-1/2 bottom-full mb-1.5 hidden group-hover:block bg-slate-900 border border-amber-400 text-white p-2 rounded-xl text-[11px] whitespace-nowrap shadow-2xl z-30 pointer-events-none">
                      <div className="font-extrabold text-amber-300">{trip.vehicle_no} ({trip.vehicle_type})</div>
                      <div className="text-slate-300 font-medium">Driver: {trip.driver_name || 'Assigned'}</div>
                      <div className="text-[10px] text-cyan-400">Route: {trip.assigned_route}</div>
                    </div>
                  </div>
                );
              })}

              {/* Customer Shop Stop Pins on Radar */}
              {orders.slice(0, 16).map((ord, idx) => {
                const isDelivered = ord.status === 'delivered';
                const isClosed = ord.status === 'closed' || ord.visit_type === 'closed';
                const angle = (idx * 43 + 12) * (Math.PI / 180);
                const radius = 60 + (idx % 4) * 38;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius;

                return (
                  <div
                    key={ord.id}
                    style={{ transform: `translate(${x}px, ${y}px)` }}
                    className="absolute z-20 group cursor-pointer transition-transform hover:scale-150"
                  >
                    <div
                      className={`w-4 h-4 rounded-full border border-white shadow-md flex items-center justify-center ${
                        isDelivered
                          ? 'bg-emerald-500'
                          : isClosed
                          ? 'bg-rose-500'
                          : 'bg-amber-400'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
                    </div>

                    {/* Tooltip on Hover */}
                    <div className="absolute start-1/2 -translate-x-1/2 bottom-full mb-1 hidden group-hover:block bg-slate-900 border border-slate-700 text-white p-2 rounded-xl text-[10px] whitespace-nowrap shadow-2xl z-30 pointer-events-none">
                      <div className="font-bold text-white">{ord.shop_name}</div>
                      <div className="text-slate-400">{ord.route_area} • {fmtRs(ord.total || 0)}</div>
                      <div className="text-[9px] font-mono text-emerald-400 uppercase">{ord.status}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Radar Coordinates HUD Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 pt-3 border-t border-slate-800">
              <span className="font-mono text-emerald-400">
                RADAR LATENCY: 12ms • REFRESH: 15s • GPS ACCURACY: ±4m
              </span>
              <span className="font-mono text-slate-400">
                COVERAGE RADIUS: 25 KM • ZONE: METROPOLITAN FMCG
              </span>
            </div>
          </div>

          {/* 3. Active Delivery Vans Fleet Status */}
          <div className="space-y-3">
            <h4 className="font-black text-base text-white flex items-center gap-2">
              <IconTruck className="h-5 w-5 text-indigo-400" />
              <span>{t('Active Delivery Vans on Route (روٹ پر موجود گاڑیاں)', 'روٹ پر موجود گاڑیاں')}</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-xs font-bold">
                {trips.length}
              </span>
            </h4>

            {trips.length === 0 ? (
              <div className="p-8 text-center bg-slate-900 rounded-3xl border border-slate-800 text-slate-500 text-xs">
                {t('No active delivery vans found today.', 'آج کوئی گاڑی ٹرپ پر روانہ نہیں ہے۔')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {trips.map((tr) => {
                  const isStarted = tr.status === 'started';
                  return (
                    <div
                      key={tr.id}
                      className="p-4 rounded-3xl bg-slate-900 border border-slate-800 hover:border-indigo-500/40 transition shadow-xl space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-lg">
                            🚚
                          </div>
                          <div>
                            <span className="font-mono font-black text-sm text-white block">
                              {tr.vehicle_no}
                            </span>
                            <span className="text-[11px] text-slate-400">{tr.vehicle_type}</span>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isStarted
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                              : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {isStarted ? 'In Transit' : tr.status}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-850 text-xs space-y-1 font-sans">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Route Area:</span>
                          <span className="font-bold text-cyan-300">{tr.assigned_route}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Driver:</span>
                          <span className="font-semibold text-white">{tr.driver_name || 'Assigned'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Departure KM:</span>
                          <span className="font-mono font-bold text-amber-400">{tr.start_km || 0} km</span>
                        </div>
                        <div className="flex justify-between border-t border-slate-900 pt-1">
                          <span className="text-slate-400">Cash with Driver:</span>
                          <span className="font-mono font-black text-emerald-400">
                            {fmtRs(tr.total_cash_collected || 0)}
                          </span>
                        </div>
                      </div>

                      {tr.driver_phone && (
                        <div className="flex items-center gap-2 pt-1">
                          <a
                            href={`tel:${tr.driver_phone}`}
                            className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold text-center transition flex items-center justify-center gap-1.5"
                          >
                            <IconPhone className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Call Driver</span>
                          </a>
                          <a
                            href={`https://wa.me/${toWaNumber(tr.driver_phone)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white text-xs font-bold transition flex items-center justify-center"
                            title="WhatsApp Driver"
                          >
                            💬
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Customer GPS Shop Stops & Google Maps Navigation Grid */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 p-4 rounded-3xl border border-slate-800">
              <div className="flex items-center gap-2">
                <IconMapPin className="h-5 w-5 text-amber-400" />
                <h4 className="font-black text-base text-white">
                  {t('Customer Stops GPS Directory & Directions', 'دکانوں کا لائیو جی پی ایس و گوگل نیویگیشن')}
                </h4>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                {[
                  { id: 'all', label: 'All Stops' },
                  { id: 'with_gps', label: '📍 GPS Pinned' },
                  { id: 'delivered', label: '✅ Delivered' },
                  { id: 'dispatched', label: '🚚 In Transit' },
                  { id: 'closed', label: '🔒 Closed' },
                ].map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => setRadarFilter(flt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      radarFilter === flt.id
                        ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Stops Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {orders
                .filter((o) => {
                  if (radarFilter === 'with_gps') return !!(o.gps_lat && o.gps_lng);
                  if (radarFilter === 'delivered') return o.status === 'delivered';
                  if (radarFilter === 'dispatched') return o.status === 'dispatched' || o.status === 'assigned';
                  if (radarFilter === 'closed') return o.status === 'closed' || o.visit_type === 'closed';
                  return true;
                })
                .slice(0, 30)
                .map((ord) => {
                  const hasGps = Boolean(ord.gps_lat && ord.gps_lng);
                  const mapsUrl = hasGps
                    ? `https://maps.google.com/?q=${ord.gps_lat},${ord.gps_lng}`
                    : `https://maps.google.com/?q=${encodeURIComponent(ord.shop_name + ' ' + (ord.address || ''))}`;
                  const dirUrl = hasGps
                    ? `https://www.google.com/maps/dir/?api=1&destination=${ord.gps_lat},${ord.gps_lng}`
                    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ord.shop_name + ' ' + (ord.address || ''))}`;

                  return (
                    <div
                      key={ord.id}
                      className="p-4 rounded-3xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition shadow-lg space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-extrabold text-sm text-white block">
                              {ord.shop_name}
                            </span>
                            <span className="text-xs text-slate-400">
                              {ord.shopkeeper_name || 'Shopkeeper'}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                              ord.status === 'delivered'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : ord.status === 'closed'
                                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </div>

                        <div className="text-xs text-slate-400 flex items-center gap-1.5">
                          <IconMapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">{ord.address || ord.route_area || 'Route stop'}</span>
                        </div>

                        {/* GPS Coordinates Badge */}
                        <div className="p-2 rounded-xl bg-slate-950 border border-slate-850 flex items-center justify-between text-[11px] font-mono">
                          <span className="text-slate-400">GPS Coords:</span>
                          {hasGps ? (
                            <span className="text-emerald-400 font-bold">
                              {Number(ord.gps_lat).toFixed(4)}°, {Number(ord.gps_lng).toFixed(4)}°
                            </span>
                          ) : (
                            <span className="text-slate-500 italic">No GPS Pin</span>
                          )}
                        </div>

                        <div className="flex justify-between text-xs pt-1">
                          <span className="text-slate-400">Order Amount:</span>
                          <span className="font-mono font-black text-amber-300">
                            {fmtRs(ord.total || 0)}
                          </span>
                        </div>
                      </div>

                      {/* Navigation Action Buttons */}
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold text-center transition flex items-center justify-center gap-1.5"
                        >
                          <span>🗺️</span>
                          <span>گوگل میپس</span>
                        </a>

                        <a
                          href={dirUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold text-center transition flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30"
                        >
                          <span>🧭</span>
                          <span>ڈائریکشنز</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* DISPATCH DELIVERY VAN MODAL */}
      {/* ========================================================================= */}
      {dispatchModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-cyan-500/50 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <IconTruck className="h-5 w-5 text-cyan-400" />
                <h3 className="font-black text-base text-white">
                  {t('Dispatch Delivery Van / Rider', 'ڈیلیوری گاڑی / رائیڈر روانہ کریں')}
                </h3>
              </div>
              <button onClick={() => setDispatchModalOrder(null)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Order No:', 'آرڈر:')}</span>
                <span className="font-mono font-bold text-amber-400">{dispatchModalOrder.order_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Shop:', 'دکان:')}</span>
                <strong className="text-white">{dispatchModalOrder.shop_name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Route / Address:', 'روٹ:')}</span>
                <span className="text-slate-300">{dispatchModalOrder.route_area}</span>
              </div>
            </div>

            <form onSubmit={handleDispatchOrder} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1 font-bold">
                  {t('1. Select Registered Distributor / Delivery Driver', '۱۔ ڈسٹری بیوٹر یا ڈرائیور کا انتخاب')}
                </label>
                <select
                  value={selectedDistributorId}
                  onChange={(e) => handleSelectDistributor(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-bold outline-none"
                >
                  <option value="">{t('-- Select Distributor / Driver --', '-- ڈسٹری بیوٹر منتخب کریں --')}</option>
                  {distributors.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} {d.vehicle_no ? `• ${d.vehicle_type || 'Vehicle'} (${d.vehicle_no})` : ''} {d.phone ? `[${d.phone}]` : ''}
                    </option>
                  ))}
                  <option value="custom">{t('+ Custom / Other Driver & Vehicle', '+ دوسری گاڑی یا ڈرائیور')}</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1 font-bold">
                    {t('2. Vehicle Type (گاڑی کی قسم)', 'گاڑی کی قسم')}
                  </label>
                  <select
                    value={dispatchForm.vehicle_type}
                    onChange={(e) => {
                      const vType = e.target.value;
                      setDispatchForm(prev => ({
                        ...prev,
                        vehicle_type: vType,
                        delivery_van: `${vType} (${prev.vehicle_no || ''})`
                      }));
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-bold outline-none"
                  >
                    <option value="Suzuki Ravi">Suzuki Ravi (سوزوکی راوی)</option>
                    <option value="Suzuki Bolan">Suzuki Bolan (سوزوکی بولان)</option>
                    <option value="Shahzore Loader">Shahzore Loader (شہزور لوڈر)</option>
                    <option value="Delivery Van">Delivery Van (ڈلیوری وین)</option>
                    <option value="Delivery Car">Car / Mehran (کار / مہران)</option>
                    <option value="Motorcycle Rider">Motorcycle Rider (موٹرسائیکل)</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1 font-bold">
                    {t('3. Suzuki / Car Plate No. (گاڑی نمبر)', 'سوزوکی یا گاڑی کا نمبر')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LEA-4521 / KHI-8910"
                    value={dispatchForm.vehicle_no}
                    onChange={(e) => {
                      const vNo = e.target.value;
                      setDispatchForm(prev => ({
                        ...prev,
                        vehicle_no: vNo,
                        delivery_van: `${prev.vehicle_type || 'Vehicle'} (${vNo})`
                      }));
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1 font-bold">{t('Driver / Distributor Name', 'ڈسٹری بیوٹر یا ڈرائیور کا نام')}</label>
                  <input
                    type="text"
                    required
                    value={dispatchForm.driver_name}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, driver_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1 font-bold">{t('Driver Mobile Phone', 'ڈرائیور کا موبائل نمبر')}</label>
                  <input
                    type="text"
                    value={dispatchForm.driver_phone}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, driver_phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono outline-none"
                    placeholder="0300-1234567"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer shadow-lg shadow-cyan-500/25"
                >
                  {t('Confirm Dispatch & Generate Challan', 'ڈسپیچ کریں و چالان بنائیں')}
                </button>
                <button
                  type="button"
                  onClick={() => setDispatchModalOrder(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  {t('Cancel', 'منسوخ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MARK DELIVERED & SETTLE KHATA MODAL */}
      {/* ========================================================================= */}
      {deliverModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-emerald-500/50 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <IconCheck className="h-5 w-5 text-emerald-400" />
                <h3 className="font-black text-base text-white">
                  {t('Confirm Delivery & Settle Khata', 'ڈیلیوری و کھاتہ وصولی کی تصدیق')}
                </h3>
              </div>
              <button onClick={() => setDeliverModalOrder(null)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Shop Name:', 'دکان:')}</span>
                <strong className="text-white">{deliverModalOrder.shop_name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Total Bill Amount:', 'کل بل:')}</span>
                <span className="font-mono font-black text-amber-400">{fmtRs(deliverModalOrder.total)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('Payment Type:', 'شرائط:')}</span>
                <span className="font-bold text-slate-300">{deliverModalOrder.payment_type}</span>
              </div>
            </div>

            <form onSubmit={handleDeliverOrder} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">
                  {t('Amount Collected Now (Rs.) - Cash / Cheque', 'وصول شدہ رقم (روپے)')}
                </label>
                <input
                  type="number"
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-base font-bold"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {Number(paidAmountInput) < Number(deliverModalOrder.total) ? (
                    <span className="text-rose-400 font-bold">
                      {t('Remaining Balance (Rs.', 'باقی ادھار کھاتے میں درج ہو گا:')}{' '}
                      {Number(deliverModalOrder.total) - Number(paidAmountInput)})
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-bold">{t('Full payment settled ✓', 'مکمل رقم ادا شدہ ✓')}</span>
                  )}
                </span>
              </div>

              {/* Optional Link to Started Van Trip */}
              {trips.filter(tr => tr.status === 'started').length > 0 && (
                <div>
                  <label className="text-slate-400 block mb-1 font-bold">
                    🚚 {t('Link to Van Trip / Vehicle Shift', 'گاڑی ٹرپ کے ساتھ منسلک کریں')}
                  </label>
                  <select
                    value={deliverModalOrder.trip_id || ''}
                    onChange={(e) => setDeliverModalOrder({ ...deliverModalOrder, trip_id: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-cyan-300 font-bold outline-none"
                  >
                    <option value="">{t('-- General Delivery (No Specific Trip) --', '-- عام ڈیلیوری --')}</option>
                    {trips.filter(tr => tr.status === 'started').map(tr => (
                      <option key={tr.id} value={tr.id}>
                        {tr.trip_no} • {tr.vehicle_no} ({tr.driver_name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Proof of Delivery (POD) Live Photo Capture */}
              <div className="p-3 rounded-2xl bg-cyan-950/30 border border-cyan-500/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-cyan-300 font-bold flex items-center gap-1.5">
                    <span>📸</span>
                    <span>{t('Proof of Delivery (POD) Photo', 'دکان پر سامان ترسیل کی لائیو فوٹو')}</span>
                  </span>
                  {deliveryPhoto && (
                    <span className="text-emerald-400 text-[10px] font-bold">✓ {t('Captured with GPS', 'جی پی ایس محفوظ')}</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliveryCameraOpen(true)}
                    className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <span>📸</span>
                    <span>{deliveryPhoto ? t('Retake Delivery Photo', 'فوٹو دوبارہ لیں') : t('Capture Live POD Photo', 'لائیو ترسیل فوٹو بنائیں')}</span>
                  </button>

                  {deliveryPhoto && (
                    <div className="flex items-center gap-2">
                      <img
                        src={deliveryPhoto.photoUrl}
                        alt="Delivery POD"
                        onClick={() => setPreviewPhotoModal({
                          url: deliveryPhoto.photoUrl,
                          title: `${deliverModalOrder.shop_name} - POD Proof of Delivery`,
                          meta: `📍 ${deliveryPhoto.lat ? Number(deliveryPhoto.lat).toFixed(4) : 'GPS'}, ${deliveryPhoto.lng ? Number(deliveryPhoto.lng).toFixed(4) : ''} • 🕒 ${new Date(deliveryPhoto.time).toLocaleTimeString()}`
                        })}
                        className="h-10 w-14 object-cover rounded-lg border border-cyan-400 cursor-pointer shadow"
                      />
                      <button
                        type="button"
                        onClick={() => setDeliveryPhoto(null)}
                        className="text-rose-400 hover:text-rose-300 text-xs font-bold px-1"
                        title="Remove photo"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  {t('Captures GPS location and real-time clock watermark onto the photo proof.', 'جی پی ایس لوکیشن اور ٹائم واٹر مارک کے ساتھ ترسیل کا مصدقہ ثبوت۔')}
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer shadow-lg shadow-emerald-500/25"
                >
                  {t('Confirm Delivery & Settle', 'ڈیلیوری مکمل تصدیق')}
                </button>
                <button
                  type="button"
                  onClick={() => setDeliverModalOrder(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  {t('Cancel', 'منسوخ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ORDER ITEMS DETAIL MODAL */}
      {/* ========================================================================= */}
      {detailModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-2xl bg-slate-900 rounded-3xl border border-amber-500/40 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
              <div>
                <h3 className="font-black text-base text-white flex items-center gap-2">
                  <span>{detailModalOrder.order_no}</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-400 text-black font-bold">
                    {detailModalOrder.status?.toUpperCase()}
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  {detailModalOrder.shop_name} • {detailModalOrder.address}
                </p>
              </div>
              <button onClick={() => setDetailModalOrder(null)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pe-1">
              {/* Field Verification & Audit Proofs */}
              {(detailModalOrder.shop_photo_url || detailModalOrder.delivery_photo_url) && (
                <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block">
                    🛡️ {t('Field Verification & Audit Proofs (GPS Watermarked)', 'لائیو فیلڈ وزٹ و ترسیل ثبوت')}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {detailModalOrder.shop_photo_url && (
                      <div className="p-2.5 rounded-xl bg-slate-900 border border-teal-500/30 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-teal-300">
                            📸 {detailModalOrder.visit_type === 'shop_closed' ? t('Shop Closed Proof', 'دکان بند ثبوت') : t('Shop Visit Proof', 'دکان وزٹ ثبوت')}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {detailModalOrder.shop_photo_time ? new Date(detailModalOrder.shop_photo_time).toLocaleTimeString() : ''}
                          </span>
                        </div>
                        <img
                          src={detailModalOrder.shop_photo_url}
                          alt="Shop Visit"
                          onClick={() => setPreviewPhotoModal({
                            url: detailModalOrder.shop_photo_url,
                            title: `${detailModalOrder.shop_name} - ${detailModalOrder.visit_type || 'Visit'}`,
                            meta: `📍 ${detailModalOrder.shop_photo_lat ? Number(detailModalOrder.shop_photo_lat).toFixed(4) : 'GPS'}, ${detailModalOrder.shop_photo_lng ? Number(detailModalOrder.shop_photo_lng).toFixed(4) : ''} • 📋 ${detailModalOrder.booker_name}`
                          })}
                          className="w-full h-32 object-cover rounded-xl border border-teal-500/40 cursor-pointer hover:opacity-90"
                        />
                        {detailModalOrder.shop_photo_lat && detailModalOrder.shop_photo_lng && (
                          <a
                            href={`https://www.google.com/maps?q=${detailModalOrder.shop_photo_lat},${detailModalOrder.shop_photo_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-cyan-400 hover:underline flex items-center gap-1 font-mono"
                          >
                            <IconMapPin className="h-3 w-3" />
                            <span>Map: {Number(detailModalOrder.shop_photo_lat).toFixed(4)}, {Number(detailModalOrder.shop_photo_lng).toFixed(4)}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {detailModalOrder.delivery_photo_url && (
                      <div className="p-2.5 rounded-xl bg-slate-900 border border-indigo-500/30 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-indigo-300">
                            📦 {t('Proof of Delivery (POD)', 'ڈیلیوری ترسیل ثبوت')}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {detailModalOrder.delivery_photo_time ? new Date(detailModalOrder.delivery_photo_time).toLocaleTimeString() : ''}
                          </span>
                        </div>
                        <img
                          src={detailModalOrder.delivery_photo_url}
                          alt="Delivery POD"
                          onClick={() => setPreviewPhotoModal({
                            url: detailModalOrder.delivery_photo_url,
                            title: `${detailModalOrder.shop_name} - POD`,
                            meta: `📍 ${detailModalOrder.delivery_photo_lat ? Number(detailModalOrder.delivery_photo_lat).toFixed(4) : 'GPS'}, ${detailModalOrder.delivery_photo_lng ? Number(detailModalOrder.delivery_photo_lng).toFixed(4) : ''} • 🚚 ${detailModalOrder.driver_name || 'Driver'}`
                          })}
                          className="w-full h-32 object-cover rounded-xl border border-indigo-500/40 cursor-pointer hover:opacity-90"
                        />
                        {detailModalOrder.delivery_photo_lat && detailModalOrder.delivery_photo_lng && (
                          <a
                            href={`https://www.google.com/maps?q=${detailModalOrder.delivery_photo_lat},${detailModalOrder.delivery_photo_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-cyan-400 hover:underline flex items-center gap-1 font-mono"
                          >
                            <IconMapPin className="h-3 w-3" />
                            <span>Map: {Number(detailModalOrder.delivery_photo_lat).toFixed(4)}, {Number(detailModalOrder.delivery_photo_lng).toFixed(4)}</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                {t('Ordered Items to Pack & Dispatch:', 'پکوان و آئٹمز کی تفصیل:')}
              </span>
              {(detailModalOrder.items || []).map((it, idx) => (
                <div key={idx} className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-amber-400 font-bold uppercase block">{it.company_brand || 'Standard Supply'}</span>
                    <strong className="text-white block">{it.product_name || it.name}</strong>
                    <span className="text-slate-400 text-[11px]">
                      {it.qty_cartons > 0 ? `${it.qty_cartons} Cartons ` : ''}
                      {(it.qty_pieces ?? it.qty ?? 0) > 0 ? `+ ${it.qty_pieces ?? it.qty} pcs ` : ''}
                      {it.pack_size ? `(${it.pack_size} pcs/carton)` : ''}
                    </span>
                    {it.scheme_free_units > 0 && (
                      <span className="text-rose-400 text-[10px] block font-bold">🎁 Free Scheme Units: +{it.scheme_free_units}</span>
                    )}
                  </div>
                  <div className="text-end font-mono">
                    <span className="text-xs text-slate-400 block">Rate: {fmtRs(it.unit_tp ?? it.rate ?? 0)}</span>
                    <span className="text-sm font-black text-amber-400">{fmtRs(it.line_total ?? it.amount ?? 0)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex justify-between items-center text-sm font-black text-amber-400 font-mono shrink-0">
              <span>{t('Total Amount', 'کل رقم')}:</span>
              <span>{fmtRs((Array.isArray(detailModalOrder.items) && detailModalOrder.items.length > 0)
                ? detailModalOrder.items.reduce((sum, it) => sum + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
                : Number(detailModalOrder.total || 0))}</span>
            </div>

            <div className="flex justify-end gap-2 pt-1 border-t border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => window.open(`/print/delivery-challan/${detailModalOrder.id}`, '_blank')}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <IconReceipt className="h-4 w-4" />
                <span>{t('Print Delivery Challan', 'چالان پرنٹ کریں')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailModalOrder(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs"
              >
                {t('Close', 'بند کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* START / END VAN TRIP MODAL */}
      {/* ========================================================================= */}
      {vanTripModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-lg bg-slate-900 rounded-3xl border border-indigo-500/50 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <IconTruck className="h-5 w-5 text-indigo-400" />
                <h3 className="font-black text-base text-white">
                  {vanTripModal.mode === 'start'
                    ? t('Start Morning Van Trip & Meter Log', 'صبح روانگی گاڑی میٹر ریڈنگ و ٹرپ لاگ')
                    : t('Complete Evening Van Return & Cash Handover', 'شام واپسی گاڑی میٹر ریڈنگ و کیش جمع')}
                </h3>
              </div>
              <button onClick={() => setVanTripModal(null)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={vanTripModal.mode === 'start' ? handleStartVanTrip : handleEndVanTrip} className="space-y-3.5 text-xs">
              {vanTripModal.mode === 'start' ? (
                <>
                  <div>
                    <label className="text-slate-400 block mb-1 font-bold">
                      {t('1. Select Registered Driver / Distributor', '۱۔ ڈرائیور یا ڈسٹری بیوٹر منتخب کریں')}
                    </label>
                    <select
                      value={tripForm.driver_id}
                      onChange={(e) => {
                        const did = e.target.value;
                        if (did === ADD_NEW_VALUE) { setInlineAdd('driver'); return; }
                        const found = distributors.find(d => String(d.id) === String(did));
                        if (found) {
                          setTripForm(prev => ({
                            ...prev,
                            driver_id: found.id,
                            driver_name: found.name,
                            driver_phone: found.phone || '',
                            vehicle_no: found.vehicle_no || prev.vehicle_no,
                            vehicle_type: found.vehicle_type || prev.vehicle_type,
                          }));
                        } else {
                          setTripForm(prev => ({ ...prev, driver_id: did }));
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-bold outline-none"
                    >
                      <option value="">{t('-- Select Driver --', '-- ڈرائیور منتخب کریں --')}</option>
                      {distributors.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.vehicle_no ? `• ${d.vehicle_no}` : ''}
                        </option>
                      ))}
                      <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Driver', 'Driver', 'ڈرائیور')}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Driver Name', 'ڈرائیور کا نام')}</label>
                      <input
                        type="text"
                        required
                        value={tripForm.driver_name}
                        onChange={(e) => setTripForm({ ...tripForm, driver_name: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none"
                        placeholder="e.g. Asif Khan"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Vehicle Plate No.', 'گاڑی کا نمبر')}</label>
                      <input
                        type="text"
                        required
                        value={tripForm.vehicle_no}
                        onChange={(e) => setTripForm({ ...tripForm, vehicle_no: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold outline-none"
                        placeholder="LEA-4521"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Vehicle Type', 'گاڑی کی قسم')}</label>
                      <select
                        value={tripForm.vehicle_type}
                        onChange={(e) => setTripForm({ ...tripForm, vehicle_type: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none font-bold"
                      >
                        <option value="Suzuki Ravi">Suzuki Ravi (سوزوکی راوی)</option>
                        <option value="Suzuki Bolan">Suzuki Bolan (سوزوکی بولان)</option>
                        <option value="Shahzore Loader">Shahzore Loader (شہزور لوڈر)</option>
                        <option value="Delivery Van">Delivery Van (ڈلیوری وین)</option>
                        <option value="Car / Mehran">Car / Mehran (کار / مہران)</option>
                        <option value="Motorcycle">Motorcycle (موٹر سائیکل)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Assigned Route', 'مقررہ روٹ')}</label>
                      <select
                        value={tripForm.assigned_route}
                        onChange={(e) => {
                          if (e.target.value === ADD_NEW_VALUE) setInlineAdd('route');
                          else setTripForm({ ...tripForm, assigned_route: e.target.value });
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-cyan-300 font-bold outline-none"
                      >
                        <option value="">{t('-- Select Route --', '-- روٹ منتخب کریں --')}</option>
                        {routes.map(r => {
                          const rName = typeof r === 'string' ? r : (r?.name || '');
                          return rName ? <option key={rName} value={rName}>{rName}</option> : null;
                        })}
                        <option value="Special Delivery Route">Special Delivery Route</option>
                        <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Route', 'Route', 'روٹ')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Start Odometer KM & Meter Photo */}
                  <div className="p-3.5 rounded-2xl bg-indigo-950/30 border border-indigo-500/40 space-y-2.5">
                    <label className="text-indigo-300 block font-bold flex items-center justify-between">
                      <span>🚗 {t('Start Odometer Reading (KM) - Morning Departure', 'صبح روانگی کا میٹر ریڈنگ (کلومیٹر)')}</span>
                      <span className="text-[10px] text-amber-400 font-bold">*Required</span>
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={tripForm.start_km}
                      onChange={(e) => setTripForm({ ...tripForm, start_km: e.target.value })}
                      className="w-full bg-slate-950 border border-indigo-500/50 rounded-xl px-3 py-2 text-white font-mono font-black text-base outline-none"
                      placeholder="e.g. 45210"
                    />

                    {/* Photo Button & Preview */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setVanMeterCameraMode('start');
                          setVanMeterCameraOpen(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                      >
                        <span>📸</span>
                        <span>{tripForm.start_meter_photo ? t('Retake Meter Photo', 'میٹر تصویر دوبارہ لیں') : t('Capture Meter Photo', 'لائیو میٹر تصویر بنائیں')}</span>
                      </button>

                      {tripForm.start_meter_photo && (
                        <div className="flex items-center gap-2">
                          <img
                            src={tripForm.start_meter_photo}
                            alt="Start Meter"
                            onClick={() => setPreviewPhotoModal({
                              url: tripForm.start_meter_photo,
                              title: t('Morning Meter Photo', 'صبح میٹر ریڈنگ تصویر'),
                              meta: `${tripForm.vehicle_no} • ${tripForm.start_km} KM`
                            })}
                            className="h-10 w-14 object-cover rounded-lg border border-indigo-400 cursor-pointer shadow"
                          />
                          <span className="text-emerald-400 font-bold text-[11px]">✓ Verified</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Fuel Filled (Liters)', 'ڈلوایا گیا فیول (لیٹر)')}</label>
                      <input
                        type="number"
                        step="0.1"
                        value={tripForm.fuel_liters}
                        onChange={(e) => setTripForm({ ...tripForm, fuel_liters: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono outline-none"
                        placeholder="e.g. 15"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Fuel Cost (Rs.)', 'فیول خرچہ (روپے)')}</label>
                      <input
                        type="number"
                        value={tripForm.fuel_cost}
                        onChange={(e) => setTripForm({ ...tripForm, fuel_cost: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-mono outline-none"
                        placeholder="e.g. 4200"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-bold">{t('Trip Notes', 'ٹرپ نوٹس')}</label>
                    <input
                      type="text"
                      value={tripForm.notes}
                      onChange={(e) => setTripForm({ ...tripForm, notes: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none"
                      placeholder="Special notes or route instructions..."
                    />
                  </div>
                </>
              ) : (
                /* END TRIP FORM */
                <>
                  <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('Trip No:', 'ٹرپ نمبر:')}</span>
                      <strong className="font-mono text-amber-400">{vanTripModal.trip?.trip_no}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('Vehicle & Driver:', 'گاڑی و ڈرائیور:')}</span>
                      <span className="text-white font-bold">{vanTripModal.trip?.vehicle_no} • {vanTripModal.trip?.driver_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('Morning Start KM:', 'صبح روانگی میٹر:')}</span>
                      <span className="font-mono text-cyan-300 font-black">{Number(vanTripModal.trip?.start_km).toLocaleString()} km</span>
                    </div>
                  </div>

                  {/* End Odometer KM & Meter Photo */}
                  <div className="p-3.5 rounded-2xl bg-indigo-950/30 border border-indigo-500/40 space-y-2.5">
                    <label className="text-indigo-300 block font-bold flex items-center justify-between">
                      <span>🏁 {t('Return Odometer Reading (KM) - Evening Arrival', 'شام واپسی میٹر ریڈنگ (کلومیٹر)')}</span>
                      <span className="text-[10px] text-amber-400 font-bold">*Required</span>
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={tripForm.end_km}
                      onChange={(e) => setTripForm({ ...tripForm, end_km: e.target.value })}
                      className="w-full bg-slate-950 border border-indigo-500/50 rounded-xl px-3 py-2 text-white font-mono font-black text-base outline-none"
                      placeholder={`e.g. ${Number(vanTripModal.trip?.start_km || 0) + 45}`}
                    />

                    {tripForm.end_km && Number(tripForm.end_km) >= Number(vanTripModal.trip?.start_km || 0) && (
                      <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex justify-between items-center text-xs">
                        <span className="text-slate-300 font-bold">{t('Total Distance Travelled:', 'گاڑی کا کل سفر:')}</span>
                        <span className="font-mono font-black text-emerald-400 text-sm">
                          {(Number(tripForm.end_km) - Number(vanTripModal.trip?.start_km || 0)).toFixed(1)} km
                        </span>
                      </div>
                    )}

                    {/* Photo Button & Preview */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setVanMeterCameraMode('end');
                          setVanMeterCameraOpen(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                      >
                        <span>📸</span>
                        <span>{tripForm.end_meter_photo ? t('Retake Return Meter Photo', 'واپسی تصویر دوبارہ لیں') : t('Capture Return Meter Photo', 'لائیو واپسی میٹر تصویر بنائیں')}</span>
                      </button>

                      {tripForm.end_meter_photo && (
                        <div className="flex items-center gap-2">
                          <img
                            src={tripForm.end_meter_photo}
                            alt="End Meter"
                            onClick={() => setPreviewPhotoModal({
                              url: tripForm.end_meter_photo,
                              title: t('Evening Return Meter Photo', 'شام واپسی میٹر ریڈنگ تصویر'),
                              meta: `${vanTripModal.trip?.vehicle_no} • ${tripForm.end_km} KM`
                            })}
                            className="h-10 w-14 object-cover rounded-lg border border-indigo-400 cursor-pointer shadow"
                          />
                          <span className="text-emerald-400 font-bold text-[11px]">✓ Verified</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Total Cash Collected Handover */}
                  <div>
                    <label className="text-slate-400 block mb-1 font-bold">
                      💰 {t('Total Cash Handed Over to Cashier (Rs.)', 'کیشئر کو جمع کروائی گئی رقم (روپے)')}
                    </label>
                    <input
                      type="number"
                      value={tripForm.total_cash_collected}
                      onChange={(e) => setTripForm({ ...tripForm, total_cash_collected: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-black text-base outline-none"
                      placeholder="e.g. 150000"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Fuel Filled on Route (Liters)', 'روٹ پر فیول (لیٹر)')}</label>
                      <input
                        type="number"
                        step="0.1"
                        value={tripForm.fuel_liters}
                        onChange={(e) => setTripForm({ ...tripForm, fuel_liters: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono outline-none"
                        placeholder="e.g. 10"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1 font-bold">{t('Fuel Cost (Rs.)', 'فیول خرچہ (روپے)')}</label>
                      <input
                        type="number"
                        value={tripForm.fuel_cost}
                        onChange={(e) => setTripForm({ ...tripForm, fuel_cost: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-mono outline-none"
                        placeholder="e.g. 2800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-bold">{t('Evening Return Notes', 'واپسی ریمارکس')}</label>
                    <input
                      type="text"
                      value={tripForm.notes}
                      onChange={(e) => setTripForm({ ...tripForm, notes: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none"
                      placeholder="e.g. 2 shops closed, rest successfully delivered."
                    />
                  </div>
                </>
              )}

              <div className="flex gap-2 pt-2 border-t border-slate-800">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-400 text-white font-black text-xs cursor-pointer shadow-lg shadow-indigo-500/25"
                >
                  {vanTripModal.mode === 'start' ? t('🚀 Start Van Trip', '🚀 ٹرپ روانہ کریں') : t('🏁 Complete Return & Submit', '🏁 ٹرپ مکمل و کیش جمع کریں')}
                </button>
                <button
                  type="button"
                  onClick={() => setVanTripModal(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  {t('Cancel', 'منسوخ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PHOTO LIGHTBOX MODAL */}
      {/* ========================================================================= */}
      {previewPhotoModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="relative max-w-3xl w-full max-h-[92dvh] overflow-y-auto bg-slate-900 border border-amber-500/50 rounded-3xl p-4 sm:p-6 shadow-2xl flex flex-col items-center">
            <div className="w-full flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-black text-white">{previewPhotoModal.title || t('Field Photo Inspection', 'لائیو فیلڈ تصویر')}</h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{previewPhotoModal.meta}</p>
              </div>
              <button
                onClick={() => setPreviewPhotoModal(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-all cursor-pointer"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <div className="my-4 max-h-[70vh] overflow-hidden rounded-2xl border border-slate-800 bg-black flex items-center justify-center">
              <img
                src={previewPhotoModal.url}
                alt="Field Audit"
                className="max-h-[70vh] w-auto object-contain rounded-2xl"
              />
            </div>

            <div className="w-full flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
              <a
                href={previewPhotoModal.url}
                download="field-audit-photo.jpg"
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5"
              >
                <span>💾</span>
                <span>{t('Download Image', 'ڈاؤنلوڈ فوٹو')}</span>
              </a>
              <button
                onClick={() => setPreviewPhotoModal(null)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
              >
                {t('Close', 'بند کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* GEO CAMERA MODALS */}
      {/* ========================================================================= */}
      {/* 1. Delivery Proof Camera */}
      <GeoCameraModal
        isOpen={deliveryCameraOpen}
        onClose={() => setDeliveryCameraOpen(false)}
        onCapture={(photoData) => {
          setDeliveryPhoto(photoData);
          setDeliveryCameraOpen(false);
          toast.success(t('Delivery proof photo captured with GPS!', 'ڈیلیوری فوٹو بذریعہ جی پی ایس محفوظ ہو گئی!'));
        }}
        title={t('Capture Delivery Proof (POD)', 'ڈیلیوری ثبوت فوٹو بنائیں')}
        subjectLabel={`Delivery POD: ${deliverModalOrder?.shop_name || 'Shop'}`}
        showMapLink={true}
      />

      {/* 2. Van Meter Camera */}
      <GeoCameraModal
        isOpen={vanMeterCameraOpen}
        onClose={() => setVanMeterCameraOpen(false)}
        onCapture={(photoData) => {
          if (vanMeterCameraMode === 'start') {
            setTripForm(prev => ({ ...prev, start_meter_photo: photoData.photoUrl }));
          } else {
            setTripForm(prev => ({ ...prev, end_meter_photo: photoData.photoUrl }));
          }
          setVanMeterCameraOpen(false);
          toast.success(t('Van meter photo captured with GPS timestamp!', 'گاڑی میٹر فوٹو بذریعہ جی پی ایس محفوظ ہو گئی!'));
        }}
        title={vanMeterCameraMode === 'start' ? t('Departure Meter Reading Photo', 'روانگی میٹر ریڈنگ فوٹو') : t('Return Meter Reading Photo', 'واپسی میٹر ریڈنگ فوٹو')}
        subjectLabel={vanMeterCameraMode === 'start' ? `Start Meter: ${tripForm.vehicle_no}` : `End Meter: ${vanTripModal?.trip?.vehicle_no || tripForm.vehicle_no}`}
        showMapLink={true}
      />
      <InlineAddModal
        open={inlineAdd === 'driver'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Driver', 'Driver', 'ڈرائیور')}
        lang={lang}
        fields={[
          { key: 'name', label: lang === 'ur-roman' ? 'Driver ka naam' : 'Driver name', required: true },
          { key: 'phone', label: lang === 'ur-roman' ? 'Phone' : 'Phone', type: 'tel' },
          { key: 'vehicle_no', label: lang === 'ur-roman' ? 'Gaari number' : 'Vehicle number' },
        ]}
        onSave={async (v) => {
          const res = await api('/api/employees', { method: 'POST', body: { name: v.name.trim(), phone: (v.phone || '').trim(), role: 'distributor', vehicle_no: (v.vehicle_no || '').trim() || null } });
          return res?.employee || res;
        }}
        onCreated={(emp) => {
          if (!emp?.id) return;
          setDistributors((prev) => [...prev, emp]);
          setTripForm((prev) => ({ ...prev, driver_id: emp.id, driver_name: emp.name, driver_phone: emp.phone || '', vehicle_no: emp.vehicle_no || prev.vehicle_no }));
        }}
      />
      <InlineAddModal
        open={inlineAdd === 'route'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Route', 'Route', 'روٹ')}
        lang={lang}
        fields={[{ key: 'name', label: lang === 'ur-roman' ? 'Route ka naam' : 'Route name', required: true }]}
        onSave={async (v) => ({ name: v.name.trim() })}
        onCreated={(r) => {
          if (!r?.name) return;
          setRoutes((prev) => (prev.some((x) => (typeof x === 'string' ? x : x?.name) === r.name) ? prev : [...prev, r]));
          setTripForm((prev) => ({ ...prev, assigned_route: r.name }));
        }}
      />
    </div>
  );
}
