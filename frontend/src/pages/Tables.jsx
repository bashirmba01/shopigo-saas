/* NAV: path=/tables labelKey=nav.tables roles=admin,manager,cashier packs=restaurant */
/* I18N: {"en": {"nav.tables": "Tables", "tables.title": "Tables", "tables.newOrder": "New order", "tables.bill": "Bill", "tables.free": "Free", "tables.occupied": "Occupied", "tables.dirty": "Dirty", "tables.markDirty": "Mark dirty", "tables.markClean": "Mark clean", "tables.addItems": "Add items", "tables.merge": "Merge", "tables.mergeInto": "Merge into which table?", "tables.printBill": "Print bill", "tables.searchProducts": "Search products…", "tables.sendToKitchen": "Send to kitchen", "tables.orderSent": "Order sent to kitchen", "tables.billPaid": "Bill paid", "tables.tendered": "Tendered", "tables.change": "Change", "tables.cash": "Cash", "tables.card": "Card", "tables.total": "Total", "tables.items": "Items", "tables.notes": "Note", "tables.notePh": "e.g. no spice, extra cheese", "tables.noProducts": "No products found", "tables.empty": "No tables yet", "tables.emptyHint": "Add tables from Settings to see the floor map here.", "tables.enablePack": "Restaurant pack is not enabled. Enable it in Settings → Pack.", "tables.noTarget": "No other occupied table", "tables.merged": "Tables merged", "tables.seats": "seats", "tables.running": "Running bill", "tables.kot": "Order", "tables.addedToKot": "Items added to order", "tables.billTitle": "Table bill", "tables.tableFreed": "Table freed"}, "ur": {"nav.tables": "میز", "tables.title": "میز", "tables.newOrder": "نیا آرڈر", "tables.bill": "بل", "tables.free": "خالی", "tables.occupied": "مصروف", "tables.dirty": "گندی", "tables.markDirty": "گندی کریں", "tables.markClean": "صاف کریں", "tables.addItems": "آئٹمز شامل کریں", "tables.merge": "ضم کریں", "tables.mergeInto": "کس ٹیبل میں ضم کریں؟", "tables.printBill": "بل پرنٹ کریں", "tables.searchProducts": "پروڈکٹس تلاش کریں…", "tables.sendToKitchen": "کچن کو بھیجیں", "tables.orderSent": "آرڈر کچن کو بھیج دیا گیا", "tables.billPaid": "بل ادا کر دیا گیا", "tables.tendered": "وصول شدہ", "tables.change": "باقی", "tables.cash": "نقد", "tables.card": "کارڈ", "tables.total": "کل", "tables.items": "آئٹمز", "tables.notes": "نوٹ", "tables.notePh": "مثلاً بغیر مصالحہ", "tables.noProducts": "کوئی پروڈکٹ نہیں ملی", "tables.empty": "ابھی کوئی میز نہیں", "tables.emptyHint": "فرش کا نقشہ یہاں دیکھنے کے لیے سیٹنگز سے میزیں شامل کریں۔", "tables.enablePack": "ریسٹورنٹ پیک فعال نہیں ہے۔ سیٹنگز → پیک میں اسے فعال کریں۔", "tables.noTarget": "کوئی اور مصروف ٹیبل نہیں", "tables.merged": "ٹیبلیں ضم کر دی گئیں", "tables.seats": "نشستیں", "tables.running": "چل رہا بل", "tables.kot": "آرڈر", "tables.addedToKot": "آئٹمز آرڈر میں شامل کر دیے گئے", "tables.billTitle": "ٹیبل کا بل", "tables.tableFreed": "ٹیبل خالی کر دی گئی"}} */

import { useEffect, useMemo, useState, useRef } from 'react';
import { api, settingsApi, productsApi, fmtRs } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { chimeNew } from '../chime';
import {
  Button, Input, Field, Select, Modal, Skeleton, EmptyState, Badge, cx,
} from '../components/ui';
import {
  IconPlus, IconMinus, IconSearch, IconPrint, IconX, IconCash, IconCard, IconCheck,
} from '../components/icons';

const PACK = 'restaurant';

// ---------------- Pack gate ----------------
function PackGate({ children }) {
  const { t } = useLang();
  const [pack, setPack] = useState(undefined);
  useEffect(() => {
    let alive = true;
    settingsApi
      .get()
      .then((s) => alive && setPack(s?.business_pack ?? null))
      .catch(() => alive && setPack(null));
    return () => { alive = false; };
  }, []);
  if (pack === undefined) return <Skeleton className="h-48" />;
  if (pack !== PACK && pack !== 'campus' && pack !== 'all') {
    return (
      <EmptyState
        icon={<IconCheck className="w-7 h-7" />}
        title={t('tables.title')}
        message={t('tables.enablePack')}
      />
    );
  }
  return children;
}

// ---------------- Helpers ----------------
function mmss(since) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 1000));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const kotTotal = (k) => (k.items || []).reduce((s, it) => s + Number(it.qty) * Number(it.rate), 0);

// ---------------- Product picker (shared by new-order + add-items) ----------------
function ProductPicker({ products, onAdd }) {
  const { t } = useLang();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return products.slice(0, 60);
    return products
      .filter((p) =>
        [p.name, p.name_ur, p.sku, p.barcode]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle))
      )
      .slice(0, 60);
  }, [products, q]);
  return (
    <div>
      <div className="relative mb-3">
        <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('tables.searchProducts')}
          className="ps-10"
        />
      </div>
      <div className="max-h-64 overflow-y-auto grid grid-cols-2 gap-2">
        {filtered.map((p) => {
          const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
          return (
            <div
              key={p.id}
              className="card p-2.5 text-start hover:border-accent transition flex flex-col justify-between"
            >
              <div className="text-sm font-bold truncate">{p.name}</div>
              {hasVariants ? (
                <div className="mt-2 space-y-1">
                  {p.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onAdd(p, v)}
                      className="w-full px-2 py-1 rounded-[6px] bg-accent/10 hover:bg-accent hover:text-white text-accent-dark dark:text-accent-strong font-semibold text-xs flex justify-between items-center transition"
                    >
                      <span className="truncate">{v.variant_name}</span>
                      <span className="font-mono font-bold ms-1">{fmtRs(v.price ?? p.sale_rate)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onAdd(p, null)}
                  className="w-full mt-1 flex justify-between items-center text-start"
                >
                  <span className="text-xs text-muted font-mono">{fmtRs(p.sale_rate)}</span>
                  <span className="text-xs font-bold text-accent-strong">+ Add</span>
                </button>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <p className="col-span-2 text-center text-sm text-muted py-6">{t('tables.noProducts')}</p>
        )}
      </div>
    </div>
  );
}

// ---------------- Order lines editor ----------------
function LinesEditor({ lines, setLines }) {
  const { t } = useLang();
  const bump = (key, d) =>
    setLines((ls) =>
      ls.map((l) => (l.key === key ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0)
    );
  const setNote = (key, notes) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, notes } : l)));
  return (
    <div className="space-y-2">
      {lines.map((l) => (
        <div key={l.key} className="p-2.5 rounded-[8px] bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold truncate">{l.name}</div>
              <div className="text-xs font-mono text-muted">{fmtRs(l.rate)}</div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => bump(l.key, -1)} aria-label="decrease" className="w-8 h-8 grid place-items-center rounded-[8px] bg-white dark:bg-white/10 border border-line dark:border-white/10">
                <IconMinus className="w-4 h-4" />
              </button>
              <span className="w-7 text-center font-mono font-bold">{l.qty}</span>
              <button onClick={() => bump(l.key, 1)} aria-label="increase" className="w-8 h-8 grid place-items-center rounded-[8px] bg-white dark:bg-white/10 border border-line dark:border-white/10">
                <IconPlus className="w-4 h-4" />
              </button>
            </div>
            <div className="w-20 text-end font-mono font-bold text-[15px]">{fmtRs(l.qty * l.rate)}</div>
          </div>
          <Input
            value={l.notes || ''}
            onChange={(e) => setNote(l.key, e.target.value)}
            placeholder={t('tables.notePh')}
            className="!min-h-[36px] !text-xs mt-2"
          />
        </div>
      ))}
    </div>
  );
}

