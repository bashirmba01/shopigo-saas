import { useEffect, useState, useMemo } from 'react';
import { api, fmtRs } from '../api';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { playBeep } from '../chime';
import {
  IconBox, IconSearch, IconPlus, IconMinus, IconTrash, IconX,
  IconTruck, IconUsers, IconCalendar, IconReceipt, IconClock,
  IconCheck, IconShare, IconPhone, IconMapPin, IconCash
} from '../components/icons';
import GeoCameraModal from '../components/GeoCameraModal';
import { toWaNumber } from '../utils/waUtils';
import { getActiveShopigoPack, getProductPack, packMatches, isForeignPack } from '../utils/packFilter';

const resolvePackSize = (p) => {
  if (Number(p?.pcs_per_bulk) > 1) return Number(p.pcs_per_bulk);
  const nameMatch = String(p?.name || '').match(/(\d+)\s*[x×]\b/i);
  if (nameMatch && Number(nameMatch[1]) > 1) return Number(nameMatch[1]);
  if (Number(p?.carton_qty) >= 1) return Number(p.carton_qty);
  if (Number(p?.unit_conversion) > 1) return Number(p.unit_conversion);
  return 1;
};

const resolveBookerPricing = (p) => {
  const cartonSize = resolvePackSize(p);
  const rawSale = Number(p?.sale_rate || p?.wholesale_rate || p?.distributor_rate || 0);
  const rawTrade = Number(p?.trade_price || 0);
  const hasCartonTrade = rawTrade > 0 && (cartonSize <= 1 || rawSale <= 0 || rawTrade > rawSale * 1.5);
  const unitTp = hasCartonTrade
    ? Math.round((rawTrade / Math.max(1, cartonSize)) * 100) / 100
    : (rawTrade > 0 ? rawTrade : rawSale);
  const cartonTp = hasCartonTrade
    ? rawTrade
    : Math.round(unitTp * Math.max(1, cartonSize) * 100) / 100;
  return { cartonSize, unitTp, cartonTp };
};

