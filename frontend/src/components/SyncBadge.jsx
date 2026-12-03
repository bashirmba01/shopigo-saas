// Topbar connectivity + sync status badge.
// Shows: Online (green), Offline (amber), Syncing (spinner), pending outbox
// count, and a "Sync now" button that pushes offline sales + pulls snapshots.
import { useCallback, useEffect, useState } from 'react';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { useOffline } from '../offline/useOffline';
import { outboxCount, syncNow } from '../offline/sync';

export default function SyncBadge() {
  const { t } = useLang();
  const toast = useToast();
  const { online } = useOffline();
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(() => {
    outboxCount().then(setPending).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 10000);
    const onOnline = () => refresh();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onOnline);
    };
  }, [refresh]);

  const doSync = async () => {
    if (syncing || !online) return;
    setSyncing(true);
    try {
      const r = await syncNow();
      window.dispatchEvent(new CustomEvent('shopigo_sync_completed'));
      await refresh();
      if (r.offline) {
        toast.info('Offline — sales stay queued');
      } else if (r.pushError || r.pullError) {
        toast.error(r.pushError || r.pullError);
      } else if (r.pushed > 0) {
        toast.success(`${r.pushed} sale${r.pushed === 1 ? '' : 's'} synced`);
      } else {
        toast.info('Already up to date');
      }
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED' && err?.message !== 'NETWORK_ERROR') toast.error(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const dot = syncing ? (
    <span className="w-3 h-3 rounded-full border-2 border-accent border-t-transparent animate-spin" />
  ) : (
    <span
      className={`w-2 h-2 rounded-full ${
        online ? 'bg-success animate-pulse' : 'bg-amber-500'
      }`}
    />
  );

  return (
    <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold rounded-full px-3 py-1.5 border bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/20 text-success">
      {dot}
      {syncing ? 'Syncing…' : online ? t('common.online') : 'Offline'}
      {pending > 0 && (
        <span
          title={`${pending} sale${pending === 1 ? '' : 's'} waiting to sync`}
          className="ms-1 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full bg-amber-500 text-white text-[11px] font-extrabold"
        >
          {pending}
        </span>
      )}
      <button
        onClick={doSync}
        disabled={syncing || !online}
        title="Sync now"
        className="ms-1 underline underline-offset-2 decoration-dotted hover:no-underline disabled:no-underline disabled:opacity-50"
      >
        Sync now
      </button>
    </span>
  );
}
