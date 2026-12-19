/* NAV: path=/rooms labelKey=nav.rooms roles=admin,manager,cashier packs=hotel */
/* I18N: {"en": {"nav.rooms": "Rooms", "rooms.title": "Rooms", "rooms.vacant": "Vacant", "rooms.occupied": "Occupied", "rooms.dirty": "Dirty", "rooms.checkin": "Check in", "rooms.checkout": "Check out", "rooms.customerName": "Guest name", "rooms.checkedIn": "Guest checked in", "rooms.markClean": "Mark clean", "rooms.markDirty": "Mark dirty", "rooms.folio": "Folio", "rooms.charges": "Charges", "rooms.addCharge": "Add charge", "rooms.addRoomNight": "Add room night", "rooms.kind": "Type", "rooms.amount": "Amount", "rooms.note": "Note", "rooms.roomNight": "Room night", "rooms.laundry": "Laundry", "rooms.minibar": "Minibar", "rooms.misc": "Misc", "rooms.total": "Total", "rooms.cash": "Cash", "rooms.card": "Card", "rooms.checkedOut": "Checked out", "rooms.empty": "No rooms yet", "rooms.emptyHint": "Add rooms from Settings to manage the hotel floor.", "rooms.enablePack": "Hotel pack is not enabled. Enable it in Settings → Pack.", "rooms.perNight": "/night", "rooms.chargeAdded": "Charge added", "rooms.bill": "Bill", "rooms.noCharges": "No charges yet", "rooms.selectMethod": "Payment method", "rooms.guest": "Guest"}, "ur": {"nav.rooms": "کمرے", "rooms.title": "کمرے", "rooms.vacant": "خالی", "rooms.occupied": "مصروف", "rooms.dirty": "گندا", "rooms.checkin": "چیک اِن", "rooms.checkout": "چیک آؤٹ", "rooms.customerName": "مہمان کا نام", "rooms.checkedIn": "مہمان چیک اِن ہو گیا", "rooms.markClean": "صاف کریں", "rooms.markDirty": "گندا کریں", "rooms.folio": "فولیو", "rooms.charges": "چارجز", "rooms.addCharge": "چارج شامل کریں", "rooms.addRoomNight": "کمرے کی رات شامل کریں", "rooms.kind": "قسم", "rooms.amount": "رقم", "rooms.note": "نوٹ", "rooms.roomNight": "کمرے کی رات", "rooms.laundry": "لانڈری", "rooms.minibar": "منی بار", "rooms.misc": "متفرق", "rooms.total": "کل", "rooms.cash": "نقد", "rooms.card": "کارڈ", "rooms.checkedOut": "چیک آؤٹ ہو گیا", "rooms.empty": "ابھی کوئی کمرہ نہیں", "rooms.emptyHint": "ہوٹل فلور سنبھالنے کے لیے سیٹنگز سے کمرے شامل کریں۔", "rooms.enablePack": "ہوٹل پیک فعال نہیں ہے۔ سیٹنگز → پیک میں اسے فعال کریں۔", "rooms.perNight": "/رات", "rooms.chargeAdded": "چارج شامل کر دیا گیا", "rooms.bill": "بل", "rooms.noCharges": "ابھی کوئی چارج نہیں", "rooms.selectMethod": "ادائیگی کا طریقہ", "rooms.guest": "مہمان"}} */

import { useEffect, useMemo, useState } from 'react';
import { api, settingsApi, productsApi, fmtRs, fmtDateTime } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, Skeleton, EmptyState, Badge, cx,
} from '../components/ui';
import { IconPlus, IconMinus, IconPrint, IconX, IconCash, IconCard, IconCheck, IconSearch } from '../components/icons';

const PACK = 'hotel';
const KINDS = ['room_night', 'laundry', 'minibar', 'misc'];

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
        title={t('rooms.title')}
        message={t('rooms.enablePack')}
      />
    );
  }
  return children;
}

export default function Rooms() {
  return (
    <PackGate>
      <RoomsInner />
    </PackGate>
  );
}