const calcOrderTotal = (o) => {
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


export default function FieldOrderBooker() {
  const { user } = useAuth();
  const { lang, t } = useLang();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('book'); // 'book' | 'orders' | 'targets'
  const [loading, setLoading] = useState(false);

  // Master Data
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [bookers, setBookers] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [myOrders, setMyOrders] = useState([]);

  // Selected Order Booker (defaults to current user if booker, or first booker in list)
  const [selectedBookerId, setSelectedBookerId] = useState('');

  // Booking Form State
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedRouteFilter, setSelectedRouteFilter] = useState('all');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [paymentType, setPaymentType] = useState('cash_on_delivery');
  const [creditDays, setCreditDays] = useState(7);
  const [deliveryDate, setDeliveryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookingNotes, setBookingNotes] = useState('');

  // Geo-Tagged Shop Photo Verification State
  const [shopPhoto, setShopPhoto] = useState(null); // { photoUrl, lat, lng, time, dataUrl }
  const [geoCameraOpen, setGeoCameraOpen] = useState(false);
  const [geoCameraMode, setGeoCameraMode] = useState('order_shop'); // 'order_shop' | 'shop_closed' | 'no_order'
  const [previewPhotoModal, setPreviewPhotoModal] = useState(null);

  // Cart Drawer & Modals
  const [cartOpen, setCartOpen] = useState(false);
  const [newShopModalOpen, setNewShopModalOpen] = useState(false);
  const [newShopForm, setNewShopForm] = useState({
    shop_name: '',
    shopkeeper_name: '',
    phone: '',
    address: '',
    route_area: '',
    credit_limit: 50000,
  });
  const [orderSuccessModal, setOrderSuccessModal] = useState(null);

  // Load Data
  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [prodRes, custRes, bookersRes, routesRes, ordersRes] = await Promise.all([
        api('/api/products?active=1'),
        api('/api/customers'),
        api('/api/distribution/bookers'),
        api('/api/distribution/routes'),
        api('/api/distribution/orders?limit=100'),
      ]);

      const rawProds = Array.isArray(prodRes) ? prodRes : [];
      const activePack = getActiveShopigoPack();
      setProducts(
        rawProds.filter((p) => {
          if (p.is_active === false || p.is_service) return false;
          const rp = getProductPack(p);
          if (isForeignPack(rp) || rp === 'chakki') return false;
          if (activePack && activePack !== 'all' && activePack !== 'distribution' && !packMatches(rp, activePack)) return false;
          return true;
        })
      );
      setCustomers(Array.isArray(custRes) ? custRes : []);
      const bookerList = Array.isArray(bookersRes) ? bookersRes : [];
      setBookers(bookerList);
      setRoutes(Array.isArray(routesRes) ? routesRes : []);
      setMyOrders(ordersRes?.data || []);

      // Auto-assign active booker
      if (bookerList.length > 0) {
        const matched = bookerList.find(b => b.name?.toLowerCase().includes(user?.username?.toLowerCase()) || b.id === user?.id);
        setSelectedBookerId(matched ? String(matched.id) : String(bookerList[0].id));
      }
    } catch (err) {
      console.error('Failed to load field distribution data:', err);
      toast.error(t('Failed to load data', 'ڈیٹا لوڈ کرنے میں خرابی ہوئی'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
    const onPackSwitch = () => {
      setProductSearch('');
      setCustomerSearch('');
      setSelectedBrandFilter('all');
      setSelectedRouteFilter('all');
      loadInitialData();
    };
    window.addEventListener('shopigo_pack_changed', onPackSwitch);
    return () => window.removeEventListener('shopigo_pack_changed', onPackSwitch);
  }, []);

  const activeBooker = useMemo(() => {
    if (user?.role === 'order_booker') {
      const matched = bookers.find(b => b.name?.toLowerCase() === user?.username?.toLowerCase() || b.id === user?.id);
      return matched || {
        id: user.id,
        name: user.username,
        phone: user.phone || '0300-0000000',
        assigned_route: user.assigned_route || 'Market Route',
        commission_rate: 2.5,
        monthly_target: 500000,
      };
    }
    return bookers.find(b => String(b.id) === String(selectedBookerId)) || bookers[0] || {
      id: user?.id || 1,
      name: user?.username || 'Field Order Booker',
      phone: user?.phone || '0300-9876543',
      assigned_route: user?.assigned_route || 'Main Market Route',
      commission_rate: 2.5,
      monthly_target: 800000,
    };
  }, [bookers, selectedBookerId, user]);

  // Unique Brand / Company List
  const brands = useMemo(() => {
    const list = new Set();
    products.forEach(p => {
      if (p.company) list.add(p.company);
      else if (p.brand) list.add(p.brand);
      else if (p.category) list.add(p.category);
    });
    return Array.from(list);
  }, [products]);

  // Filtered Customers (Retail Shops)
  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      const matchRoute = selectedRouteFilter === 'all' || (c.route_area && c.route_area.toLowerCase() === selectedRouteFilter.toLowerCase());
      const matchQuery = !customerSearch ||
        (c.shop_name && c.shop_name.toLowerCase().includes(customerSearch.toLowerCase())) ||
        (c.name && c.name.toLowerCase().includes(customerSearch.toLowerCase())) ||
        (c.shopkeeper_name && c.shopkeeper_name.toLowerCase().includes(customerSearch.toLowerCase())) ||
        (c.phone && c.phone.includes(customerSearch)) ||
        (c.address && c.address.toLowerCase().includes(customerSearch.toLowerCase()));
      return matchRoute && matchQuery;
    });
  }, [customers, selectedRouteFilter, customerSearch]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const brandVal = p.company || p.brand || p.category || '';
      const matchBrand = selectedBrandFilter === 'all' || brandVal.toLowerCase() === selectedBrandFilter.toLowerCase();
      const matchQuery = !productSearch ||
        (p.name && p.name.toLowerCase().includes(productSearch.toLowerCase())) ||
        (p.name_ur && p.name_ur.includes(productSearch)) ||
        (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase())) ||
        (p.barcode && p.barcode.includes(productSearch));
      return matchBrand && matchQuery;
    });
  }, [products, selectedBrandFilter, productSearch]);

  // Add Item to Cart
  const handleAddToCart = (product, isCarton = true, delta = 1) => {
    const { cartonSize: cartonQty, unitTp, cartonTp } = resolveBookerPricing(product);

    setCart(prev => {
      const existing = prev.find(item => item.product_id === product.id);
      if (existing) {
        let newCartons = existing.qty_cartons + (isCarton ? delta : 0);
        let newPieces = existing.qty_pieces + (!isCarton ? delta : 0);

        if (newCartons < 0) newCartons = 0;
        if (newPieces < 0) newPieces = 0;

        if (newCartons === 0 && newPieces === 0) {
          return prev.filter(item => item.product_id !== product.id);
        }

        const totalUnits = (newCartons * cartonQty) + newPieces;
        const lineTotal = Math.round((newCartons * cartonTp) + (newPieces * unitTp));

        return prev.map(item => item.product_id === product.id ? {
          ...item,
          qty_cartons: newCartons,
          qty_pieces: newPieces,
          total_units: totalUnits,
          line_total: lineTotal,
        } : item);
      } else {
        if (delta <= 0) return prev;
        const newCartons = isCarton ? delta : 0;
        const newPieces = !isCarton ? delta : 0;
        const totalUnits = (newCartons * cartonQty) + newPieces;
        const lineTotal = Math.round((newCartons * cartonTp) + (newPieces * unitTp));

        return [...prev, {
          product_id: product.id,
          product_name: product.name,
          product_name_ur: product.name_ur || product.name,
          company_brand: product.company || product.brand || 'FMCG Agency',
          pack_type: 'carton',
          pack_size: cartonQty,
          qty_cartons: newCartons,
          qty_pieces: newPieces,
          total_units: totalUnits,
          unit_tp: unitTp,
          carton_tp: cartonTp,
          mrp: product.mrp || product.sale_rate || unitTp,
          discount_percent: 0,
          scheme_free_units: 0,
          scheme: product.scheme || '',
          line_total: lineTotal,
        }];
      }
    });

    try { playBeep(); } catch {}
  };

  // Remove Item
  const handleRemoveItem = (productId) => {
    setCart(prev => prev.filter(it => it.product_id !== productId));
  };

  // Financial Calculations
  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, it) => sum + Number(it.line_total || 0), 0);
  }, [cart]);

  const cartTotalCartons = useMemo(() => {
    return cart.reduce((sum, it) => sum + Number(it.qty_cartons || 0), 0);
  }, [cart]);

  const estimatedCommission = useMemo(() => {
    const rate = Number(activeBooker?.commission_rate) || 2.5;
    return Math.round((cartSubtotal * rate) / 100);
  }, [cartSubtotal, activeBooker]);

  // Submit Order
  const handleSubmitOrder = async () => {
    if (!selectedCustomer && !newShopForm.shop_name) {
      toast.error(t('Please select a retail shop first', 'برائے مہربانی پہلے دکان منتخب کریں'));
      return;
    }
    if (cart.length === 0) {
      toast.error(t('Cart is empty. Add products to book order.', 'کارٹ خالی ہے! پہلے پروڈکٹس شامل کریں۔'));
      return;
    }

    setLoading(true);
    try {
      const payload = {
        booker_id: activeBooker.id,
        booker_name: activeBooker.name,
        booker_phone: activeBooker.phone,
        customer_id: selectedCustomer?.id || null,
        shop_name: selectedCustomer?.shop_name || selectedCustomer?.name || newShopForm.shop_name,
        shopkeeper_name: selectedCustomer?.shopkeeper_name || selectedCustomer?.name,
        phone: selectedCustomer?.phone || '',
        address: selectedCustomer?.address || 'Market Route',
        route_area: selectedCustomer?.route_area || activeBooker.assigned_route || 'Main Bazaar Route',
        company_brand: cart[0]?.company_brand || 'FMCG Agency',
        items: cart,
        subtotal: cartSubtotal,
        discount: 0,
        scheme_discount: 0,
        tax: 0,
        total: cartSubtotal,
        payment_type: paymentType,
        credit_days: paymentType === 'credit_khata' ? creditDays : 0,
        delivery_date: deliveryDate,
        booking_notes: bookingNotes,
        shop_photo_url: shopPhoto?.photoUrl || null,
        shop_photo_lat: shopPhoto?.lat || null,
        shop_photo_lng: shopPhoto?.lng || null,
        shop_photo_time: shopPhoto?.time || null,
        visit_type: 'order',
      };

      const res = await api('/api/distribution/orders', {
        method: 'POST',
        body: payload,
      });

      if (res && res.ok) {
        playBeep();
        toast.success(t(`Order ${res.order_no} Transmitted to Admin!`, `آرڈر ${res.order_no} مین ایڈمن کو روانہ ہو گیا!`));
        setOrderSuccessModal({
          order_no: res.order_no,
          shop_name: payload.shop_name,
          address: payload.address,
          total: payload.total,
          items_count: cart.length,
          cartons: cartTotalCartons,
          phone: payload.phone,
          booker: activeBooker.name,
          has_photo: !!shopPhoto,
        });
        setCart([]);
        setCartOpen(false);
        setBookingNotes('');
        setShopPhoto(null);
        // Refresh orders list
        api('/api/distribution/orders?limit=100').then(r => setMyOrders(r?.data || []));
      }
    } catch (err) {
      console.error('Failed to submit field order:', err);
      toast.error(err?.message || t('Failed to submit order', 'آرڈر بھیجنے میں خرابی'));
    } finally {
      setLoading(false);
    }
  };

  // Record Non-Order Field Visit (e.g. Shop Closed or No Order Needed)
  const handleLogNonOrderVisit = async (visitType, photoData) => {
    if (!selectedCustomer && !newShopForm.shop_name) {
      toast.error(t('Please select a retail shop first', 'برائے مہربانی پہلے دکان منتخب کریں'));
      return;
    }

    setLoading(true);
    try {
      const payload = {
        booker_id: activeBooker.id,
        booker_name: activeBooker.name,
        booker_phone: activeBooker.phone,
        customer_id: selectedCustomer?.id || null,
        shop_name: selectedCustomer?.shop_name || selectedCustomer?.name || newShopForm.shop_name,
        shopkeeper_name: selectedCustomer?.shopkeeper_name || selectedCustomer?.name,
        phone: selectedCustomer?.phone || '',
        address: selectedCustomer?.address || 'Market Route',
        route_area: selectedCustomer?.route_area || activeBooker.assigned_route || 'Main Bazaar Route',
        items: [],
        subtotal: 0,
        discount: 0,
        scheme_discount: 0,
        tax: 0,
        total: 0,
        payment_type: 'cash_on_delivery',
        delivery_date: deliveryDate,
        visit_type: visitType,
        shop_photo_url: photoData?.photoUrl || null,
        shop_photo_lat: photoData?.lat || null,
        shop_photo_lng: photoData?.lng || null,
        shop_photo_time: photoData?.time || new Date().toISOString(),
        booking_notes: visitType === 'shop_closed' ? 'دکان بند تھی / شٹر بند ملا (تصویر برائے آڈٹ)' : 'مال کی فوری ضرورت نہیں تھی (وزٹ تصدیق شدہ)',
      };

      const res = await api('/api/distribution/orders', {
        method: 'POST',
        body: payload,
      });

      if (res && res.ok) {
        playBeep();
        toast.success(
          visitType === 'shop_closed'
            ? t('Shop Closed Visit Recorded with Photo Proof!', 'دکان بند ہونے کا ریکارڈ تصویر سمیت محفوظ ہو گیا!')
            : t('No-Order Visit Recorded with Photo Proof!', 'وزٹ رپورٹ تصویر سمیت محفوظ ہو گئی!')
        );
        setShopPhoto(null);
        // Refresh orders list
        api('/api/distribution/orders?limit=100').then(r => setMyOrders(r?.data || []));
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to record visit report');
    } finally {
      setLoading(false);
    }
  };

  // Quick Register New Shop
  const handleCreateNewShop = async (e) => {
    e.preventDefault();
    if (!newShopForm.shop_name) return;

    setLoading(true);
    try {
      const res = await api('/api/distribution/shops', {
        method: 'POST',
        body: {
          ...newShopForm,
          route_area: newShopForm.route_area || activeBooker?.assigned_route || 'Main Market Route',
        }
      });
      if (res && res.id) {
        toast.success(t('New Retail Shop Registered!', 'نئی دکان کا اندراج ہو گیا!'));
        const custs = await api('/api/customers');
        setCustomers(Array.isArray(custs) ? custs : []);
        const newlyCreated = custs.find(c => c.id === res.id);
        if (newlyCreated) setSelectedCustomer(newlyCreated);
        setNewShopModalOpen(false);
        setNewShopForm({
          shop_name: '',
          shopkeeper_name: '',
          phone: '',
          address: '',
          route_area: '',
          credit_limit: 50000,
        });
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to create shop');
    } finally {
      setLoading(false);
    }
  };

  // Filter My Orders booked by this booker
  const bookerOrders = useMemo(() => {
    return myOrders.filter(o => {
      return String(o.booker_id) === String(activeBooker?.id) ||
        (o.booker_name && o.booker_name.toLowerCase().includes(activeBooker?.name?.toLowerCase()));
    });
  }, [myOrders, activeBooker]);

  // Target Metrics
  const achievedSales = useMemo(() => {
    return bookerOrders.reduce((sum, o) => sum + calcOrderTotal(o), 0);
  }, [bookerOrders]);

  const targetPercentage = useMemo(() => {
    const target = Number(activeBooker?.monthly_target) || 800000;
    return Math.min(100, Math.round((achievedSales / target) * 100));
  }, [achievedSales, activeBooker]);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-2 sm:p-4 max-w-5xl mx-auto space-y-4 font-sans pb-24 transition-colors">
      {/* 1. TOP HEADER & ORDER BOOKER IDENTITY BAR */}
      <div className="bg-white dark:bg-gradient-to-r dark:from-slate-900 dark:via-indigo-950 dark:to-slate-900 border border-slate-200 dark:border-indigo-500/30 rounded-3xl p-4 shadow-sm dark:shadow-2xl relative overflow-hidden text-slate-900 dark:text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/30">
              <IconTruck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-black text-slate-900 dark:text-white">{activeBooker?.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-mono font-bold border border-emerald-500/30">
                  DSR • {activeBooker?.commission_rate || 2.5}% {t('Comm.', 'کمیشن')}
                </span>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1.5 mt-0.5">
                <IconMapPin className="h-3.5 w-3.5" />
                <span>{t('Assigned Route:', 'مقررہ روٹ:')} <strong>{activeBooker?.assigned_route || 'Main City Route'}</strong></span>
              </p>
            </div>
          </div>

          {/* Quick Booker Switcher if multiple bookers exist */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {bookers.length > 1 && (
              <select
                value={selectedBookerId}
                onChange={(e) => setSelectedBookerId(e.target.value)}
                className="bg-slate-100 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-300 font-bold focus:ring-1 focus:ring-amber-400 outline-none"
              >
                {bookers.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl bg-amber-500/10 dark:bg-slate-900/80 text-amber-700 dark:text-amber-400 border border-amber-500/30">
              {t('FMCG Order Booker', 'آرڈر برکر پورٹل')}
            </span>
          </div>
        </div>

        {/* Shift Mini KPIs */}
        <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 text-center">
          <div className="bg-slate-100/70 dark:bg-slate-900/50 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Today Booked', 'آج کی بکنگ')}</span>
            <span className="text-sm font-black text-amber-700 dark:text-amber-400 font-mono">{fmtRs(achievedSales)}</span>
          </div>
          <div className="bg-slate-100/70 dark:bg-slate-900/50 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Orders Count', 'آرڈرز کی تعداد')}</span>
            <span className="text-sm font-black text-cyan-700 dark:text-cyan-400 font-mono">{bookerOrders.length}</span>
          </div>
          <div className="bg-slate-100/70 dark:bg-slate-900/50 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Commission', 'متوقع کمیشن')}</span>
            <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 font-mono">+{fmtRs(Math.round((achievedSales * (activeBooker?.commission_rate || 2.5)) / 100).toLocaleString())}</span>
          </div>
        </div>
      </div>

      {/* 2. NAVIGATION TABS */}
      <div className="flex gap-2 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
        <button
          onClick={() => setActiveTab('book')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'book'
              ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
          }`}
        >
          <IconReceipt className="h-4 w-4" />
          <span>{t('1. Book Order', '1. نیا آرڈر لیں')}</span>
        </button>

        <button
          onClick={() => setActiveTab('orders')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer relative ${
            activeTab === 'orders'
              ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
          }`}
        >
          <IconTruck className="h-4 w-4" />
          <span>{t('2. My Orders', '2. میرے آرڈرز')}</span>
          {bookerOrders.length > 0 && (
            <span className="h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-mono flex items-center justify-center font-bold">
              {bookerOrders.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('targets')}
          className={`flex-1 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'targets'
              ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
          }`}
        >
          <IconCalendar className="h-4 w-4" />
          <span>{t('3. Targets & Report', '3. ٹارگٹ و رپورٹ')}</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: BOOK ORDER WORKFLOW */}
      {/* ========================================================================= */}
      {activeTab === 'book' && (
        <div className="space-y-4">
          {/* STEP A: RETAIL SHOP SELECTION CARD */}
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-sm dark:shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-black flex items-center justify-center">1</span>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{t('Select Retail Store / Shop (دکان منتخب کریں)', 'دکان / کسٹمر منتخب کریں')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setNewShopModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <IconPlus className="h-3.5 w-3.5" />
                <span>{t('+ Register New Shop', '+ نئی دکان شامل کریں')}</span>
              </button>
            </div>

            {/* Selected Shop Banner */}
            {selectedCustomer ? (
              <>
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent dark:from-amber-500/15 dark:via-slate-900 dark:to-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 animate-in fade-in">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-slate-900 dark:text-white">{selectedCustomer.shop_name || selectedCustomer.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-400 text-black font-bold">
                      {selectedCustomer.route_area || 'Route Customer'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <span>👤 {selectedCustomer.shopkeeper_name || selectedCustomer.name}</span>
                    {selectedCustomer.phone && <span>• 📞 {selectedCustomer.phone}</span>}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <IconMapPin className="h-3 w-3 text-amber-500 shrink-0" />
                    <span>{selectedCustomer.address || 'Market Street'}</span>
                  </p>
                </div>
                <div className="text-end shrink-0">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Khata Balance', 'ادھار بقایا')}</span>
                  <span className={`text-xs font-mono font-black ${Number(selectedCustomer.balance) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {fmtRs(selectedCustomer.balance || 0)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomer(null)}
                    className="mt-1 block text-[10px] text-amber-700 dark:text-amber-400 underline hover:text-slate-900 dark:hover:text-white"
                  >
                    {t('Change Shop', 'تبدیل کریں')}
                  </button>
                </div>
              </div>

              {/* Real-time Shop Visit Photo & GPS Verification Card */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>📸 {t('Shop Visit Photo & GPS Audit', 'دکان لائیو تصویر و لوکیشن تصدیق')}</span>
                    {shopPhoto ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-mono font-bold border border-emerald-500/30">
                        ✓ Verified
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-400 font-mono font-bold border border-amber-500/30">
                        Recommended
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Anti-Fraud Rule</span>
                </div>

                {shopPhoto ? (
                  <div className="flex items-center justify-between gap-3 p-2 rounded-xl bg-emerald-50/50 dark:bg-slate-900 border border-emerald-500/30">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={shopPhoto.dataUrl || shopPhoto.photoUrl}
                        alt="Shop Visit"
                        onClick={() => setPreviewPhotoModal(shopPhoto.dataUrl || shopPhoto.photoUrl)}
                        className="h-12 w-16 object-cover rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-80 transition shrink-0 shadow"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-emerald-400 truncate">
                          ✓ {t('Photo Captured with GPS Stamp', 'تصویر محفوظ ہو چکی ہے')}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono truncate">
                          📍 {shopPhoto.lat?.toFixed(4)}° N, {shopPhoto.lng?.toFixed(4)}° E
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewPhotoModal(shopPhoto.dataUrl || shopPhoto.photoUrl)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold"
                      >
                        👁️ {t('View', 'دیکھیں')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGeoCameraMode('order_shop');
                          setGeoCameraOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-bold"
                      >
                        🔄 {t('Retake', 'دوبارہ')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setGeoCameraMode('order_shop');
                        setGeoCameraOpen(true);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition"
                    >
                      📸 {t('Take Shop Visit Photo (GPS Stamp)', 'دکان کی تصویر لیں (GPS واٹر مارک)')}
                    </button>

                    {/* Non-order visits */}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setGeoCameraMode('shop_closed');
                          setGeoCameraOpen(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[11px] font-bold cursor-pointer transition"
                        title="If shop is closed, take shutter photo to prove your visit"
                      >
                        🚫 {t('Shop Closed', 'دکان بند ہے')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGeoCameraMode('no_order');
                          setGeoCameraOpen(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-bold cursor-pointer transition"
                        title="If retailer does not need goods today, record visit report"
                      >
                        📝 {t('No Order', 'مال نہیں چاہیے')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
              <div className="space-y-2">
                {/* Search & Route Filter */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2 relative">
                    <IconSearch className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      type="text"
                      placeholder={t('Search shop by name, owner, phone, or market...', 'دکان کا نام، دکاندار یا فون نمبر تلاش کریں...')}
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700/80 rounded-2xl ps-9 pe-4 py-2.5 text-xs text-white placeholder-slate-500 focus:ring-1 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <select
                    value={selectedRouteFilter}
                    onChange={(e) => setSelectedRouteFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-700/80 rounded-2xl px-3 py-2.5 text-xs text-amber-300 font-bold focus:ring-1 focus:ring-amber-500 outline-none"
                  >
                    <option value="all">{t('All Market Routes (تمام روٹس)', 'تمام روٹس')}</option>
                    {routes.map(r => {
                      const rName = typeof r === 'string' ? r : (r?.name || '');
                      return rName ? <option key={rName} value={rName}>{rName}</option> : null;
                    })}
                  </select>
                </div>

                {/* Quick Shop Picker Pills / List */}
                <div className="max-h-48 overflow-y-auto space-y-1.5 pe-1 divide-y divide-slate-800/60">
                  {filteredCustomers.length === 0 ? (
                    <div className="text-center py-6 text-slate-500 text-xs">
                      <p>{t('No retail shops found on this route.', 'اس روٹ پر کوئی دکان موجود نہیں ہے۔')}</p>
                      <button
                        type="button"
                        onClick={() => setNewShopModalOpen(true)}
                        className="mt-2 text-xs text-amber-400 font-bold hover:underline"
                      >
                        {t('+ Click here to register this shop now', '+ نئی دکان شامل کریں')}
                      </button>
                    </div>
                  ) : (
                    filteredCustomers.map(cust => (
                      <div
                        key={cust.id}
                        onClick={() => setSelectedCustomer(cust)}
                        className="p-2.5 rounded-xl hover:bg-slate-800/80 transition-all flex items-center justify-between cursor-pointer group"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-white group-hover:text-amber-400">{cust.shop_name || cust.name}</span>
                            {cust.route_area && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
                                {cust.route_area}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 block truncate max-w-sm">
                            {cust.shopkeeper_name ? `${cust.shopkeeper_name} • ` : ''}{cust.address || cust.phone}
                          </span>
                        </div>
                        <span className="text-[11px] text-amber-400 font-bold px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 group-hover:bg-amber-500 group-hover:text-black transition-colors shrink-0">
                          {t('Select', 'منتخب کریں')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* STEP B: BRAND & PRODUCT CATALOG SELECTOR */}
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-sm dark:shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-black flex items-center justify-center">2</span>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{t('FMCG Products & Biscuit / Drink Companies', 'پروڈکٹس اور کمپنی برانڈز')}</h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {filteredProducts.length} {t('Items available', 'آئٹمز')}
              </span>
            </div>

            {/* Brand / Company Pills Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
              <button
                type="button"
                onClick={() => setSelectedBrandFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                  selectedBrandFilter === 'all'
                    ? 'bg-amber-500 text-slate-950 font-black shadow-md'
                    : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                }`}
              >
                {t('All Companies (سب کمپنیاں)', 'سب کمپنیاں')}
              </button>
              {brands.map(brand => (
                <button
                  key={brand}
                  type="button"
                  onClick={() => setSelectedBrandFilter(brand)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                    selectedBrandFilter === brand
                      ? 'bg-amber-500 text-slate-950 font-black shadow-md'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative">
              <IconSearch className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                placeholder={t('Search biscuit, cold drink, masala, tea or brand...', 'بسکٹ، کولڈ ڈرنک، چائے، وغیرہ تلاش کریں...')}
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 rounded-2xl ps-9 pe-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-1 focus:ring-amber-500 outline-none"
              />
            </div>

            {/* Product Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {filteredProducts.map(product => {
                const cartItem = cart.find(it => it.product_id === product.id);
                const cartonsInCart = cartItem?.qty_cartons || 0;
                const piecesInCart = cartItem?.qty_pieces || 0;
                const { cartonSize, unitTp, cartonTp: tpPrice } = resolveBookerPricing(product);
                const mrpPrice = Number(product.mrp) || Number(product.sale_rate) || unitTp;

                return (
                  <div
                    key={product.id}
                    className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                      cartItem
                        ? 'bg-amber-500/10 border-amber-500/50 shadow-md shadow-amber-500/10'
                        : 'bg-white dark:bg-slate-950/80 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase tracking-wider block">
                          {product.company || product.brand || 'FMCG Agency'}
                        </span>
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                          {product.name}
                        </h4>
                        {product.name_ur && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-serif block">
                            {product.name_ur}
                          </span>
                        )}
                      </div>

                      {product.scheme && (
                        <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40 shrink-0">
                          🎁 {product.scheme}
                        </span>
                      )}
                    </div>

                    {/* Price & Packaging Badges */}
                    <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-900/90 p-2 rounded-xl border border-slate-200 dark:border-slate-800/80">
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{t('Trade Price (TP)', 'ٹریڈ ریٹ (TP)')}</span>
                        <span className="font-mono font-black text-amber-700 dark:text-amber-400">{fmtRs(tpPrice)} <span className="text-[9px] text-slate-500 dark:text-slate-400">/ctn</span></span>
                      </div>
                      <div className="text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{t('Pack Size', 'پیکنگ')}</span>
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{cartonSize} pcs/ctn</span>
                      </div>
                      <div className="text-end">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{t('Retail (MRP)', 'پرچون ریٹ')}</span>
                        <span className="font-mono font-bold text-slate-600 dark:text-slate-400">{fmtRs(mrpPrice)}</span>
                      </div>
                    </div>

                    {/* Stepper Buttons for Cartons & Loose Pieces */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {/* Cartons Counter */}
                      <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product, true, -1)}
                          className="h-7 w-7 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-12 text-center text-xs font-black font-mono text-amber-700 dark:text-amber-400">
                          {cartonsInCart} <span className="text-[9px] text-slate-500 dark:text-slate-400 font-normal">Ctn</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product, true, +1)}
                          className="h-7 w-7 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xs shadow-sm cursor-pointer"
                        >
                          +
                        </button>
                      </div>

                      {/* Loose Pieces Counter */}
                      <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product, false, -1)}
                          className="h-7 w-6 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-10 text-center text-xs font-bold font-mono text-slate-800 dark:text-slate-300">
                          {piecesInCart} <span className="text-[9px] text-slate-500">Pcs</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddToCart(product, false, +1)}
                          className="h-7 w-6 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                        >
                          +
                        </button>
                      </div>

                      {/* Quick Carton Add 5x */}
                      <button
                        type="button"
                        onClick={() => handleAddToCart(product, true, +5)}
                        className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800 shrink-0 cursor-pointer"
                        title={t('Add 5 Cartons', '5 کارٹن شامل کریں')}
                      >
                        +5 Ctn
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* STEP C: FLOATING BOTTOM CART DRAWER BAR */}
          {cart.length > 0 && (
            <div className="fixed bottom-0 start-0 end-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-amber-500/40 p-3 shadow-2xl text-slate-900 dark:text-white">
              <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
                <div
                  onClick={() => setCartOpen(true)}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <div className="h-11 w-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black relative shadow-lg shadow-amber-500/25">
                    <IconReceipt className="h-5 w-5" />
                    <span className="absolute -top-1.5 -end-1.5 h-5 w-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center font-bold">
                      {cart.length}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black text-slate-900 dark:text-white font-mono">
                        {fmtRs(cartSubtotal)}
                      </span>
                      <span className="text-xs text-amber-700 dark:text-amber-400 font-bold">
                        ({cartTotalCartons} {t('Cartons', 'کارٹن')})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedCustomer ? `${selectedCustomer.shop_name || selectedCustomer.name}` : t('Select shop to complete order', 'دکان منتخب کریں')} • <span className="text-emerald-700 dark:text-emerald-400 font-bold">+Rs. {estimatedCommission} {t('Comm.', 'کمیشن')}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 border border-slate-200 dark:border-transparent text-xs font-bold cursor-pointer"
                  >
                    {t('Review Cart', 'کارٹ تفصیل')}
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmitOrder}
                    disabled={loading}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                  >
                    <IconTruck className="h-4 w-4" />
                    <span>{t('Transmit Order to Admin', 'آرڈر ایڈمن کو بھیجیں')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: MY ORDERS LIST */}
      {/* ========================================================================= */}
      {activeTab === 'orders' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t('Orders Booked by', 'آرڈرز درج کردہ بذریعہ:')} {activeBooker.name} ({bookerOrders.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('Track live status from Warehouse packing to delivery van dispatch', 'ویئر ہاؤس پیکنگ سے روٹ ڈسپیچ تک لائیو صورتحال')}
              </p>
            </div>
            <button
              onClick={() => api('/api/distribution/orders?limit=100').then(r => setMyOrders(r?.data || []))}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-amber-400 text-xs font-bold cursor-pointer"
            >
              {t('Refresh', 'تازہ کریں')}
            </button>
          </div>

          {bookerOrders.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-2 bg-slate-50 dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-slate-800">
              <IconTruck className="h-12 w-12 text-amber-500 mx-auto opacity-30" />
              <p className="font-bold text-sm text-slate-600 dark:text-slate-400">{t('No distribution orders booked yet.', 'ابھی تک کوئی آرڈر بک نہیں کیا گیا۔')}</p>
              <button
                onClick={() => setActiveTab('book')}
                className="mt-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs cursor-pointer shadow-sm"
              >
                {t('Book First Order', 'پہلا آرڈر لیں')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {bookerOrders.map(order => {
                const isDelivered = order.status === 'delivered';
                const isDispatched = order.status === 'dispatched';
                const isPacked = order.status === 'packed';

                return (
                  <div
                    key={order.id}
                    className={`p-4 rounded-3xl border transition-all space-y-3 ${
                      isDelivered
                        ? 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                        : isDispatched
                        ? 'bg-emerald-500/10 dark:bg-emerald-950/20 border-emerald-500/40 shadow-sm dark:shadow-lg'
                        : isPacked
                        ? 'bg-cyan-500/10 dark:bg-cyan-950/20 border-cyan-500/40'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-amber-500/30 shadow-md'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-amber-700 dark:text-amber-400 text-sm">{order.order_no}</span>
                          <span className="text-xs text-slate-400">• {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                            isDelivered
                              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                              : isDispatched
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 animate-pulse'
                              : isPacked
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                          }`}>
                            {order.status === 'booked' ? t('🕒 Booked (Awaiting Admin)', '🕒 بک شدہ (ایڈمن کے پاس)')
                              : order.status === 'packed' ? t('📦 Packed in Warehouse', '📦 پیک ہو چکا')
                              : order.status === 'dispatched' ? t('🚚 Dispatched on Van', '🚚 گاڑی روانہ')
                              : order.status === 'delivered' ? t('✅ Delivered to Shop', '✅ دکان پر ڈیلیور')
                              : order.status}
                          </span>
                        </div>
                        <h4 className="text-sm font-black text-white mt-1">
                          🏪 {order.shop_name}
                        </h4>
                        <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
                          <IconMapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          <span>{order.address}</span>
                          {order.route_area && <span className="text-amber-400 font-bold">({order.route_area})</span>}
                        </p>

                        {/* Geo-Stamped Shop Visit Photo Proof */}
                        {order.shop_photo_url && (
                          <div className="flex items-center gap-2 mt-2">
                            <img
                              src={order.shop_photo_url}
                              alt="Shop Visit Proof"
                              onClick={() => setPreviewPhotoModal(order.shop_photo_url)}
                              className="h-10 w-14 object-cover rounded-lg border border-slate-700 cursor-pointer hover:scale-105 transition shrink-0"
                            />
                            <div className="text-[11px] text-slate-400">
                              <span className="text-emerald-400 font-bold flex items-center gap-1">
                                ✓ {t('Photo Verified Visit', 'تصدیق شدہ وزٹ')}
                              </span>
                              {order.shop_photo_lat && (
                                <a
                                  href={`https://www.google.com/maps?q=${order.shop_photo_lat},${order.shop_photo_lng}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-cyan-400 hover:underline font-mono text-[10px] block"
                                >
                                  📍 {Number(order.shop_photo_lat).toFixed(4)}°, {Number(order.shop_photo_lng).toFixed(4)}° (Google Map)
                                </a>
                              )}
                            </div>
                          </div>
                        )}

                        {order.visit_type && order.visit_type !== 'order' && (
                          <div className="mt-1.5 inline-block">
                            <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                              order.visit_type === 'shop_closed' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : 'bg-slate-800 text-slate-300'
                            }`}>
                              {order.visit_type === 'shop_closed' ? '🚫 Shop Closed (دکان بند رپورٹ)' : '📝 No-Order Visit (مال نہیں چاہیے تھا)'}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="text-start sm:text-end">
                        <span className="text-[10px] text-slate-400 block">{t('Total Amount', 'کل رقم')}</span>
                        <span className="text-base font-black text-white font-mono">
                          {fmtRs((Array.isArray(order.items) && order.items.length > 0)
                            ? order.items.reduce((sum, it) => sum + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
                            : Number(order.total || 0))}
                        </span>
                        <span className="text-[10px] text-emerald-400 font-bold block">
                          +{fmtRs(Math.round((Number((Array.isArray(order.items) && order.items.length > 0)
                            ? order.items.reduce((sum, it) => sum + Number(it.line_total ?? it.amount ?? ((Number(it.qty || 0) * Number(it.unit_tp ?? it.rate ?? 0)) - Number(it.discount || 0))), 0)
                            : (order.total || 0)) * (activeBooker.commission_rate || 2.5)) / 100))} {t('Comm.', 'کمیشن')}
                        </span>
                      </div>
                    </div>

                    {/* Delivery Vehicle Info if Dispatched */}
                    {order.delivery_van && (
                      <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-center justify-between text-slate-300">
                        <div className="flex items-center gap-2">
                          <IconTruck className="h-4 w-4 text-cyan-400" />
                          <span>{t('Assigned Vehicle:', 'گاڑی:')} <strong>{order.delivery_van}</strong> ({order.driver_name || 'Driver'})</span>
                        </div>
                        {order.challan_no && (
                          <span className="font-mono text-[11px] text-amber-400 font-bold">
                            Challan: {order.challan_no}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: TARGETS & PERFORMANCE */}
      {/* ========================================================================= */}
      {activeTab === 'targets' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm dark:shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">{t('Order Booker Monthly Target & Incentive Dossier', 'ماہانہ سیلز ٹارگٹ و کمیشن رپورٹ')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{activeBooker.name} • {t('Commission Rate:', 'کمیشن شرح:')} <strong className="text-amber-700 dark:text-amber-400">{activeBooker.commission_rate}%</strong></p>
              </div>
              <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-400">
                <IconCalendar className="h-6 w-6" />
              </div>
            </div>

            {/* Target Progress Bar */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">{t('Monthly Target Progress', 'ماہانہ ٹارگٹ کی پیشرفت')}</span>
                <span className="font-mono font-black text-amber-700 dark:text-amber-400">{targetPercentage}%</span>
              </div>
              <div className="w-full h-3 bg-slate-100 dark:bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-200 dark:border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${targetPercentage}%` }}
                />
              </div>
              <div className="flex justify-between text-xs font-mono">
                <span className="text-slate-500 dark:text-slate-400">Achieved: <strong className="text-slate-900 dark:text-white">{fmtRs(achievedSales)}</strong></span>
                <span className="text-slate-500 dark:text-slate-400">Target: <strong className="text-amber-700 dark:text-amber-400">{fmtRs(activeBooker.monthly_target || 800000)}</strong></span>
              </div>
            </div>

            {/* Performance Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Total Booked Sales', 'کل آرڈرز سیلز')}</span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">{fmtRs(achievedSales)}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Earned Commission (Rs.)', 'حاصل شدہ کمیشن')}</span>
                <span className="text-lg font-black text-emerald-700 dark:text-emerald-400 font-mono">{fmtRs(Math.round((achievedSales * (activeBooker.commission_rate || 2.5)) / 100).toLocaleString())}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-bold">{t('Total Shops Served', 'ڈیل کردہ دکانیں')}</span>
                <span className="text-lg font-black text-cyan-700 dark:text-cyan-400 font-mono">{new Set(bookerOrders.map(o => o.shop_name)).size}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CART REVIEW DRAWER MODAL */}
      {/* ========================================================================= */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-amber-500/40 p-5 shadow-2xl space-y-4 max-h-[92dvh] flex flex-col text-slate-900 dark:text-white">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <IconReceipt className="h-5 w-5 text-amber-500" />
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  {t('Review Distribution Order', 'آرڈر کی تفصیل چیک کریں')}
                </h3>
              </div>
              <button onClick={() => setCartOpen(false)} className="w-10 h-10 grid place-items-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer shrink-0">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            {/* Shop Summary Header in Cart */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1 shrink-0">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{t('Retail Shop:', 'دکان:')}</span>
                <strong className="text-slate-900 dark:text-white text-sm">{selectedCustomer?.shop_name || selectedCustomer?.name || 'Walk-in Store'}</strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400">{t('Address & Route:', 'پتہ و مارکیٹ روٹ:')}</span>
                <span className="text-slate-600 dark:text-slate-300 text-end truncate max-w-xs">{selectedCustomer?.address || 'Market'} ({selectedCustomer?.route_area || activeBooker.assigned_route})</span>
              </div>
            </div>

            {/* Line Items List */}
            <div className="flex-1 overflow-y-auto space-y-2 pe-1 divide-y divide-slate-800/60">
              {cart.map((item, idx) => (
                <div key={idx} className="pt-2 first:pt-0 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="text-[10px] text-amber-400 font-bold uppercase block">{item.company_brand}</span>
                    <strong className="text-white block truncate">{item.product_name}</strong>
                    <span className="text-slate-400 text-[11px]">
                      {item.qty_cartons > 0 ? `${item.qty_cartons} Cartons (${item.pack_size} pcs/ctn) ` : ''}
                      {item.qty_pieces > 0 ? `+ ${item.qty_pieces} loose pcs` : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-black text-amber-400 text-sm">
                      {fmtRs(item.line_total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.product_id)}
                      className="p-1 rounded-lg text-slate-500 hover:text-rose-400"
                    >
                      <IconTrash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Terms & Notes */}
            <div className="grid grid-cols-2 gap-2 text-xs shrink-0 pt-2 border-t border-slate-800">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">{t('Payment Terms', 'ادائیگی کا طریقہ')}</label>
                <select
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="cash_on_delivery">{t('Cash on Delivery (کیش)', 'کیش آن ڈیلیوری')}</option>
                  <option value="credit_khata">{t('Credit Khata 7 Days (ادھار کھاتہ)', 'ادھار کھاتہ')}</option>
                  <option value="cheque">{t('Cheque / Bank (بینک / چیک)', 'چیک / بینک')}</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-1">{t('Delivery Date', 'ڈیلیوری کی تاریخ')}</label>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>

              <div className="col-span-2">
                <input
                  type="text"
                  placeholder={t('Delivery notes or special packing instructions...', 'کوئی خاص ہدایات لکھیں...')}
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>

            {/* Geo Photo Status in Cart */}
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2">
                <span>📸</span>
                <span className="text-slate-300">
                  {shopPhoto
                    ? t('Shop Visit Photo Attached ✓', 'دکان کی تصویر منسلک ہے ✓')
                    : t('No Shop Photo Attached', 'دکان کی تصویر ابھی نہیں لی گئی')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGeoCameraMode('order_shop');
                  setGeoCameraOpen(true);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  shopPhoto ? 'bg-slate-800 text-slate-300' : 'bg-amber-500 text-black'
                }`}
              >
                {shopPhoto ? t('Change Photo', 'تبدیل') : t('+ Take Photo Now', '+ تصویر لیں')}
              </button>
            </div>

            {/* Calculations & Submit */}
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-1 text-xs shrink-0">
              <div className="flex justify-between text-base font-black text-amber-400">
                <span>{t('Total Payable', 'کل رقم')}:</span>
                <span className="font-mono">{fmtRs(cartSubtotal)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-emerald-400 font-bold">
                <span>{t('Your Commission on this order', 'آپ کا کمیشن')}:</span>
                <span className="font-mono">+{fmtRs(estimatedCommission)} ({activeBooker.commission_rate}%)</span>
              </div>
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSubmitOrder}
                disabled={loading}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <IconTruck className="h-4 w-4" />
                <span>{t('Transmit Order to Distributor Admin', 'آرڈر ایڈمن کو بھیجیں')}</span>
              </button>

              <button
                type="button"
                onClick={() => setCart([])}
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-bold cursor-pointer"
              >
                {t('Clear', 'صاف')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* QUICK REGISTER NEW SHOP MODAL */}
      {/* ========================================================================= */}
      {newShopModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-amber-500/40 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                  <IconUsers className="h-5 w-5" />
                </span>
                <h3 className="font-black text-base text-white">{t('Register New Retail Shop', 'نئی دکان کا اندراج کریں')}</h3>
              </div>
              <button onClick={() => setNewShopModalOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewShop} className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">{t('Shop / Store Name *', 'دکان کا نام *')}</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Al-Madina Super Store"
                  value={newShopForm.shop_name}
                  onChange={(e) => setNewShopForm({ ...newShopForm, shop_name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">{t('Shopkeeper / Owner Name', 'دکاندار کا نام')}</label>
                  <input
                    type="text"
                    placeholder="e.g. Haji Rasheed"
                    value={newShopForm.shopkeeper_name}
                    onChange={(e) => setNewShopForm({ ...newShopForm, shopkeeper_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">{t('Phone / WhatsApp', 'موبائل نمبر')}</label>
                  <input
                    type="text"
                    placeholder="0300-1234567"
                    value={newShopForm.phone}
                    onChange={(e) => setNewShopForm({ ...newShopForm, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">{t('Market Route / Area *', 'مارکیٹ کا نام / روٹ *')}</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Main Bazaar Route"
                  value={newShopForm.route_area}
                  onChange={(e) => setNewShopForm({ ...newShopForm, route_area: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">{t('Complete Address / Landmark', 'مکمل پتہ یا قریبی نشانی')}</label>
                <input
                  type="text"
                  placeholder="e.g. Shop #12, Near Jamia Masjid, Main Bazaar"
                  value={newShopForm.address}
                  onChange={(e) => setNewShopForm({ ...newShopForm, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer shadow-md"
                >
                  {t('Save & Select Shop', 'محفوظ و منتخب کریں')}
                </button>
                <button
                  type="button"
                  onClick={() => setNewShopModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  {t('Cancel', 'منسوخ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ORDER SUBMITTED SUCCESS MODAL + WHATSAPP SHARE */}
      {/* ========================================================================= */}
      {orderSuccessModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-emerald-500/50 p-5 sm:p-6 shadow-2xl text-center space-y-4">
            <div className="h-16 w-16 rounded-3xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
              <IconCheck className="h-8 w-8" />
            </div>

            <div>
              <h3 className="text-lg font-black text-white">{t('Order Transmitted to Admin!', 'آرڈر کامیابی سے ایڈمن کو روانہ ہو گیا!')}</h3>
              <p className="font-mono text-sm font-black text-amber-400 mt-1">{orderSuccessModal.order_no}</p>
              <p className="text-xs text-slate-300 mt-1">
                <strong>{orderSuccessModal.shop_name}</strong>
              </p>
              <p className="text-[11px] text-slate-400">{orderSuccessModal.address}</p>
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs flex justify-between font-mono font-bold">
              <span>{orderSuccessModal.cartons} Cartons ({orderSuccessModal.items_count} Items)</span>
              <span className="text-emerald-400">{fmtRs(orderSuccessModal.total)}</span>
            </div>

            <div className="space-y-2 pt-2">
              {/* WhatsApp Share Button */}
              {orderSuccessModal.phone && (
                <a
                  href={`https://wa.me/${toWaNumber(orderSuccessModal.phone)}?text=${encodeURIComponent(
                    `*ORDER CONFIRMATION SLIP*\nOrder No: ${orderSuccessModal.order_no}\nShop: ${orderSuccessModal.shop_name}\nTotal: ${fmtRs(orderSuccessModal.total)}\nCartons: ${orderSuccessModal.cartons}\nBooked by: ${orderSuccessModal.booker}\n\nYour order has been received by the distributor and is being packed for delivery van dispatch. Thank you!`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30"
                >
                  <IconShare className="h-4 w-4" />
                  <span>{t('Send Order Slip on WhatsApp', 'واٹس ایپ پر رسید بھیجیں')}</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => setOrderSuccessModal(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                {t('Done & Take Next Order', 'مکمل و اگلا آرڈر لیں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Geo-Camera Modal for Live Shop Visit Verification */}
      <GeoCameraModal
        isOpen={geoCameraOpen}
        onClose={() => setGeoCameraOpen(false)}
        onCapture={(photoData) => {
          if (geoCameraMode === 'order_shop') {
            setShopPhoto(photoData);
            toast.success(t('Shop visit photo stamped and attached!', 'دکان کی تصویر محفوظ ہو گئی!'));
          } else {
            handleLogNonOrderVisit(geoCameraMode, photoData);
          }
        }}
        title={
          geoCameraMode === 'shop_closed'
            ? t('Capture Closed Shop Proof', 'بند دکان کی لائیو تصویر بنائیں')
            : geoCameraMode === 'no_order'
            ? t('Capture No-Order Visit Proof', 'وزٹ رپورٹ کی لائیو تصویر بنائیں')
            : t('Capture Shop Visit Photo', 'دکان کاؤنٹر کی لائیو تصویر بنائیں')
        }
        subtitle={
          geoCameraMode === 'shop_closed'
            ? t('Take picture of the closed shutter with real-time GPS stamp to verify your visit', 'شٹر یا بند دکان کی تصویر لیں تاکہ ثابت ہو کہ آپ موقع پر گئے تھے')
            : t('Take picture of shop front counter with live timestamp and GPS coordinates', 'دکان کے سامنے کھڑے ہو کر لائیو تصویر لیں')
        }
        subjectLabel={
          selectedCustomer
            ? `${selectedCustomer.shop_name || selectedCustomer.name} (${geoCameraMode === 'shop_closed' ? 'CLOSED' : 'VISIT'})`
            : 'Retail Shop Visit'
        }
        operatorName={`${activeBooker.name} (Order Booker)`}
      />

      {/* Lightbox Photo Preview Modal */}
      {previewPhotoModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative max-w-2xl w-full max-h-[92dvh] overflow-y-auto bg-slate-900 rounded-3xl border border-slate-700 p-3 shadow-2xl flex flex-col items-center">
            <button
              onClick={() => setPreviewPhotoModal(null)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-black/60 text-white hover:bg-black/90 transition z-10 cursor-pointer"
            >
              <IconX className="w-5 h-5" />
            </button>
            <img
              src={previewPhotoModal}
              alt="Geo Stamped Audit"
              className="max-h-[80vh] w-auto object-contain rounded-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