// ================= Main page =================
export default function Tables() {
  return (
    <PackGate>
      <TablesInner />
    </PackGate>
  );
}

function TablesInner() {
  const { t, lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const [tables, setTables] = useState([]);
  const [kots, setKots] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  const [orderFor, setOrderFor] = useState(null); // table for new-order modal
  const [lines, setLines] = useState([]);
  const [sending, setSending] = useState(false);

  const [billFor, setBillFor] = useState(null); // table for bill drawer
  const [adding, setAdding] = useState(false);
  const [addLines, setAddLines] = useState([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTarget, setMergeTarget] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [tendered, setTendered] = useState('');
  const [paying, setPaying] = useState(false);
  const [billSale, setBillSale] = useState(null);

  // Charge-to-room picker
  const [roomChargeOpen, setRoomChargeOpen] = useState(false);
  const [occupiedRooms, setOccupiedRooms] = useState([]);
  // Transfer: single KOT -> another table
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferKot, setTransferKot] = useState(null);
  const [transferTarget, setTransferTarget] = useState('');
  // Split bill: select items -> separate sale
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitSel, setSplitSel] = useState({});

  // Table QR Self-Ordering State
  const [qrFor, setQrFor] = useState(null);
  const [printAllTentCards, setPrintAllTentCards] = useState(false);
  const [restaurantName, setRestaurantName] = useState('Restaurant');

  // Waiter Tablet Mode State (ویٹر آرڈر پیڈ)
  const [waiterMode, setWaiterMode] = useState(false);
  const [selectedWaiterTable, setSelectedWaiterTable] = useState(null);
  const [waiterLines, setWaiterLines] = useState([]);
  const [waiterCat, setWaiterCat] = useState('all');
  const [waiterSearch, setWaiterSearch] = useState('');
  const [waiterSending, setWaiterSending] = useState(false);
  const [showPrevKots, setShowPrevKots] = useState(false);

  // Incoming Order Audio Chime & Waiter Service Call Tracking
  const prevKotIds = useRef(null);
  const prevAlertIds = useRef(null);
  const [waiterAlerts, setWaiterAlerts] = useState([]);

  const load = async () => {
    try {
      const [ts, ks, notifRes] = await Promise.all([
        api('/api/tables').catch(() => []),
        api('/api/kot?status=').catch(() => []),
        api('/api/notifications').catch(() => ({ data: [] })),
      ]);
      const fetchedTables = Array.isArray(ts) ? ts : ts?.data || [];
      const fetchedKots = Array.isArray(ks) ? ks : ks?.data || [];
      const notifs = Array.isArray(notifRes?.data) ? notifRes.data : [];

      setTables(fetchedTables);
      setKots(fetchedKots);

      const unreadAlerts = notifs.filter((n) => n.type === 'table_call_waiter' && !n.is_read);
      setWaiterAlerts(unreadAlerts);

      // Chime and notify if a new KOT arrives from Table QR, Tablet or Waiter
      if (prevKotIds.current !== null) {
        const newKots = fetchedKots.filter((k) => !prevKotIds.current.has(k.id));
        if (newKots.length > 0) {
          try { chimeNew(); } catch {}
          const first = newKots[0];
          const matchedTb = fetchedTables.find((t) => t.id === first.table_id);
          const tbTitle = matchedTb ? matchedTb.name : first.order_no || `Order #${first.id}`;
          toast.success(`نیا آرڈر کچن اور کاؤنٹر پر موصول ہوا! (${tbTitle})`);
        }
      }
      prevKotIds.current = new Set(fetchedKots.map((k) => k.id));

      // Chime and notify if customer requested waiter/water/bill from table
      if (prevAlertIds.current !== null) {
        const newAlerts = unreadAlerts.filter((a) => !prevAlertIds.current.has(a.id));
        if (newAlerts.length > 0) {
          try { chimeNew(); } catch {}
          toast.info(newAlerts[0].title || '🛎️ ویٹر سروس طلب کی گئی!');
        }
      }
      prevAlertIds.current = new Set(unreadAlerts.map((a) => a.id));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const prods = await productsApi.list().catch(() => []);
        if (alive) setProducts(Array.isArray(prods) ? prods : prods?.data || []);
        if (alive) await load();
        const sets = await settingsApi.get().catch(() => null);
        if (alive && sets) setRestaurantName(sets.business_name || sets.shop_name || 'Restaurant');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    // Real-time 4-second polling for active tables, incoming KOTs & waiter bells
    const pollInterval = setInterval(() => {
      if (alive) {
        setNow(Date.now());
        load();
      }
    }, 4000);
    return () => {
      alive = false;
      clearInterval(pollInterval);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const markAlertRead = async (alertId) => {
    try {
      await api(`/api/notifications/${alertId}/read`, { method: 'POST' });
      setWaiterAlerts((prev) => prev.filter((a) => a.id !== alertId));
      toast.success('درخواست حل کر دی گئی');
    } catch {
      // Ignore
    }
  };

  const waiterAlertsByTable = useMemo(() => {
    const map = {};
    (waiterAlerts || []).forEach((a) => {
      const matched = tables.find((tb) =>
        (a.title && a.title.includes(tb.name)) ||
        (a.body && a.body.includes(tb.name)) ||
        (a.title && a.title.includes(`Table #${tb.id}`))
      );
      if (matched) {
        map[matched.id] = a;
      }
    });
    return map;
  }, [waiterAlerts, tables]);

  // Categories extracted from products
  const categories = useMemo(() => {
    const cats = new Set();
    products.forEach((p) => {
      const c = p.category || p.category_name;
      if (c) cats.add(c);
    });
    return ['all', ...Array.from(cats)];
  }, [products]);

  // Filtered products for Waiter Tablet Pad
  const waiterFilteredProducts = useMemo(() => {
    let list = products;
    if (waiterCat !== 'all') {
      list = list.filter((p) => (p.category || p.category_name) === waiterCat);
    }
    if (waiterSearch.trim()) {
      const q = waiterSearch.trim().toLowerCase();
      list = list.filter((p) =>
        [p.name, p.name_ur, p.sku, p.barcode].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
      );
    }
    return list.slice(0, 80);
  }, [products, waiterCat, waiterSearch]);

  const PRESET_COOKING_NOTES = [
    { label: '🌶️ Extra Spicy (تیز مرچ)', val: 'Extra Spicy' },
    { label: '🚫 Mild / No Spicy (بغیر مرچ)', val: 'No Spicy / Mild' },
    { label: '🧈 Extra Butter / Roghani (مکھن)', val: 'Extra Butter/Roghani' },
    { label: '⚡ Urgent Serving (فوری پیش کریں)', val: 'Urgent Serving' },
    { label: '🥤 Serve Drinks First (ڈرنکس پہلے)', val: 'Serve Drinks First' },
    { label: '🍴 Extra Cutlery (پلیٹیں)', val: 'Extra Plates & Cutlery' },
  ];

  const addWaiterLine = (p, variant = null) => {
    const rate = variant && variant.price !== null && variant.price !== '' ? Number(variant.price) : Number(p.sale_rate) || 0;
    const name = variant ? `${p.name} (${variant.variant_name})` : p.name;
    const key = `${p.id}:${variant?.id || 'std'}`;
    setWaiterLines((ls) => {
      const ex = ls.find((l) => l.key === key);
      if (ex) return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { key, product_id: p.id, variant_id: variant?.id || null, name, rate, qty: 1, notes: '' }];
    });
  };

  const appendPresetNote = (noteText) => {
    if (!waiterLines.length) return;
    setWaiterLines((ls) => {
      const lastIdx = ls.length - 1;
      const last = ls[lastIdx];
      const newNotes = last.notes ? `${last.notes}, ${noteText}` : noteText;
      return ls.map((l, i) => (i === lastIdx ? { ...l, notes: newNotes } : l));
    });
  };

  const sendWaiterOrder = async () => {
    if (!selectedWaiterTable || !waiterLines.length || waiterSending) return;
    setWaiterSending(true);
    try {
      await api('/api/kot', {
        method: 'POST',
        body: {
          table_id: selectedWaiterTable.id,
          order_type: 'dine-in',
          items: waiterLines.map((l) => ({
            product_id: l.product_id,
            product_name: l.name,
            qty: l.qty,
            rate: l.rate,
            notes: l.notes || undefined,
          })),
        },
      });
      try { chimeNew(); } catch {}
      toast.success(`${selectedWaiterTable.name} کا آرڈر کچن KDS اور کاؤنٹر پر بھیج دیا گیا!`);
      setWaiterLines([]);
      await load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setWaiterSending(false);
    }
  };

  const kotByTable = useMemo(() => {
    const m = {};
    kots.forEach((k) => {
      if (!['new', 'preparing', 'ready'].includes(k.status)) return;
      (m[k.table_id] = m[k.table_id] || []).push(k);
    });
    return m;
  }, [kots]);

  const zones = useMemo(() => {
    const m = {};
    tables.forEach((tb) => {
      const z = tb.zone || 'Main';
      (m[z] = m[z] || []).push(tb);
    });
    return m;
  }, [tables]);

  // ---- New order ----
  const openOrder = (table) => {
    setOrderFor(table);
    setLines([]);
  };
  const addLine = (p, variant = null) => {
    const rate = variant && variant.price !== null && variant.price !== '' ? Number(variant.price) : Number(p.sale_rate) || 0;
    const name = variant ? `${p.name} (${variant.variant_name})` : p.name;
    const key = `${p.id}:${variant?.id || 'std'}`;
    setLines((ls) => {
      const ex = ls.find((l) => l.key === key);
      if (ex) return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { key, product_id: p.id, variant_id: variant?.id || null, name, rate, qty: 1, notes: '' }];
    });
  };
  const sendOrder = async () => {
    if (!orderFor || !lines.length || sending) return;
    setSending(true);
    try {
      await api('/api/kot', {
        method: 'POST',
        body: {
          table_id: orderFor.id,
          order_type: 'dine-in',
          items: lines.map((l) => ({
            product_id: l.product_id,
            product_name: l.name,
            qty: l.qty,
            rate: l.rate,
            notes: l.notes || undefined,
          })),
        },
      });
      toast.success(t('tables.orderSent'));
      setOrderFor(null);
      setLines([]);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  // ---- Table status ----
  const setStatus = async (table, status) => {
    try {
      await api(`/api/tables/${table.id}`, { method: 'PUT', body: { status } });
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  // ---- Standalone occupy (seat guests without an order yet) ----
  const occupyTable = async (tb) => {
    try {
      await api(`/api/tables/${tb.id}/occupy`, { method: 'POST' });
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  // ---- Bill drawer ----
  const openBill = (table) => {
    setBillFor(table);
    setAdding(false);
    setAddLines([]);
    setPayMethod('cash');
    setTendered('');
    setBillSale(null);
    setSplitOpen(false);
    setSplitSel({});
    setTransferOpen(false);
  };
  const tableKots = billFor ? kotByTable[billFor.id] || [] : [];
  const billTotal = tableKots.reduce((s, k) => s + kotTotal(k), 0);
  const tenderedNum = Number(tendered) || 0;
  const change = Math.max(0, tenderedNum - billTotal);

  const sendMore = async () => {
    if (!billFor || !addLines.length) return;
    try {
      await api('/api/kot', {
        method: 'POST',
        body: {
          table_id: billFor.id,
          order_type: 'dine-in',
          items: addLines.map((l) => ({
            product_id: l.product_id,
            product_name: l.name,
            qty: l.qty,
            rate: l.rate,
            notes: l.notes || undefined,
          })),
        },
      });
      toast.success(t('tables.addedToKot'));
      setAdding(false);
      setAddLines([]);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const doMerge = async () => {
    if (!billFor || !mergeTarget) return;
    try {
      await api('/api/tables/merge', {
        method: 'POST',
        body: { from_table_id: billFor.id, to_table_id: Number(mergeTarget) },
      });
      toast.success(t('tables.merged'));
      setMergeOpen(false);
      setMergeTarget('');
      setBillFor(null);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  // ---- Transfer a single KOT to another table ----
  const openTransfer = (kot) => {
    setTransferKot(kot);
    setTransferTarget('');
    setTransferOpen(true);
  };
  const doTransfer = async () => {
    if (!transferKot || !transferTarget) return;
    try {
      await api('/api/tables/transfer', {
        method: 'POST',
        body: { kot_id: transferKot.id, to_table_id: Number(transferTarget) },
      });
      toast.success(t('tables.transferred'));
      setTransferOpen(false);
      setTransferKot(null);
      setTransferTarget('');
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  // ---- Split bill: selected items -> separate sale ----
  const toggleSplitItem = (key) => setSplitSel((prev) => ({ ...prev, [key]: !prev[key] }));
  const splitCount = Object.values(splitSel).filter(Boolean).length;
  const doSplitBill = async () => {
    if (!billFor || splitCount === 0 || paying) return;
    const byKot = {};
    Object.entries(splitSel).forEach(([key, on]) => {
      if (!on) return;
      const [kotId, idx] = key.split(':').map(Number);
      (byKot[kotId] = byKot[kotId] || []).push(idx);
    });
    const selections = Object.entries(byKot).map(([kot_id, indices]) => ({ kot_id: Number(kot_id), indices }));
    setPaying(true);
    try {
      const res = await api(`/api/tables/${billFor.id}/split-bill`, {
        method: 'POST',
        body: { selections, payment_method: payMethod, tendered: tenderedNum },
      });
      const sale = res?.sale || res;
      toast.success(t('tables.splitDone'));
      setBillSale({
        ...sale,
        _kots: selections.map((s) => ({
          items: (kotByTable[billFor.id] || [])
            .find((k) => k.id === s.kot_id)?.items
            ?.filter((_, i) => s.indices.includes(i)) || [],
        })),
        _table: billFor.name,
        _total: sale.total ?? 0,
        _method: payMethod,
      });
      setSplitOpen(false);
      setSplitSel({});
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  // ---- Generate bill: all open KOTs -> ONE sale -> table dirty ----
  const payBill = async (roomId = null) => {
    if (!billFor || !tableKots.length || paying) return;
    setPaying(true);
    try {
      const res = await api(`/api/tables/${billFor.id}/release-bill`, {
        method: 'POST',
        body: {
          payment_method: roomId ? 'room' : payMethod,
          tendered: roomId ? billTotal : tenderedNum,
          ...(roomId ? { room_id: roomId } : {}),
        },
      });
      const sale = res?.sale || res;
      toast.success(roomId ? t('tables.chargedRoom') : t('tables.billPaid'));
      setBillSale({ ...sale, _kots: tableKots, _table: billFor.name, _total: sale.total ?? billTotal, _method: roomId ? 'room' : payMethod });
      setRoomChargeOpen(false);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const openRoomCharge = async () => {
    setRoomChargeOpen(true);
    try {
      const data = await api('/api/rooms');
      const list = Array.isArray(data) ? data : data?.data || [];
      setOccupiedRooms(list.filter((r) => r.status === 'occupied'));
    } catch {
      setOccupiedRooms([]);
    }
  };

  const statusTone = (st) =>
    st === 'free'
      ? 'border-green-300 dark:border-green-500/30 bg-green-50 dark:bg-green-500/10'
      : st === 'occupied'
        ? 'border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10'
        : 'border-gray-300 dark:border-white/10 bg-gray-100 dark:bg-white/5';

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
      </div>
    );
  }

  if (tables.length === 0) {
    return (
      <EmptyState
        icon={<IconCheck className="w-7 h-7" />}
        title={t('tables.empty')}
        message={t('tables.emptyHint')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Table Floor Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#151b22] p-4 rounded-xl border border-line dark:border-white/10 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold text-[#111418] dark:text-gray-100 flex items-center gap-2">
              <span>🍽️</span>
              <span>{t('tables.title')}</span>
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-green-100 dark:bg-green-950/60 text-green-800 dark:text-green-300">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              لائیو سنک (Live 4s)
            </span>
          </div>
          <p className="text-xs text-muted mt-0.5">
            ریسٹورنٹ ٹیبل فلور میپ، ویٹر آرڈر پیڈ اور کیو آر سیلف آرڈرنگ سسٹم (Multi-Modal Smart Restaurant)
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="button"
            variant={waiterMode ? "primary" : "secondary"}
            onClick={() => {
              const next = !waiterMode;
              setWaiterMode(next);
              if (next && !selectedWaiterTable && tables.length > 0) {
                setSelectedWaiterTable(tables[0]);
              }
            }}
            className={cx(
              "text-xs font-bold flex items-center gap-1.5 shadow-sm transition",
              waiterMode ? "!bg-emerald-600 !text-white hover:!bg-emerald-700" : "hover:border-emerald-500 hover:text-emerald-700"
            )}
          >
            <span>📱</span>
            <span>{waiterMode ? 'واپس فلور میپ (Floor Map)' : 'ویٹر موڈ (Waiter Tablet Pad)'}</span>
          </Button>

          {tables.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPrintAllTentCards(true)}
              className="text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <span>🖨️</span>
              <span>پرنٹ کیو آر کارڈز (Table QRs)</span>
            </Button>
          )}
        </div>
      </div>

      {waiterMode ? (
        /* ================= WAITER TABLET MODE (CAPTAIN ORDER PAD) ================= */
        <div className="space-y-4">
          {/* Table Selector Ribbon */}
          <div className="bg-white dark:bg-[#151b22] p-3 rounded-2xl border border-line dark:border-white/10 shadow-sm">
            <div className="text-xs font-bold text-muted mb-2 flex items-center justify-between">
              <span>ٹیبل منتخب کریں (Select Table):</span>
              <span className="text-[11px] text-accent-strong font-semibold">
                {tables.length} Total Tables
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {tables.map((tb) => {
                const ks = kotByTable[tb.id] || [];
                const total = ks.reduce((s, k) => s + kotTotal(k), 0);
                const isSelected = selectedWaiterTable?.id === tb.id;
                const alertItem = waiterAlertsByTable[tb.id];
                return (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => setSelectedWaiterTable(tb)}
                    className={cx(
                      'shrink-0 px-3.5 py-2.5 rounded-xl border-2 text-start transition relative flex flex-col min-w-[110px]',
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 shadow-md ring-2 ring-emerald-500/30'
                        : tb.status === 'free'
                        ? 'border-green-300 dark:border-green-600/40 bg-green-50/60 dark:bg-green-950/20'
                        : 'border-amber-300 dark:border-amber-600/40 bg-amber-50/60 dark:bg-amber-950/20',
                      alertItem && 'border-rose-500 bg-rose-50 animate-bounce'
                    )}
                  >
                    {alertItem && (
                      <span className="absolute -top-1.5 -end-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-black grid place-items-center animate-ping">
                        !
                      </span>
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-extrabold text-sm text-gray-900 dark:text-gray-100">{tb.name}</span>
                      <span
                        className={cx(
                          'w-2 h-2 rounded-full',
                          tb.status === 'free' ? 'bg-green-500' : 'bg-amber-500'
                        )}
                      />
                    </div>
                    <div className="text-[11px] font-mono font-bold mt-1">
                      {tb.status === 'occupied' ? (
                        <span className="text-amber-700 dark:text-amber-300">{fmtRs(total)}</span>
                      ) : (
                        <span className="text-green-700 dark:text-green-400">خالی (Free)</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Waiter Pad Content */}
          {!selectedWaiterTable ? (
            <div className="p-12 text-center bg-white dark:bg-[#151b22] rounded-2xl border border-line dark:border-white/10">
              <span className="text-4xl mb-3 inline-block">👆</span>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">براہ کرم اوپر سے کوئی ٹیبل منتخب کریں</h3>
              <p className="text-xs text-muted mt-1">آرڈر لینے کے لیے ٹیبل پر ٹیپ کریں</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Column: Menu Browser (7 cols) */}
              <div className="lg:col-span-7 space-y-3">
                {/* Search & Categories */}
                <div className="bg-white dark:bg-[#151b22] p-3 rounded-2xl border border-line dark:border-white/10 space-y-2.5">
                  <div className="relative">
                    <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
                    <Input
                      value={waiterSearch}
                      onChange={(e) => setWaiterSearch(e.target.value)}
                      placeholder="ڈش یا ڈرنک تلاش کریں (Search Dishes)…"
                      className="ps-10"
                    />
                    {waiterSearch && (
                      <button
                        type="button"
                        onClick={() => setWaiterSearch('')}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-muted hover:text-gray-900"
                      >
                        <IconX className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                    {categories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setWaiterCat(c)}
                        className={cx(
                          'px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition',
                          waiterCat === c
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-gray-200'
                        )}
                      >
                        {c === 'all' ? '🍽️ سب ڈشز (All)' : c}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dishes Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
                  {waiterFilteredProducts.map((p) => {
                    const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
                    const inCartCount = waiterLines
                      .filter((l) => l.product_id === p.id)
                      .reduce((s, l) => s + l.qty, 0);

                    return (
                      <div
                        key={p.id}
                        className="bg-white dark:bg-[#151b22] border border-line dark:border-white/10 rounded-xl p-3 flex flex-col justify-between hover:border-emerald-500 transition shadow-2xs relative"
                      >
                        {inCartCount > 0 && (
                          <span className="absolute -top-1.5 -end-1.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-black shadow-sm">
                            {inCartCount}
                          </span>
                        )}
                        <div>
                          <h4 className="font-extrabold text-sm text-gray-900 dark:text-white line-clamp-1">{p.name}</h4>
                          {p.name_ur && (
                            <p className="text-[11px] text-muted font-urdu line-clamp-1">{p.name_ur}</p>
                          )}
                        </div>

                        <div className="mt-2.5">
                          {hasVariants ? (
                            <div className="space-y-1">
                              {p.variants.map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => addWaiterLine(p, v)}
                                  className="w-full px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex justify-between items-center hover:bg-emerald-600 hover:text-white transition"
                                >
                                  <span className="truncate">{v.variant_name}</span>
                                  <span className="font-mono ms-1">{fmtRs(v.price ?? p.sale_rate)}</span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-extrabold text-sm text-gray-900 dark:text-white">
                                {fmtRs(p.sale_rate)}
                              </span>
                              <button
                                type="button"
                                onClick={() => addWaiterLine(p, null)}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center gap-1 shadow-sm transition active:scale-95"
                              >
                                <IconPlus className="w-3.5 h-3.5" /> شامل کریں
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {waiterFilteredProducts.length === 0 && (
                    <div className="col-span-full py-10 text-center text-muted text-sm">
                      کوئی ڈش نہیں ملی
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Waiter Order Pad & Send (5 cols) */}
              <div className="lg:col-span-5 space-y-3">
                {/* Active Table Status */}
                <div className="bg-white dark:bg-[#151b22] p-4 rounded-2xl border border-line dark:border-white/10 shadow-sm flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🪑</span>
                      <h3 className="font-black text-lg text-gray-900 dark:text-white">
                        {selectedWaiterTable.name}
                      </h3>
                      <Badge tone={selectedWaiterTable.status === 'free' ? 'green' : 'amber'}>
                        {selectedWaiterTable.status === 'free' ? 'خالی ٹیبل' : 'مصروف ٹیبل'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      {selectedWaiterTable.zone || 'Dining Area'} • {selectedWaiterTable.seats || 4} نشستیں
                    </p>
                  </div>
                  {selectedWaiterTable.status === 'occupied' && (
                    <button
                      type="button"
                      onClick={() => setShowPrevKots((v) => !v)}
                      className="text-end hover:opacity-80 transition"
                    >
                      <div className="text-[10px] text-muted">چل رہا بل (Running):</div>
                      <div className="font-mono font-black text-base text-amber-700 dark:text-amber-300">
                        {fmtRs(
                          (kotByTable[selectedWaiterTable.id] || []).reduce((s, k) => s + kotTotal(k), 0)
                        )}
                      </div>
                      <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold underline">
                        {showPrevKots ? 'چھپائیں ▲' : 'پچھلا آرڈر دیکھیں ▼'}
                      </div>
                    </button>
                  )}
                </div>

                {/* Waiter Alert on this table if any */}
                {waiterAlertsByTable[selectedWaiterTable.id] && (
                  <div className="p-3 rounded-xl bg-rose-600 text-white flex items-center justify-between text-xs font-bold shadow-md animate-pulse">
                    <span>🛎️ {waiterAlertsByTable[selectedWaiterTable.id].title}</span>
                    <button
                      type="button"
                      onClick={() => markAlertRead(waiterAlertsByTable[selectedWaiterTable.id].id)}
                      className="px-2.5 py-1 bg-white text-rose-600 rounded-lg text-xs font-extrabold hover:bg-rose-100"
                    >
                      درخواست حل ہو گئی ✓
                    </button>
                  </div>
                )}

                {/* Previous KOTs preview if open */}
                {showPrevKots && selectedWaiterTable.status === 'occupied' && (
                  <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-xl p-3 max-h-48 overflow-y-auto space-y-2">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      پہلے سے جاری آرڈرز (Previous KOTs in Kitchen/Table):
                    </div>
                    {(kotByTable[selectedWaiterTable.id] || []).map((k) => (
                      <div key={k.id} className="text-xs border-b border-amber-200/50 pb-1.5 last:border-0">
                        <div className="flex justify-between font-bold text-muted text-[11px]">
                          <span>KOT #{k.id}</span>
                          <span className="capitalize">{k.status}</span>
                        </div>
                        {(k.items || []).map((it, idx) => (
                          <div key={idx} className="flex justify-between text-gray-800 dark:text-gray-200">
                            <span>{it.product_name} × {it.qty}</span>
                            <span className="font-mono">{fmtRs(Number(it.qty) * Number(it.rate))}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {/* New Order Cart */}
                <div className="bg-white dark:bg-[#151b22] p-4 rounded-2xl border border-line dark:border-white/10 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-line dark:border-white/10 pb-2">
                    <h4 className="font-extrabold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
                      <span>📝</span>
                      <span>نیا KOT آرڈر (New Items)</span>
                      <span className="text-xs font-mono text-muted">({waiterLines.reduce((s, l) => s + l.qty, 0)})</span>
                    </h4>
                    {waiterLines.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setWaiterLines([])}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        صاف کریں (Clear)
                      </button>
                    )}
                  </div>

                  {/* Cart Items List */}
                  <div className="max-h-56 overflow-y-auto space-y-2">
                    {waiterLines.length === 0 ? (
                      <div className="text-center py-8 text-muted text-xs">
                        بائیں طرف سے ڈشز پر کلک کریں تاکہ وہ آرڈر میں شامل ہوں
                      </div>
                    ) : (
                      waiterLines.map((l) => (
                        <div
                          key={l.key}
                          className="p-2.5 rounded-xl bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0 font-bold truncate text-gray-900 dark:text-white">
                              {l.name}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setWaiterLines((ls) =>
                                    ls.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0)
                                  );
                                }}
                                className="w-7 h-7 rounded-lg bg-white dark:bg-white/10 border border-line dark:border-white/10 grid place-items-center font-bold text-gray-700 dark:text-gray-200"
                              >
                                -
                              </button>
                              <span className="w-5 text-center font-mono font-black">{l.qty}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setWaiterLines((ls) =>
                                    ls.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x))
                                  );
                                }}
                                className="w-7 h-7 rounded-lg bg-white dark:bg-white/10 border border-line dark:border-white/10 grid place-items-center font-bold text-gray-700 dark:text-gray-200"
                              >
                                +
                              </button>
                            </div>
                            <div className="w-16 text-end font-mono font-extrabold text-sm">
                              {fmtRs(l.qty * l.rate)}
                            </div>
                          </div>
                          {/* Item Specific Note */}
                          <input
                            type="text"
                            value={l.notes || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setWaiterLines((ls) =>
                                ls.map((x) => (x.key === l.key ? { ...x, notes: val } : x))
                              );
                            }}
                            placeholder="خاص ہدایت (Special Instruction)..."
                            className="w-full px-2 py-1 text-[11px] rounded-lg bg-white dark:bg-neutral-800 border border-line dark:border-white/10 outline-none"
                          />
                        </div>
                      ))
                    )}
                  </div>

                  {/* Quick Cooking Presets */}
                  {waiterLines.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-line dark:border-white/10">
                      <div className="text-[11px] font-bold text-muted">فوری کوکنگ ہدایات (Quick Presets):</div>
                      <div className="flex flex-wrap gap-1">
                        {PRESET_COOKING_NOTES.map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() => appendPresetNote(preset.val)}
                            className="px-2 py-1 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 border border-amber-200 dark:border-amber-800/50 transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Order Total & Send Button */}
                  <div className="pt-2 border-t border-line dark:border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-gray-700 dark:text-gray-300">نئے آرڈر کی رقم (KOT Total):</span>
                      <span className="font-mono font-black text-2xl text-emerald-600 dark:text-emerald-400">
                        {fmtRs(waiterLines.reduce((s, l) => s + l.qty * l.rate, 0))}
                      </span>
                    </div>

                    <Button
                      type="button"
                      onClick={sendWaiterOrder}
                      disabled={!waiterLines.length || waiterSending}
                      className="w-full !min-h-[52px] bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-extrabold text-base shadow-lg flex items-center justify-center gap-2"
                    >
                      <span>🚀</span>
                      <span>{waiterSending ? 'کچن کو بھیجا جا رہا ہے…' : 'کچن اور کاؤنٹر کو بھیجیں (Send KOT)'}</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================= NORMAL FLOOR MAP VIEW ================= */
        Object.entries(zones).map(([zone, ztables]) => (
          <section key={zone}>
            <h2 className={cx('text-lg font-bold mb-3 text-[#111418] dark:text-gray-100', fontCls)}>{zone}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {ztables.map((tb) => {
                const ks = kotByTable[tb.id] || [];
                const total = ks.reduce((s, k) => s + kotTotal(k), 0);
                const oldest = ks.length ? ks.reduce((a, b) => (a.created_at < b.created_at ? a : b)) : null;
                const alertItem = waiterAlertsByTable[tb.id];
                return (
                  <div key={tb.id} className={cx('card p-4 border-2 transition', statusTone(tb.status), alertItem && 'border-rose-500 shadow-md ring-2 ring-rose-400/40')}>
                    {/* Waiter Alert Callout on Table Card */}
                    {alertItem && (
                      <div className="mb-2 p-1.5 rounded-lg bg-rose-600 text-white flex items-center justify-between text-xs font-bold animate-pulse shadow-sm">
                        <span className="truncate">🛎️ {alertItem.title || 'ویٹر سروس'}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markAlertRead(alertItem.id);
                          }}
                          className="px-2 py-0.5 bg-white text-rose-600 rounded text-[11px] font-extrabold hover:bg-rose-100 shrink-0 ms-1"
                        >
                          حل ہوا ✓
                        </button>
                      </div>
                    )}

                    <button
                      onClick={() => (tb.status === 'occupied' ? openBill(tb) : tb.status === 'free' ? openOrder(tb) : undefined)}
                      disabled={tb.status === 'dirty'}
                      className={cx('w-full text-start', tb.status !== 'dirty' && 'hover:opacity-90')}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                          {tb.name}
                        </span>
                        <Badge tone={tb.status === 'free' ? 'green' : tb.status === 'occupied' ? 'amber' : 'gray'}>
                          {t(`tables.${tb.status}`)}
                        </Badge>
                      </div>
                      {tb.seats != null && (
                        <div className="text-xs text-muted">{tb.seats} {t('tables.seats')}</div>
                      )}
                      {tb.status === 'occupied' && (
                        <div className="mt-2">
                          <div className="font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
                            {mmss(tb.occupied_since || oldest?.created_at || Date.now())}
                          </div>
                          <div className="font-mono font-extrabold text-lg text-[#111418] dark:text-gray-100">
                            {fmtRs(total)}
                          </div>
                          <div className="text-xs text-muted">{ks.length} {t('tables.kot')} · {t('tables.running')}</div>
                        </div>
                      )}
                    </button>
                    <div className="flex items-center justify-between gap-1 mt-3 pt-2 border-t border-gray-100 dark:border-white/5">
                      <div className="flex items-center gap-2">
                        {tb.status === 'free' && (
                          <>
                            <button onClick={() => occupyTable(tb)} className="text-xs font-bold text-accent-dark dark:text-accent-strong hover:underline">
                              {t('tables.occupy')}
                            </button>
                            <button onClick={() => setStatus(tb, 'dirty')} className="text-xs font-bold text-muted hover:text-gray-700 dark:hover:text-gray-300">
                              {t('tables.markDirty')}
                            </button>
                          </>
                        )}
                        {tb.status === 'occupied' && (
                          <button onClick={() => openBill(tb)} className="text-xs font-bold text-accent-dark dark:text-accent-strong hover:underline">
                            {t('tables.bill')}
                          </button>
                        )}
                        {tb.status === 'dirty' && (
                          <button onClick={() => setStatus(tb, 'free')} className="text-xs font-bold text-success hover:underline">
                            {t('tables.markClean')}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setQrFor(tb); }}
                        className="px-2 py-1 rounded text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition flex items-center gap-1 border border-indigo-200 dark:border-indigo-800/60"
                        title="Generate QR Self-Order Tent Card"
                      >
                        <span>📱</span>
                        <span>QR</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      {/* ===== New order modal ===== */}
      <Modal open={!!orderFor} onClose={() => setOrderFor(null)} title={orderFor ? `${t('tables.newOrder')} · ${orderFor.name}` : ''} wide>
        <div className="grid sm:grid-cols-2 gap-5">
          <ProductPicker products={products} onAdd={addLine} />
          <div className="flex flex-col gap-3">
            <div className="text-sm font-bold">{t('tables.items')} ({lines.reduce((s, l) => s + l.qty, 0)})</div>
            <div className="max-h-72 overflow-y-auto">
              {lines.length === 0 ? (
                <p className="text-sm text-muted py-8 text-center">{t('tables.searchProducts')}</p>
              ) : (
                <LinesEditor lines={lines} setLines={setLines} />
              )}
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className={cx('font-bold', fontCls)}>{t('tables.total')}</span>
              <span className="font-mono font-extrabold text-2xl">{fmtRs(lines.reduce((s, l) => s + l.qty * l.rate, 0))}</span>
            </div>
            <Button onClick={sendOrder} disabled={!lines.length || sending} className="w-full">
              {sending ? '…' : t('tables.sendToKitchen')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===== Bill drawer ===== */}
      {billFor && (
        <div className="fixed inset-0 z-[120]">
          <div className="absolute inset-0 bg-black/45" onClick={() => setBillFor(null)} />
          <aside className="absolute end-0 top-0 bottom-0 w-full max-w-md bg-white dark:bg-[#151b22] shadow-2xl flex flex-col drawer-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line dark:border-white/10">
              <h2 className={cx('text-lg font-bold', fontCls)}>{t('tables.bill')} · {billFor.name}</h2>
              <button onClick={() => setBillFor(null)} aria-label="Close" className="w-10 h-10 grid place-items-center rounded-[8px] text-muted hover:bg-gray-100 dark:hover:bg-white/10">
                <IconX className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {splitOpen && (
                <p className="text-sm font-bold text-accent-dark dark:text-accent-strong">{t('tables.selectItems')} ({splitCount})</p>
              )}
              {tableKots.map((k) => (
                <div key={k.id} className="card p-3">
                  <div className="flex justify-between items-center text-xs text-muted mb-2">
                    <span className="font-bold">#{k.id} · <span className="capitalize">{k.status}</span></span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono">{mmss(k.created_at)}</span>
                      <button onClick={() => openTransfer(k)} className="font-bold text-accent-dark dark:text-accent-strong hover:underline">
                        {t('tables.transfer')}
                      </button>
                    </div>
                  </div>
                  {(k.items || []).map((it, i) => {
                    const key = `${k.id}:${i}`;
                    return (
                      <div key={i} className="flex justify-between items-center gap-2 text-sm py-1 border-b border-line/50 dark:border-white/5 last:border-0">
                        <div className="flex items-center gap-2 min-w-0">
                          {splitOpen && (
                            <input
                              type="checkbox"
                              checked={!!splitSel[key]}
                              onChange={() => toggleSplitItem(key)}
                              className="w-4 h-4 accent-emerald-600"
                            />
                          )}
                          <div className="min-w-0">
                            <span className="font-semibold">{it.product_name}</span>
                            <span className="text-muted"> × {it.qty}</span>
                            {it.notes && <div className="text-xs text-amber-600 dark:text-amber-400">✎ {it.notes}</div>}
                          </div>
                        </div>
                        <span className="font-mono shrink-0">{fmtRs(Number(it.qty) * Number(it.rate))}</span>
                      </div>
                    );
                  })}
                </div>
              ))}

              {adding && (
                <div className="card p-3">
                  <ProductPicker products={products} onAdd={(p, variant) => {
                    const rate = variant && variant.price !== null && variant.price !== '' ? Number(variant.price) : Number(p.sale_rate) || 0;
                    const name = variant ? `${p.name} (${variant.variant_name})` : p.name;
                    const key = `${p.id}:${variant?.id || 'std'}`;
                    setAddLines((ls) => {
                      const ex = ls.find((l) => l.key === key);
                      if (ex) return ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
                      return [...ls, { key, product_id: p.id, variant_id: variant?.id || null, name, rate, qty: 1, notes: '' }];
                    });
                  }} />
                  {addLines.length > 0 && (
                    <div className="mt-3">
                      <LinesEditor lines={addLines} setLines={setAddLines} />
                      <Button onClick={sendMore} className="w-full mt-3">
                        {t('tables.sendToKitchen')}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1 !min-h-[44px]" onClick={() => setAdding((a) => !a)}>
                  <IconPlus className="w-4 h-4" /> {t('tables.addItems')}
                </Button>
                <Button variant="secondary" className="flex-1 !min-h-[44px]" onClick={() => setMergeOpen(true)} disabled={tableKots.length === 0}>
                  {t('tables.merge')}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1 !min-h-[44px]" onClick={() => { setSplitOpen((s) => !s); setSplitSel({}); }} disabled={tableKots.length === 0}>
                  {t('tables.splitBill')}
                </Button>
                <Button variant="secondary" className="flex-1 !min-h-[44px]" onClick={openRoomCharge} disabled={tableKots.length === 0}>
                  {t('tables.chargeToRoom')}
                </Button>
              </div>
              {splitOpen && (
                <Button className="w-full !min-h-[52px]" onClick={doSplitBill} disabled={paying || splitCount === 0}>
                  {paying ? '…' : `${t('tables.splitSelected')} (${splitCount})`}
                </Button>
              )}

              <div className="card p-4 bg-gray-50/60 dark:bg-white/[0.02]">
                <div className="text-sm text-muted mb-2">{t('tables.total')}</div>
                <div className="font-mono font-extrabold text-3xl mb-4">{fmtRs(billTotal)}</div>
                <div className="flex gap-2 mb-3">
                  {[
                    { id: 'cash', label: t('tables.cash'), icon: IconCash },
                    { id: 'card', label: t('tables.card'), icon: IconCard },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setPayMethod(m.id)}
                      className={cx(
                        'flex-1 min-h-[44px] rounded-[8px] border font-bold text-sm flex items-center justify-center gap-2',
                        payMethod === m.id
                          ? 'border-accent bg-accent-light dark:bg-accent/15 text-accent-dark dark:text-accent-strong'
                          : 'border-line dark:border-white/10 text-gray-500 dark:text-gray-400'
                      )}
                    >
                      <m.icon className="w-5 h-5" /> {m.label}
                    </button>
                  ))}
                </div>
                <Field label={t('tables.tendered')}>
                  <Input
                    type="number" min="0" value={tendered}
                    onChange={(e) => setTendered(e.target.value)}
                    className="font-mono text-xl font-bold text-end"
                  />
                </Field>
                <div className="flex justify-between mt-2 text-lg">
                  <span className="font-semibold text-muted">{t('tables.change')}</span>
                  <span className="font-mono font-extrabold text-success">{fmtRs(change)}</span>
                </div>
                <Button className="w-full !min-h-[52px] mt-3" onClick={() => payBill()} disabled={paying || tableKots.length === 0 || tenderedNum < billTotal}>
                  <IconPrint className="w-5 h-5" /> {paying ? '…' : t('tables.printBill')}
                </Button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ===== Merge modal ===== */}
      <Modal open={mergeOpen} onClose={() => setMergeOpen(false)} title={t('tables.merge')}>
        <Field label={t('tables.mergeInto')}>
          <Select value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)}>
            <option value="">{t('tables.noTarget')}</option>
            {tables
              .filter((tb) => tb.status === 'occupied' && (!billFor || tb.id !== billFor.id))
              .map((tb) => (
                <option key={tb.id} value={tb.id}>{tb.name}</option>
              ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-3 mt-5">
          <Button variant="secondary" onClick={() => setMergeOpen(false)}>{t('common.cancel') || 'Cancel'}</Button>
          <Button onClick={doMerge} disabled={!mergeTarget}>{t('tables.merge')}</Button>
        </div>
      </Modal>

      {/* ===== Transfer modal ===== */}
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title={`${t('tables.transfer')} · #${transferKot?.id || ''}`}>
        <Field label={t('tables.transferTo')}>
          <Select value={transferTarget} onChange={(e) => setTransferTarget(e.target.value)}>
            <option value="">{t('tables.noTarget')}</option>
            {tables
              .filter((tb) => tb.status !== 'dirty' && (!billFor || tb.id !== billFor.id))
              .map((tb) => (
                <option key={tb.id} value={tb.id}>{tb.name} ({t(`tables.${tb.status}`)})</option>
              ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-3 mt-5">
          <Button variant="secondary" onClick={() => setTransferOpen(false)}>{t('common.cancel') || 'Cancel'}</Button>
          <Button onClick={doTransfer} disabled={!transferTarget}>{t('tables.transfer')}</Button>
        </div>
      </Modal>

      {/* ===== Charge-to-room modal ===== */}
      <Modal open={roomChargeOpen} onClose={() => setRoomChargeOpen(false)} title={t('tables.selectRoom')}>
        {occupiedRooms.length === 0 ? (
          <p className={cx('text-sm text-muted text-center py-6', fontCls)}>{t('pos.noRooms')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {occupiedRooms.map((r) => (
              <button
                key={r.id}
                onClick={() => payBill(r.id)}
                disabled={paying}
                className="card p-4 text-start hover:border-accent transition active:scale-[.97]"
              >
                <div className="font-extrabold text-lg text-[#111418] dark:text-gray-100">
                  {r.room_no || r.name || r.number || `#${r.id}`}
                </div>
                <div className="text-xs text-muted">{r.customer_name || ''}</div>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* ===== Bill receipt modal ===== */}
      <Modal
        open={!!billSale}
        onClose={() => setBillSale(null)}
        title={t('tables.billTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => window.print()}>
              <IconPrint className="w-5 h-5" /> {t('common.print') || 'Print'}
            </Button>
            <Button onClick={() => { setBillSale(null); setBillFor(null); }}>
              {t('common.close') || 'Close'}
            </Button>
          </>
        }
      >
        {billSale && (
          <div className="flex justify-center bg-gray-100 dark:bg-white/5 rounded-[12px] p-4">
            <div id="receipt-print-area" className="receipt-80 bg-white text-black p-4 w-full max-w-[300px]">
              <div className="text-center">
                <div className="font-extrabold text-lg">Shopigo</div>
                <div className="text-xs mt-1">{t('tables.bill')} · {t('tables.kot')} {billSale._table}</div>
                <div className="text-xs">#{billSale.invoice_no || billSale.id || '-'}</div>
                <div className="text-xs">{new Date().toLocaleString('en-PK')}</div>
              </div>
              <div className="receipt-sep" />
              {(billSale._kots || []).flatMap((k) => k.items || []).map((it, i) => (
                <div key={i} className="flex justify-between text-[13px] py-0.5">
                  <span>{it.product_name} × {it.qty}</span>
                  <span className="font-mono">{fmtRs(Number(it.qty) * Number(it.rate))}</span>
                </div>
              ))}
              <div className="receipt-sep" />
              <div className="flex justify-between font-extrabold text-base">
                <span>{t('tables.total')}</span>
                <span className="font-mono">{fmtRs(billSale._total)}</span>
              </div>
              <div className="text-xs text-center mt-2">
                {billSale._method === 'cash' ? t('tables.cash') : billSale._method === 'room' ? t('tables.chargeToRoom') : t('tables.card')}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ===== Single Table QR Tent Card Modal ===== */}
      <Modal
        open={!!qrFor}
        onClose={() => setQrFor(null)}
        title={qrFor ? `📱 Table QR Self-Order Tent Card · ${qrFor.name}` : ''}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                const qrUrl = `${window.location.origin}/food-menu?table=${qrFor?.id}&table_name=${encodeURIComponent(qrFor?.name || '')}`;
                navigator.clipboard.writeText(qrUrl);
                toast.success('مینیو کا لنک کاپی ہو گیا!');
              }}
            >
              📋 لنک کاپی کریں
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const qrUrl = `${window.location.origin}/food-menu?table=${qrFor?.id}&table_name=${encodeURIComponent(qrFor?.name || '')}`;
                window.open(qrUrl, '_blank');
              }}
            >
              🌐 مینیو ٹیسٹ کریں
            </Button>
            <Button
              onClick={() => window.print()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5"
            >
              <IconPrint className="w-4 h-4" /> پرنٹ کیو آر کارڈ
            </Button>
          </>
        }
      >
        {qrFor && (
          <div className="flex flex-col items-center justify-center p-4">
            {/* Printable Table Tent Card Design */}
            <div className="w-full max-w-sm bg-gradient-to-b from-indigo-50/60 via-white to-amber-50/40 dark:from-neutral-900 dark:via-neutral-850 dark:to-neutral-900 border-2 border-indigo-500/30 rounded-2xl p-6 text-center shadow-lg relative overflow-hidden">
              <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-amber-500 via-indigo-600 to-amber-500" />
              
              <div className="text-2xl mb-1">🍽️ ☕ 🍕</div>
              <h3 className="font-extrabold text-xl text-gray-900 dark:text-white tracking-wide">
                {restaurantName || 'Restaurant & Cafe'}
              </h3>
              <div className="mt-2 inline-block px-4 py-1 rounded-full bg-indigo-600 text-white font-extrabold text-lg shadow-sm">
                {qrFor.name}
              </div>
              <div className="text-xs text-muted mt-1">
                {qrFor.zone || 'Dining Area'} {qrFor.seats ? `• ${qrFor.seats} Seats` : ''}
              </div>

              {/* QR Image */}
              <div className="my-4 flex justify-center">
                <div className="p-3 bg-white rounded-xl shadow-md border border-gray-200 inline-block">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(
                      `${window.location.origin}/food-menu?table=${qrFor.id}&table_name=${encodeURIComponent(qrFor.name)}`
                    )}`}
                    alt={`QR Code for ${qrFor.name}`}
                    className="w-52 h-52 object-contain"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <p className="font-bold text-sm text-gray-900 dark:text-white">
                  اپنے موبائل کیمرے سے اسکین کریں
                </p>
                <p className="text-xs text-indigo-700 dark:text-indigo-400 font-semibold">
                  Scan with Camera to view Menu & Order
                </p>
                <p className="text-[11px] text-muted pt-1">
                  آرڈر خودکار کچن KDS پر موصول ہو جائے گا • No App Required
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ===== Print All Table Tent Cards Modal ===== */}
      <Modal
        open={printAllTentCards}
        onClose={() => setPrintAllTentCards(false)}
        title="🖨️ تمام ٹیبلز کے کیو آر ٹینٹ کارڈز (All Tables QR Tent Cards)"
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setPrintAllTentCards(false)}>
              بند کریں
            </Button>
            <Button
              onClick={() => window.print()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 font-bold"
            >
              <IconPrint className="w-4 h-4" /> پرنٹ تمام کارڈز (Print All)
            </Button>
          </>
        }
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto p-2">
          <p className="text-xs text-muted text-center">
            تمام ٹیبلز کے ٹینٹ کارڈز پرنٹ کرنے کے لیے تیار ہیں۔ A4 سائز کے پیپر پر کاٹ کر ٹیبلز پر رکھیں۔
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {tables.map((tb) => {
              const qrUrl = `${window.location.origin}/food-menu?table=${tb.id}&table_name=${encodeURIComponent(tb.name)}`;
              return (
                <div
                  key={tb.id}
                  className="bg-white dark:bg-neutral-850 border-2 border-dashed border-gray-300 dark:border-neutral-700 rounded-xl p-4 text-center flex flex-col items-center justify-between shadow-sm"
                >
                  <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                    {restaurantName}
                  </div>
                  <div className="font-extrabold text-lg text-gray-900 dark:text-white mt-1">
                    {tb.name}
                  </div>
                  <div className="text-[11px] text-muted">{tb.zone || 'Dining Area'}</div>

                  <div className="my-3 p-2 bg-white rounded-lg shadow-sm border border-gray-100">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=4&data=${encodeURIComponent(qrUrl)}`}
                      alt={tb.name}
                      className="w-36 h-36 object-contain"
                    />
                  </div>

                  <div className="text-[11px] font-bold text-gray-800 dark:text-gray-200">
                    اسکین کریں اور آرڈر دیں
                  </div>
                  <div className="text-[10px] text-muted">Scan to View Menu & Order</div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
