import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, API_BASE, getCurrencySymbol } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  IconSearch, IconCheck, IconPhone, IconMapPin, IconClock,
  IconReceipt, IconShare, IconX, IconPlus, IconTruck, IconBox
} from '../components/icons';

export default function PublicFoodMenu() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const toast = useToast();
  const currSym = getCurrencySymbol();

  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState({});
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [rooms, setRooms] = useState([]);

  // Filter state
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Cart state
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Order Details Form
  const queryRoom = searchParams.get('room');
  const queryTable = searchParams.get('table');

  const [orderType, setOrderType] = useState(queryRoom ? 'room_service' : queryTable ? 'dinein' : 'delivery');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [cookingNotes, setCookingNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(queryRoom ? 'room_folio' : 'cod');
  const [selectedTableId, setSelectedTableId] = useState(queryTable || '');
  const [selectedRoomId, setSelectedRoomId] = useState(queryRoom || '');

  // Live GPS pinning state
  const [pinnedLocation, setPinnedLocation] = useState(null);
  const [locating, setLocating] = useState(false);

  // Submitting state & Success Modal
  const [submitting, setSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);

  // Fetch Menu Data
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api('/api/public/restaurant/menu');
        if (!alive) return;
        setStore(res.store || {});
        setProducts(res.products || []);
        setCategories(res.categories || []);
        setTables(res.tables || []);
        setRooms(res.rooms || []);

        if (queryRoom && res.rooms) {
          const match = res.rooms.find(r => String(r.number) === String(queryRoom) || String(r.id) === String(queryRoom));
          if (match) setSelectedRoomId(match.id);
        }
        if (queryTable && res.tables) {
          const match = res.tables.find(tb => String(tb.id) === String(queryTable) || String(tb.name) === String(queryTable));
          if (match) setSelectedTableId(match.id);
        }
      } catch (err) {
        console.error('Failed to load menu:', err);
        toast.error('Failed to load restaurant menu. Please try again.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = selectedCategory === 'all' || (p.category_name || 'Special Dishes') === selectedCategory;
      const matchQ = !searchQuery ||
        (p.name && p.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (p.name_ur && p.name_ur.includes(searchQuery));
      return matchCat && matchQ;
    });
  }, [products, selectedCategory, searchQuery]);

  // Cart operations
  const addToCart = (product) => {
    setCart((prev) => {
      const exist = prev.find((item) => item.product_id === product.id);
      const rate = Number(product.sale_price || product.price || 0);
      if (exist) {
        return prev.map((item) =>
          item.product_id === product.id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [
        ...prev,
        {
          product_id: product.id,
          product_name: product.name,
          product_name_ur: product.name_ur,
          image_url: product.image_url,
          rate,
          qty: 1,
        },
      ];
    });
    toast.success(`${product.name} added to order!`);
  };

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product_id === productId) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const subtotal = cart.reduce((sum, it) => sum + it.rate * it.qty, 0);
  const deliveryFee = orderType === 'delivery' ? (subtotal >= (store.free_delivery_threshold || 1500) ? 0 : (store.delivery_base_fee || 120)) : 0;
  const grandTotal = subtotal + deliveryFee;
  const totalCartCount = cart.reduce((sum, it) => sum + it.qty, 0);

  // Pin Current GPS Location
  const handlePinLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPinnedLocation({ lat, lng });
        toast.success(lang === 'ur' ? 'آپ کی لوکیشن پن ہو گئی ہے!' : 'GPS location pinned successfully!');
      },
      (err) => {
        setLocating(false);
        console.error(err);
        toast.error('Could not get GPS location. Please ensure location permission is allowed.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Call Waiter / Service request from Table QR
  const [callingWaiter, setCallingWaiter] = useState(false);
  const handleCallWaiter = async (type = 'waiter') => {
    const tableId = selectedTableId || queryTable;
    if (!tableId) {
      toast.error('Table is not selected');
      return;
    }
    setCallingWaiter(true);
    try {
      await api('/api/public/restaurant/call-waiter', {
        method: 'POST',
        body: {
          table_id: tableId,
          table_name: searchParams.get('table_name') || `Table #${tableId}`,
          request_type: type,
        },
      });
      const msgs = {
        waiter: lang === 'ur' ? '🔔 ویٹر طلب کر لیا گیا ہے! عملہ آپ کی میز پر آ رہا ہے۔' : '🔔 Waiter called! Staff is on the way.',
        water: lang === 'ur' ? '💧 پینے کا پانی طلب کر لیا گیا ہے۔' : '💧 Fresh water requested.',
        bill: lang === 'ur' ? '🧾 کیشئر کو بل بھجوانے کی اطلاع دے دی گئی ہے۔' : '🧾 Bill requested from Cashier.',
      };
      toast.success(msgs[type] || 'Request sent to counter!');
    } catch (err) {
      toast.error(err.message || 'Failed to call waiter');
    } finally {
      setCallingWaiter(false);
    }
  };

  // Submit Order
  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      toast.error('Your cart is empty');
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      toast.error(lang === 'ur' ? 'ڈیلیوری کا پتہ درج کریں۔' : 'Please enter your delivery street address');
      return;
    }
    if (orderType === 'delivery' && !customerPhone.trim()) {
      toast.error(lang === 'ur' ? 'ڈیلیوری کے لیے اپنا موبائل نمبر درج کریں۔' : 'Please enter your mobile phone number for delivery');
      return;
    }

    setSubmitting(true);
    try {
      const activeTableName = searchParams.get('table_name') || '';
      const fallbackName = orderType === 'dinein' ? (activeTableName || `Table #${selectedTableId || queryTable || ''}`) : 'Online Customer';
      const payload = {
        order_type: orderType,
        customer_name: customerName.trim() || fallbackName,
        customer_phone: customerPhone.trim() || (orderType === 'dinein' ? 'Dine-In' : 'Direct'),
        table_name: activeTableName,
        delivery_address: deliveryAddress,
        delivery_lat: pinnedLocation?.lat || null,
        delivery_lng: pinnedLocation?.lng || null,
        cooking_notes: cookingNotes,
        payment_method: paymentMethod,
        table_id: orderType === 'dinein' ? selectedTableId || queryTable || null : null,
        room_id: orderType === 'room_service' ? selectedRoomId || null : null,
        items: cart.map((it) => ({
          product_id: it.product_id,
          product_name: it.product_name,
          qty: it.qty,
          rate: it.rate,
        })),
      };

      const res = await api('/api/public/restaurant/order', {
        method: 'POST',
        body: payload,
      });

      if (res && res.ok) {
        setPlacedOrder(res);
        setCart([]);
        setCartOpen(false);
        toast.success(lang === 'ur' ? 'آرڈر کامیابی سے بک ہو گیا!' : 'Order Placed Successfully!');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  const resolveImg = (url) => {
    if (!url) return '';
    return url.startsWith('http') || url.startsWith('data:') ? url : `${API_BASE}${url}`;
  };

  return (
    <div className="preserve-dark min-h-dvh bg-slate-950 text-white font-sans selection:bg-amber-500 selection:text-black">
      {/* 1. TOP HERO & RESTAURANT BANNER */}
      <header className="relative bg-gradient-to-b from-slate-900 via-slate-900/90 to-slate-950 border-b border-slate-800/80 pb-6 pt-5 px-4 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {store.logo ? (
              <img
                src={resolveImg(store.logo)}
                alt="Logo"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-amber-500/40 shadow-xl shadow-amber-500/10"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-600 flex items-center justify-center text-3xl shadow-xl shadow-amber-500/20 font-black text-slate-950">
                🍽️
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {store.name || 'Royal Food & Hotel'}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                  {t('Open Now • Fresh & Halal', 'کھلا ہے • تازہ و حلال')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                <IconMapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{store.address || 'City Center, Main Boulevard'}</span>
              </p>
              {store.phone && (
                <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <IconPhone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <a href={`tel:${store.phone}`} className="font-mono hover:text-white transition">
                    {store.phone}
                  </a>
                </p>
              )}
            </div>
          </div>

          {/* Quick Track Existing Order Button */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/track')}
              className="px-4 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-amber-400 border border-amber-500/30 text-xs font-bold flex items-center gap-2 transition active:scale-95 cursor-pointer shadow-lg shadow-black/40"
            >
              <IconTruck className="w-4 h-4 text-amber-400" />
              <span>{t('Track Existing Order (آرڈر ٹریک کریں)', 'آرڈر لائیو ٹریک کریں')}</span>
            </button>
          </div>
        </div>

        {/* Table QR Linked Banner */}
        {queryTable && (
          <div className="max-w-6xl mx-auto mt-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-indigo-500/20 to-emerald-500/20 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-lg">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">📱🍽️</span>
              <div>
                <span className="font-extrabold text-amber-300">
                  {lang === 'ur' ? 'ٹیبل کیو آر منسلک ہے' : 'Table QR Code Scanned'}: {searchParams.get('table_name') || `Table #${queryTable}`}
                </span>
                <p className="text-[11px] text-slate-300">
                  {lang === 'ur'
                    ? 'آپ ٹیبل پر تشریف فرما ہیں۔ آپ کا آرڈر فوری شیف کچن KDS کو موصول ہوگا۔'
                    : 'You are seated at this table. Your order will be sent directly to the kitchen KDS queue.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                disabled={callingWaiter}
                onClick={() => handleCallWaiter('waiter')}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1 shadow-sm transition active:scale-95 cursor-pointer disabled:opacity-50"
                title="Call Waiter to your table"
              >
                <span>🛎️</span>
                <span>{lang === 'ur' ? 'ویٹر بلائیں' : 'Call Waiter'}</span>
              </button>
              <button
                type="button"
                disabled={callingWaiter}
                onClick={() => handleCallWaiter('water')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold text-[11px] flex items-center gap-1 border border-cyan-500/30 transition active:scale-95 cursor-pointer disabled:opacity-50"
                title="Request Fresh Water"
              >
                <span>💧</span>
                <span>{lang === 'ur' ? 'پانی' : 'Water'}</span>
              </button>
              <button
                type="button"
                disabled={callingWaiter}
                onClick={() => handleCallWaiter('bill')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[11px] flex items-center gap-1 border border-emerald-500/30 transition active:scale-95 cursor-pointer disabled:opacity-50"
                title="Request bill from Cashier"
              >
                <span>🧾</span>
                <span>{lang === 'ur' ? 'بل منگوائیں' : 'Bill'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. ORDER TYPE SELECTOR PILLS */}
        <div className="max-w-6xl mx-auto mt-6">
          <div className="p-1 rounded-2xl bg-slate-900 border border-slate-800 inline-flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setOrderType('delivery')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                orderType === 'delivery'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>🛵</span>
              <span>{t('Home Delivery (ہوم ڈیلیوری)', 'ہوم ڈیلیوری')}</span>
            </button>

            <button
              type="button"
              onClick={() => setOrderType('room_service')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                orderType === 'room_service'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>🛎️</span>
              <span>{t('Hotel Room Service (روم سروس)', 'ہوٹل روم سروس')}</span>
            </button>

            <button
              type="button"
              onClick={() => setOrderType('dinein')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                orderType === 'dinein'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>🍽️</span>
              <span>{t('Dine-In Table (ٹیبل آرڈر)', 'ٹیبل آرڈر')}</span>
            </button>

            <button
              type="button"
              onClick={() => setOrderType('takeaway')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                orderType === 'takeaway'
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>🛍️</span>
              <span>{t('Takeaway / Pickup (پارسل)', 'پارسل / ٹیک اوے')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* 3. SEARCH & CATEGORY FILTER BAR */}
      <div className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 py-3.5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative w-full sm:w-72">
            <IconSearch className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('Search food, burgers, karahi...', 'کھانا، پیزا، برگر، کڑاہی تلاش کریں...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl ps-10 pe-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
              >
                <IconX className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full pb-1 sm:pb-0 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-white text-slate-950 font-black'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {t('All Dishes', 'تمام مینو')}
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCategory(c)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  selectedCategory === c
                    ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4. PRODUCTS FOOD GRID */}
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-6 pb-32">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-44 rounded-2xl bg-slate-900 animate-pulse border border-slate-800"></div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="text-center py-20 bg-slate-900/50 rounded-3xl border border-slate-800 space-y-3">
            <div className="text-5xl opacity-40">🍔</div>
            <h3 className="text-base font-bold text-slate-300">
              {t('No food items found matching your search.', 'کوئی آئٹم نہیں ملا۔')}
            </h3>
            <p className="text-xs text-slate-500">
              {t('Try searching for another dish or clear filter.', 'کوئی دوسرا نام تلاش کریں یا فلٹر ختم کریں۔')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProducts.map((p) => {
              const inCart = cart.find((it) => it.product_id === p.id);
              const price = Number(p.sale_price || p.price || 0);

              return (
                <div
                  key={p.id}
                  className="bg-slate-900/80 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 flex flex-col justify-between transition-all hover:shadow-xl hover:shadow-black/60 group"
                >
                  <div className="flex gap-3.5">
                    {p.image_url ? (
                      <img
                        src={resolveImg(p.image_url)}
                        alt={p.name}
                        className="w-20 h-20 rounded-xl object-cover border border-slate-800 shrink-0 group-hover:scale-105 transition"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-3xl shrink-0 group-hover:scale-105 transition">
                        🍲
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-[10px] font-mono uppercase text-amber-400 font-bold block truncate">
                        {p.category_name || 'Delicious'}
                      </span>
                      <h4 className="text-sm font-bold text-white leading-tight truncate mt-0.5">
                        {p.name}
                      </h4>
                      {p.name_ur && (
                        <p className="text-xs text-slate-400 font-serif leading-tight truncate mt-0.5">
                          {p.name_ur}
                        </p>
                      )}
                      <div className="mt-2 text-sm font-mono font-black text-emerald-400">
                        {currSym} {price.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">
                      {p.stock_qty !== undefined && p.stock_qty > 0 ? (
                        <span className="text-emerald-500 font-bold">● {t('Available', 'دستیاب ہے')}</span>
                      ) : (
                        <span>{t('Made to order', 'تازہ تیار ہوگا')}</span>
                      )}
                    </span>

                    {inCart ? (
                      <div className="flex items-center gap-2 bg-slate-950 border border-amber-500/30 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => updateQty(p.id, -1)}
                          className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs cursor-pointer"
                        >
                          -
                        </button>
                        <span className="font-mono font-black text-xs px-1 text-amber-400">
                          {inCart.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(p.id, 1)}
                          className="w-6 h-6 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center justify-center text-xs cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(p)}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 text-xs font-black transition cursor-pointer flex items-center gap-1 active:scale-95"
                      >
                        <IconPlus className="w-3.5 h-3.5" />
                        <span>{t('Add', 'شامل کریں')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* 5. FLOATING CART FOOTER BAR (WHEN CART HAS ITEMS) */}
      {cart.length > 0 && !cartOpen && (
        <div className="fixed bottom-4 inset-x-4 max-w-xl mx-auto z-40 animate-bounce-subtle">
          <button
            onClick={() => setCartOpen(true)}
            className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black p-4 rounded-2xl shadow-2xl shadow-amber-500/30 flex items-center justify-between cursor-pointer transition active:scale-[0.98]"
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center font-mono font-black text-sm">
                {totalCartCount}
              </span>
              <span className="text-sm uppercase tracking-wide">
                {t('View Order Cart', 'آرڈر کی تفصیل دیکھیں')}
              </span>
            </div>
            <div className="text-base font-mono font-black">
              {currSym} {grandTotal.toLocaleString()} →
            </div>
          </button>
        </div>
      )}

      {/* 6. CART & CHECKOUT SLIDE-OVER DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-md bg-slate-900 border-s border-slate-800 h-full flex flex-col justify-between overflow-y-auto p-4 sm:p-6 shadow-2xl">
            {/* Header */}
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🛍️</span>
                  <h3 className="font-black text-base text-white">
                    {t('Your Food Order', 'آپ کا آرڈر')}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-mono text-xs font-bold">
                    {totalCartCount} items
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <IconX className="w-4 h-4" />
                </button>
              </div>

              {/* Items List */}
              <div className="py-4 space-y-3 max-h-56 overflow-y-auto divide-y divide-slate-800/60">
                {cart.map((item) => (
                  <div key={item.product_id} className="pt-2.5 first:pt-0 flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h5 className="font-bold text-xs text-white truncate">{item.product_name}</h5>
                      <span className="text-[11px] font-mono text-slate-400">
                        {currSym} {item.rate.toLocaleString()} each
                      </span>
                    </div>

                    <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQty(item.product_id, -1)}
                        className="w-5 h-5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs cursor-pointer"
                      >
                        -
                      </button>
                      <span className="font-mono font-black text-xs px-1 text-amber-400">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.product_id, 1)}
                        className="w-5 h-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center justify-center text-xs cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <span className="font-mono font-black text-xs text-emerald-400 w-16 text-end">
                      {currSym} {(item.rate * item.qty).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              {/* Checkout Form */}
              <form id="orderForm" onSubmit={handlePlaceOrder} className="space-y-3 pt-3 border-t border-slate-800">
                {/* Mode Selector */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide block mb-1">
                    {t('Order Type (آرڈر کی نوعیت)', 'آرڈر کی نوعیت')}
                  </label>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none"
                  >
                    <option value="delivery">🛵 Home Delivery (ہوم ڈیلیوری)</option>
                    <option value="room_service">🛎️ Hotel Room Service (ہوٹل روم سروس)</option>
                    <option value="dinein">🍽️ Table Dine-In (ٹیبل آرڈر)</option>
                    <option value="takeaway">🛍️ Takeaway / Parcel (پارسل)</option>
                  </select>
                </div>

                {/* Specifics based on orderType */}
                {orderType === 'room_service' && (
                  <div>
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide block mb-1">
                      {t('Select Room Number (کمرہ نمبر)', 'کمرہ نمبر منتخب کریں')}
                    </label>
                    <select
                      value={selectedRoomId}
                      onChange={(e) => setSelectedRoomId(e.target.value)}
                      className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                      required
                    >
                      <option value="">{t('Choose Room Number...', 'کمرہ نمبر منتخب کریں...')}</option>
                      {rooms.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          Room #{rm.number} {rm.type ? `(${rm.type})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {orderType === 'dinein' && (
                  <div>
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide block mb-1">
                      {t('Select Table (ٹیبل نمبر)', 'ٹیبل نمبر منتخب کریں')}
                    </label>
                    <select
                      value={selectedTableId}
                      onChange={(e) => setSelectedTableId(e.target.value)}
                      className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                      required
                    >
                      <option value="">{t('Choose Table...', 'ٹیبل منتخب کریں...')}</option>
                      {tables.map((tb) => (
                        <option key={tb.id} value={tb.id}>
                          {tb.name} {tb.zone ? `(${tb.zone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-400 block mb-1">
                      {t('Your Name', 'آپ کا نام')}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Asad Khan"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-400 block mb-1">
                      {t('Mobile Number', 'موبائل فون')}
                    </label>
                    <input
                      type="tel"
                      placeholder="0300-1234567"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>

                {orderType === 'delivery' && (
                  <div className="space-y-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-400 block mb-1">
                        {t('Delivery Street Address', 'گھر کا مکمل پتہ')}
                      </label>
                      <textarea
                        rows={2}
                        placeholder="House #, Street #, Sector / Area, Landmark"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        required
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white outline-none resize-none leading-relaxed"
                      />
                    </div>

                    {/* GPS Pin Button */}
                    <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-300 block">
                          📍 {t('Live Rider GPS Pin', 'رائیڈر کے لیے لائیو لوکیشن')}
                        </span>
                        <span className="text-[10px] text-slate-500 block truncate">
                          {pinnedLocation
                            ? `Pinned: ${pinnedLocation.lat.toFixed(4)}, ${pinnedLocation.lng.toFixed(4)}`
                            : t('Pin location so rider reaches fast', 'لوکیشن پن کریں تاکہ رائیڈر درست پہنچے')}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handlePinLocation}
                        disabled={locating}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer shrink-0 ${
                          pinnedLocation
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-md shadow-amber-500/20'
                        }`}
                      >
                        {locating
                          ? t('Locating...', 'لوکیشن ڈھونڈ رہا ہے...')
                          : pinnedLocation
                          ? t('✓ Pinned', '✓ لوکیشن پن ہو گئی')
                          : t('Pin GPS', 'لوکیشن پن کریں')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Cooking Instructions */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {t('Cooking Notes / خاص ہدایات', 'کوکنگ ہدایات (اختیاری)')}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Less spicy, extra sauce, don't ring bell"
                    value={cookingNotes}
                    onChange={(e) => setCookingNotes(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>

                {/* Payment Method */}
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {t('Payment Mode', 'ادائیگی کا طریقہ')}
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none"
                  >
                    <option value="cod">💵 Cash on Delivery (کیش آن ڈیلیوری)</option>
                    <option value="jazzcash">📱 JazzCash / Easypaisa (آن لائن والٹ)</option>
                    <option value="card">💳 Credit / Debit Card (کارڈ)</option>
                    {orderType === 'room_service' && (
                      <option value="room_folio">🏨 Charge to Room Folio (کمرے کے بل میں شامل کریں)</option>
                    )}
                  </select>
                </div>
              </form>
            </div>

            {/* Financial Summary & Confirm Button */}
            <div className="pt-4 border-t border-slate-800 space-y-3 mt-4">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>{t('Subtotal', 'آئٹمز رقم')}</span>
                  <span className="font-mono">{currSym} {subtotal.toLocaleString()}</span>
                </div>
                {orderType === 'delivery' && (
                  <div className="flex justify-between text-slate-400">
                    <span>{t('Delivery Charges', 'ڈیلیوری چارجز')}</span>
                    <span className="font-mono">
                      {deliveryFee === 0 ? (
                        <span className="text-emerald-400 font-bold uppercase">{t('FREE', 'مفت')}</span>
                      ) : (
                        `${currSym} ${deliveryFee}`
                      )}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-white pt-2 border-t border-slate-800">
                  <span>{t('Net Payable', 'کل واجب الادا')}</span>
                  <span className="font-mono text-amber-400">
                    {currSym} {grandTotal.toLocaleString()}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                form="orderForm"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-black text-sm shadow-xl shadow-amber-500/25 transition active:scale-[0.98] cursor-pointer disabled:opacity-50"
              >
                {submitting ? t('Sending Order to Kitchen...', 'کچن میں آرڈر جا رہا ہے...') : t('Place Order Now (آرڈر بھیجیں)', 'آرڈر کنفرم کریں')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. ORDER PLACED SUCCESS MODAL (WITH LIVE TRACKING LINK) */}
      {placedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center text-3xl mx-auto shadow-lg shadow-emerald-500/20">
              ✓
            </div>

            <div className="space-y-1">
              <span className="px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 font-mono font-black text-xs">
                {placedOrder.order_no}
              </span>
              <h3 className="text-lg font-black text-white pt-2">
                {t('Order Received at Kitchen!', 'کھانا کچن میں تیار ہونا شروع!')}
              </h3>
              <p className="text-xs text-slate-400">
                {t('Your order has been notified to the chef and delivery dispatch team.', 'شیف کو آرڈر موصول ہو چکا ہے۔')}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-2 text-slate-300">
              <div className="flex justify-between">
                <span>{t('Total Bill Amount:', 'کل رقم:')}</span>
                <strong className="text-amber-400 font-mono text-sm">
                  {currSym} {placedOrder.total_amount?.toLocaleString()}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>{t('Status:', 'حیثیت:')}</span>
                <span className="text-emerald-400 font-bold uppercase">{t('Cooking in Kitchen', 'کچن میں تیاری جاری ہے')}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              {placedOrder.order_type === 'dinein' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPlacedOrder(null)}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition active:scale-95 cursor-pointer"
                  >
                    <span>➕</span>
                    <span>{lang === 'ur' ? 'مزید آئٹمز / مشروبات شامل کریں' : 'Add More Dishes / Drinks'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={callingWaiter}
                      onClick={() => handleCallWaiter('waiter')}
                      className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold transition flex items-center justify-center gap-1 border border-amber-500/30"
                    >
                      <span>🛎️</span>
                      <span>{lang === 'ur' ? 'ویٹر بلائیں' : 'Call Waiter'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={callingWaiter}
                      onClick={() => handleCallWaiter('bill')}
                      className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold transition flex items-center justify-center gap-1 border border-emerald-500/30"
                    >
                      <span>🧾</span>
                      <span>{lang === 'ur' ? 'بل منگوائیں' : 'Request Bill'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate(`/track/${placedOrder.tracking_token || placedOrder.order_no}`)}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 transition active:scale-95 cursor-pointer"
                  >
                    <span>🔴</span>
                    <span>{t('Track Live Delivery on Map (لائیو نقشہ دیکھیں)', 'لائیو رائیڈر لوکیشن ٹریک کریں')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlacedOrder(null)}
                    className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-bold cursor-pointer"
                  >
                    {t('Back to Menu', 'واپس مینو پر جائیں')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