function RoomsInner() {
  const { t, lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkinFor, setCheckinFor] = useState(null);
  const [guestName, setGuestName] = useState('');
  const [folioFor, setFolioFor] = useState(null);
  const [folio, setFolio] = useState(null);
  const [folioLoading, setFolioLoading] = useState(false);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [charge, setCharge] = useState({ kind: 'misc', amount: '', note: '' });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('cash');
  const [checkingOut, setCheckingOut] = useState(false);
  const [bill, setBill] = useState(null);

  // Room service order (KOT linked to the room; auto-posts to folio on ready)
  const [products, setProducts] = useState([]);
  const [rsFor, setRsFor] = useState(null);
  const [rsQ, setRsQ] = useState('');
  const [rsLines, setRsLines] = useState([]);
  const [rsSending, setRsSending] = useState(false);

  const rsFiltered = useMemo(() => {
    const needle = rsQ.trim().toLowerCase();
    if (!needle) return products.slice(0, 60);
    return products
      .filter((p) => [p.name, p.name_ur, p.sku, p.barcode].filter(Boolean).some((v) => String(v).toLowerCase().includes(needle)))
      .slice(0, 60);
  }, [products, rsQ]);

  const rsAdd = (p) => {
    setRsLines((ls) => {
      const ex = ls.find((l) => l.product_id === p.id);
      if (ex) return ls.map((l) => (l.product_id === p.id ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { product_id: p.id, name: p.name, rate: Number(p.sale_rate) || 0, qty: 1 }];
    });
  };

  const sendRoomService = async () => {
    if (!rsFor || !rsLines.length || rsSending) return;
    setRsSending(true);
    try {
      await api('/api/kot', {
        method: 'POST',
        body: {
          room_id: rsFor.id,
          order_type: 'room_service',
          items: rsLines.map((l) => ({ product_id: l.product_id, qty: l.qty, rate: l.rate })),
        },
      });
      toast.success(t('rooms.roomServiceSent'));
      setRsFor(null);
      setRsLines([]);
      setRsQ('');
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setRsSending(false);
    }
  };

  const load = async () => {
    try {
      const data = await api('/api/rooms');
      setRooms(Array.isArray(data) ? data : data?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      await load();
      const prods = await productsApi.list().catch(() => []);
      if (alive) setProducts(Array.isArray(prods) ? prods : prods?.data || []);
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openFolio = async (room) => {
    setFolioFor(room);
    setFolio(null);
    setFolioLoading(true);
    try {
      const data = await api(`/api/rooms/${room.id}/folio`);
      setFolio(data || null);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setFolioLoading(false);
    }
  };

  const refreshFolio = async () => {
    if (!folioFor) return;
    try {
      const data = await api(`/api/rooms/${folioFor.id}/folio`);
      setFolio(data || null);
    } catch {
      /* keep old */
    }
  };

  const doCheckin = async () => {
    if (!checkinFor || !guestName.trim()) return;
    try {
      await api(`/api/rooms/${checkinFor.id}/checkin`, { method: 'POST', body: { customer_name: guestName.trim() } });
      toast.success(t('rooms.checkedIn'));
      setCheckinFor(null);
      setGuestName('');
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const setStatus = async (room, status) => {
    try {
      await api(`/api/rooms/${room.id}`, { method: 'PUT', body: { status } });
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const doCharge = async (kind, amount, note) => {
    if (!folioFor || !(Number(amount) > 0)) return;
    try {
      await api(`/api/rooms/${folioFor.id}/charge`, {
        method: 'POST',
        body: { kind, amount: Number(amount), note: note || '' },
      });
      toast.success(t('rooms.chargeAdded'));
      setChargeOpen(false);
      setCharge({ kind: 'misc', amount: '', note: '' });
      refreshFolio();
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const doCheckout = async () => {
    if (!folioFor || checkingOut) return;
    setCheckingOut(true);
    try {
      const res = await api(`/api/rooms/${folioFor.id}/checkout`, {
        method: 'POST',
        body: { payment_method: payMethod },
      });
      toast.success(t('rooms.checkedOut'));
      setBill({
        ...(res?.sale || res || {}),
        _room: folioFor.room_no || folioFor.name || `#${folioFor.id}`,
        _guest: folio?.folio?.customer_name || folioFor.customer_name || '',
        _charges: folio?.charges || [],
        _total: res?.total ?? folio?.total ?? 0,
        _method: payMethod,
      });
      setCheckoutOpen(false);
      setFolioFor(null);
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setCheckingOut(false);
    }
  };

  const charges = folio?.charges || [];
  const folioTotal = folio?.total ?? charges.reduce((s, c) => s + (Number(c.amount) || 0), 0);

  const tone = (st) =>
    st === 'vacant'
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

  if (rooms.length === 0) {
    return (
      <EmptyState
        icon={<IconCheck className="w-7 h-7" />}
        title={t('rooms.empty')}
        message={t('rooms.emptyHint')}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {rooms.map((r) => (
          <div key={r.id} className={cx('card p-4 border-2', tone(r.status))}>
            <div className="flex items-center justify-between mb-1">
              <span className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                {r.room_no || r.name || `#${r.id}`}
              </span>
              <Badge tone={r.status === 'vacant' ? 'green' : r.status === 'occupied' ? 'amber' : 'gray'}>
                {t(`rooms.${r.status}`)}
              </Badge>
            </div>
            <div className="text-sm font-mono text-muted">
              {fmtRs(r.rate)}{t('rooms.perNight')}
            </div>
            {r.status === 'occupied' && (r.customer_name || folio?.folio?.customer_name) && (
              <div className="text-sm font-bold mt-1 truncate">{r.customer_name}</div>
            )}
            <div className="flex gap-2 mt-3">
              {r.status === 'vacant' && (
                <>
                  <Button className="flex-1 !min-h-[40px] !px-3 !text-sm" onClick={() => { setCheckinFor(r); setGuestName(''); }}>
                    {t('rooms.checkin')}
                  </Button>
                  <Button variant="secondary" className="!min-h-[40px] !px-3 !text-sm" onClick={() => setStatus(r, 'dirty')}>
                    {t('rooms.markDirty')}
                  </Button>
                </>
              )}
              {r.status === 'occupied' && (
                <>
                  <Button className="flex-1 !min-h-[40px] !px-3 !text-sm" onClick={() => openFolio(r)}>
                    {t('rooms.folio')}
                  </Button>
                  <Button variant="secondary" className="flex-1 !min-h-[40px] !px-3 !text-sm" onClick={() => { setRsFor(r); setRsLines([]); setRsQ(''); }}>
                    {t('rooms.roomService')}
                  </Button>
                </>
              )}
              {r.status === 'dirty' && (
                <Button variant="secondary" className="flex-1 !min-h-[40px] !px-3 !text-sm" onClick={() => setStatus(r, 'vacant')}>
                  {t('rooms.markClean')}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ===== Check-in modal ===== */}
      <Modal open={!!checkinFor} onClose={() => setCheckinFor(null)} title={`${t('rooms.checkin')} · ${checkinFor?.room_no || checkinFor?.name || ''}`}>
        <Field label={t('rooms.customerName')}>
          <Input value={guestName} onChange={(e) => setGuestName(e.target.value)} autoFocus />
        </Field>
        <div className="flex justify-end gap-3 mt-5">
          <Button variant="secondary" onClick={() => setCheckinFor(null)}>{t('common.cancel') || 'Cancel'}</Button>
          <Button onClick={doCheckin} disabled={!guestName.trim()}>{t('rooms.checkin')}</Button>
        </div>
      </Modal>

      {/* ===== Folio drawer ===== */}
      {folioFor && (
        <div className="fixed inset-0 z-[120]">
          <div className="absolute inset-0 bg-black/45" onClick={() => setFolioFor(null)} />
          <aside className="absolute end-0 top-0 bottom-0 w-full max-w-md bg-white dark:bg-[#151b22] shadow-2xl flex flex-col drawer-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line dark:border-white/10">
              <h2 className={cx('text-lg font-bold', fontCls)}>
                {t('rooms.folio')} · {folioFor.room_no || folioFor.name}
              </h2>
              <button onClick={() => setFolioFor(null)} aria-label="Close" className="w-10 h-10 grid place-items-center rounded-[8px] text-muted hover:bg-gray-100 dark:hover:bg-white/10">
                <IconX className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {folioLoading ? (
                <Skeleton className="h-40" />
              ) : (
                <>
                  {(folio?.folio?.customer_name || folioFor.customer_name) && (
                    <div className="text-sm">
                      <span className="text-muted">{t('rooms.guest')}: </span>
                      <span className="font-bold">{folio?.folio?.customer_name || folioFor.customer_name}</span>
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-bold mb-2">{t('rooms.charges')}</div>
                    {charges.length === 0 ? (
                      <p className="text-sm text-muted py-4 text-center">{t('rooms.noCharges')}</p>
                    ) : (
                      <div className="card p-3">
                        {charges.map((c, i) => (
                          <div key={i} className="flex justify-between text-sm py-1.5 border-b border-line/60 dark:border-white/5 last:border-0">
                            <div>
                              <span className="font-semibold capitalize">
                                {t(`rooms.${c.kind}`) !== `rooms.${c.kind}` ? t(`rooms.${c.kind}`) : String(c.kind).replace(/_/g, ' ')}
                              </span>
                              {c.note && <div className="text-xs text-muted">{c.note}</div>}
                              {c.at && <div className="text-xs text-muted font-mono">{fmtDateTime(c.at)}</div>}
                            </div>
                            <span className="font-mono font-bold">{fmtRs(c.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" className="flex-1 !min-h-[44px] !text-sm" onClick={() => setChargeOpen(true)}>
                      <IconPlus className="w-4 h-4" /> {t('rooms.addCharge')}
                    </Button>
                    <Button variant="secondary" className="flex-1 !min-h-[44px] !text-sm" onClick={() => doCharge('room_night', folioFor.rate, t('rooms.roomNight'))}>
                      {t('rooms.addRoomNight')}
                    </Button>
                  </div>
                  <div className="card p-4 bg-gray-50/60 dark:bg-white/[0.02]">
                    <div className="flex justify-between items-baseline">
                      <span className={cx('font-bold', fontCls)}>{t('rooms.total')}</span>
                      <span className="font-mono font-extrabold text-3xl">{fmtRs(folioTotal)}</span>
                    </div>
                    <Button className="w-full !min-h-[52px] mt-3" onClick={() => setCheckoutOpen(true)}>
                      {t('rooms.checkout')}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ===== Add charge modal ===== */}
      <Modal open={chargeOpen} onClose={() => setChargeOpen(false)} title={t('rooms.addCharge')}>
        <div className="space-y-4">
          <Field label={t('rooms.kind')}>
            <Select value={charge.kind} onChange={(e) => setCharge((c) => ({ ...c, kind: e.target.value }))}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`rooms.${k}`) !== `rooms.${k}` ? t(`rooms.${k}`) : k.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('rooms.amount')}>
            <Input type="number" min="0" value={charge.amount} onChange={(e) => setCharge((c) => ({ ...c, amount: e.target.value }))} className="font-mono text-xl font-bold text-end" />
          </Field>
          <Field label={t('rooms.note')}>
            <Input value={charge.note} onChange={(e) => setCharge((c) => ({ ...c, note: e.target.value }))} />
          </Field>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setChargeOpen(false)}>{t('common.cancel') || 'Cancel'}</Button>
            <Button onClick={() => doCharge(charge.kind, charge.amount, charge.note)} disabled={!(Number(charge.amount) > 0)}>
              {t('rooms.addCharge')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===== Checkout modal ===== */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title={t('rooms.checkout')}>
        <div className="space-y-4">
          <div className="flex justify-between items-baseline">
            <span className={cx('font-bold', fontCls)}>{t('rooms.total')}</span>
            <span className="font-mono font-extrabold text-3xl">{fmtRs(folioTotal)}</span>
          </div>
          <Field label={t('rooms.selectMethod')}>
            <div className="flex gap-2">
              {[
                { id: 'cash', label: t('rooms.cash'), icon: IconCash },
                { id: 'card', label: t('rooms.card'), icon: IconCard },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setPayMethod(m.id)}
                  className={cx(
                    'flex-1 min-h-[48px] rounded-[8px] border font-bold text-sm flex items-center justify-center gap-2',
                    payMethod === m.id
                      ? 'border-accent bg-accent-light dark:bg-accent/15 text-accent-dark dark:text-accent-strong'
                      : 'border-line dark:border-white/10 text-gray-500 dark:text-gray-400'
                  )}
                >
                  <m.icon className="w-5 h-5" /> {m.label}
                </button>
              ))}
            </div>
          </Field>
          <Button className="w-full !min-h-[52px]" onClick={doCheckout} disabled={checkingOut}>
            <IconPrint className="w-5 h-5" /> {checkingOut ? '…' : t('rooms.checkout')}
          </Button>
        </div>
      </Modal>

      {/* ===== Room service order modal ===== */}
      <Modal
        open={!!rsFor}
        onClose={() => setRsFor(null)}
        title={`${t('rooms.roomService')} · ${rsFor?.room_no || rsFor?.name || rsFor?.number || ''}`}
        wide
      >
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <div className="relative mb-3">
              <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <Input value={rsQ} onChange={(e) => setRsQ(e.target.value)} placeholder={t('tables.searchProducts') || 'Search…'} className="ps-10" />
            </div>
            <div className="max-h-64 overflow-y-auto grid grid-cols-2 gap-2">
              {rsFiltered.map((p) => (
                <button
                  key={p.id}
                  onClick={() => rsAdd(p)}
                  className="card p-2.5 text-start hover:border-accent transition active:scale-[.97]"
                >
                  <div className="text-sm font-bold truncate">{p.name}</div>
                  <div className="font-mono text-sm text-accent-dark dark:text-accent-strong font-bold">{fmtRs(p.sale_rate)}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <div className="text-sm font-bold">
              {t('tables.items')} ({rsLines.reduce((s, l) => s + l.qty, 0)})
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {rsLines.length === 0 ? (
                <p className="text-sm text-muted py-8 text-center">{t('tables.searchProducts')}</p>
              ) : (
                rsLines.map((l) => (
                  <div key={l.product_id} className="flex items-center gap-2 p-2.5 rounded-[8px] bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold truncate">{l.name}</div>
                      <div className="text-xs font-mono text-muted">{fmtRs(l.rate)}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setRsLines((ls) => ls.map((x) => (x.product_id === l.product_id ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))}
                        className="w-8 h-8 grid place-items-center rounded-[8px] bg-white dark:bg-white/10 border border-line dark:border-white/10"
                      >
                        <IconMinus className="w-4 h-4" />
                      </button>
                      <span className="w-7 text-center font-mono font-bold">{l.qty}</span>
                      <button
                        onClick={() => setRsLines((ls) => ls.map((x) => (x.product_id === l.product_id ? { ...x, qty: x.qty + 1 } : x)))}
                        className="w-8 h-8 grid place-items-center rounded-[8px] bg-white dark:bg-white/10 border border-line dark:border-white/10"
                      >
                        <IconPlus className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="w-20 text-end font-mono font-bold text-[15px]">{fmtRs(l.qty * l.rate)}</div>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className={cx('font-bold', fontCls)}>{t('tables.total')}</span>
              <span className="font-mono font-extrabold text-2xl">{fmtRs(rsLines.reduce((s, l) => s + l.qty * l.rate, 0))}</span>
            </div>
            <Button onClick={sendRoomService} disabled={!rsLines.length || rsSending} className="w-full">
              {rsSending ? '…' : t('tables.sendToKitchen')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===== Single bill print modal ===== */}
      <Modal
        open={!!bill}
        onClose={() => setBill(null)}
        title={t('rooms.bill')}
        footer={
          <>
            <Button variant="secondary" onClick={() => window.print()}>
              <IconPrint className="w-5 h-5" /> {t('common.print') || 'Print'}
            </Button>
            <Button onClick={() => setBill(null)}>{t('common.close') || 'Close'}</Button>
          </>
        }
      >
        {bill && (
          <div className="flex justify-center bg-gray-100 dark:bg-white/5 rounded-[12px] p-4">
            <div id="receipt-print-area" className="receipt-80 bg-white text-black p-4 w-full max-w-[300px]">
              <div className="text-center">
                <div className="font-extrabold text-lg">Shopigo</div>
                <div className="text-xs mt-1">{t('rooms.bill')} · {t('rooms.folio')} {bill._room}</div>
                <div className="text-xs">{t('rooms.guest')}: {bill._guest || '-'}</div>
                <div className="text-xs">{new Date().toLocaleString('en-PK')}</div>
              </div>
              <div className="receipt-sep" />
              {(bill._charges || []).map((c, i) => (
                <div key={i} className="flex justify-between text-[13px] py-0.5">
                  <span className="capitalize">{String(c.kind).replace(/_/g, ' ')}{c.note ? ` · ${c.note}` : ''}</span>
                  <span className="font-mono">{fmtRs(c.amount)}</span>
                </div>
              ))}
              <div className="receipt-sep" />
              <div className="flex justify-between font-extrabold text-base">
                <span>{t('rooms.total')}</span>
                <span className="font-mono">{fmtRs(bill._total)}</span>
              </div>
              <div className="text-xs text-center mt-2">{bill._method === 'cash' ? t('rooms.cash') : t('rooms.card')}</div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
