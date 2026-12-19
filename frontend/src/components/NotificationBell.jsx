// NotificationBell: header bell for the in-app notification feed.
// Polls /api/notifications, shows an unread badge, opens a dropdown with the
// latest 30, and — on the counter side — plays a distinct chime + toast when
// a NEW kot_ready notification arrives.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { IconBell } from './icons';
import { chimeReady } from '../chime';
import { cx } from './ui';

function timeAgo(iso, t) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (!Number.isFinite(min) || min < 1) return t('notif.justNow');
  if (min < 60) return t('notif.minAgo').replace('{n}', String(min));
  const hr = Math.floor(min / 60);
  if (hr < 24) return t('notif.hourAgo').replace('{n}', String(hr));
  return t('notif.dayAgo').replace('{n}', String(Math.floor(hr / 24)));
}

export default function NotificationBell() {
  const { t } = useLang();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [missing, setMissing] = useState(false); // endpoint not built yet
  const seenRef = useRef(new Set());
  const initRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await api('/api/notifications');
      // Contract: { notifications: [...], unread_count }. Tolerate `data` too.
      const list = Array.isArray(r?.notifications)
        ? r.notifications
        : Array.isArray(r?.data)
          ? r.data
          : [];
      setItems(list);
      setUnread(
        typeof r?.unread_count === 'number'
          ? r.unread_count
          : list.filter((n) => !n.is_read).length
      );
      setMissing(false);
      if (initRef.current) {
        // Any kot_ready we haven't seen before -> counter alert.
        const freshKot = list.filter((n) => n.type === 'kot_ready' && !seenRef.current.has(n.id));
        if (freshKot.length > 0) {
          chimeReady();
          freshKot.forEach((n) => toast.success(n.title || t('notif.orderReady')));
        }

        // Real-time Field Order Booked Notification for Admin (Pharmigo style)
        const freshOrders = list.filter((n) => n.type === 'order_booked' && !seenRef.current.has(n.id));
        if (freshOrders.length > 0) {
          chimeReady();
          freshOrders.forEach((n) => {
            toast.success(
              `${n.title || 'New Order Booked'} ${n.body ? `— ${n.body}` : ''}`,
              { duration: 8000 }
            );
          });
        }
      }
      seenRef.current = new Set(list.map((n) => n.id));
      initRef.current = true;
    } catch (err) {
      if (err?.status === 404) setMissing(true); // endpoint not built yet
      /* otherwise silent: bell is auxiliary */
    }
  }, [toast, t]);

  useEffect(() => {
    load();
    const poll = setInterval(load, 7000);
    return () => clearInterval(poll);
  }, [load]);

  // Close dropdown on outside click.
  const wrapRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open ]);

  const markAll = async () => {
    // Optimistic: endpoint may 404 while another worker builds it.
    setUnread(0);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await api('/api/notifications/read-all', { method: 'POST' });
    } catch {
      /* noop */
    }
  };

  const openItem = async (n) => {
    try {
      await api(`/api/notifications/${n.id}/read`, { method: 'POST' });
    } catch {
      /* noop */
    }
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    setUnread((u) => Math.max(0, u - (n.is_read ? 0 : 1)));
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-10 h-10 grid place-items-center rounded-[8px] text-muted hover:bg-gray-100 dark:hover:bg-white/10 transition active:scale-[0.97] relative"
        aria-label={t('notif.title')}
        aria-expanded={open}
      >
        <IconBell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute top-1 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-extrabold grid place-items-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 mt-2 w-[340px] max-w-[90vw] card shadow-2xl z-[150] overflow-hidden page-enter">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line dark:border-white/10">
            <span className="font-bold">{t('notif.title')}</span>
            <button onClick={markAll} className="text-xs font-bold text-accent-dark dark:text-accent-strong hover:underline">
              {t('notif.markAllRead')}
            </button>
          </div>
          <div className="max-h-[380px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-8 px-4 text-center">
                <IconBell className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                <p className="text-sm font-bold text-gray-500 dark:text-gray-400">{t('notif.empty')}</p>
                <p className="text-xs text-muted mt-1">{t('notif.emptyHint')}</p>
                {missing && (
                  <p className="text-[11px] text-muted mt-2 font-mono">GET /api/notifications → 404</p>
                )}
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => openItem(n)}
                  className={cx(
                    'w-full text-start px-4 py-3 border-b border-line/60 dark:border-white/5 hover:bg-gray-50 dark:hover:bg-white/5 transition',
                    !n.is_read && 'bg-accent-light/40 dark:bg-accent/10'
                  )}
                >
                  <div className="text-sm font-bold text-[#111418] dark:text-gray-100">
                    {n.title}
                    {!n.is_read && (
                      <span className="ms-2 inline-block w-2 h-2 rounded-full bg-accent align-middle" />
                    )}
                  </div>
                  {n.body && <div className="text-xs text-muted mt-0.5 line-clamp-2">{n.body}</div>}
                  <div className="text-[11px] text-muted font-mono mt-1">
                    {timeAgo(n.created_at, t)}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
