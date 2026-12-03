// Real-Time Academic Live Sync Service (Pharmigo Style)
// Connects via Server-Sent Events (SSE) + BroadcastChannel (0ms intra-tab) + Polling fallback.
import { playNotificationChime } from '../chime';

class AcademicLiveSyncService {
  constructor() {
    this.clientId = 'cli_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    this.lastTimestamp = 0;
    this.lastSeq = 0;
    this.eventSource = null;
    this.pollInterval = null;
    this.status = 'disconnected'; // 'connected' | 'syncing' | 'offline'
    this.listeners = new Set();
    this.processedEventIds = new Set();
    this.broadcastChannel = null;

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel('shopigo_realtime_channel');
        this.broadcastChannel.onmessage = (e) => {
          if (e.data) this.handleIncomingEvent(e.data, false);
        };
      } catch (err) {
        console.warn('BroadcastChannel not supported or blocked:', err);
      }
    }
  }

  hasLocalBackendServer() {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname;
    const p = window.location.port;
    // Vite dev server proxies /api to :4000; static preview/Cloudflare Pages hosts do not run SSE at /api/school/*
    return (h === 'localhost' || h === '127.0.0.1') && p === '5173';
  }

  init() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    if (!this.hasLocalBackendServer()) {
      this.status = 'connected';
      this.notifyStatus();
      return;
    }

    // 1. Initial catch-up
    this.fetchCatchupHistory();

    // 2. Connect SSE stream
    this.connectSSE();

    // 3. Resilient polling fallback (every 10s when tab is visible)
    this.pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      this.fetchCatchupHistory();
    }, 10000);

    // Re-connect on window focus, visibility change, or network reconnect
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.connectSSE();
        this.fetchCatchupHistory();
      });
      window.addEventListener('focus', () => {
        this.fetchCatchupHistory();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.fetchCatchupHistory();
        }
      });
    }
  }

  connectSSE() {
    try {
      if (this.eventSource) {
        this.eventSource.close();
      }

      this.eventSource = new EventSource('/api/school/live-sync/events');

      this.eventSource.onopen = () => {
        this.status = 'connected';
        this.notifyStatus();
      };

      this.eventSource.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data);
          this.handleIncomingEvent(event, true);
        } catch {
          // Keep-alive or ping
        }
      };

      this.eventSource.onerror = () => {
        this.status = 'offline';
        this.notifyStatus();
      };
    } catch {
      this.status = 'offline';
      this.notifyStatus();
    }
  }

  async fetchCatchupHistory() {
    try {
      const res = await fetch(`/api/school/live-sync/history?sinceSeq=${this.lastSeq}&since=${this.lastTimestamp}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.events && Array.isArray(data.events)) {
        for (const evt of data.events) {
          this.handleIncomingEvent(evt, false);
        }
      }
      if (data.latestSeq !== undefined && data.latestSeq > this.lastSeq) {
        this.lastSeq = data.latestSeq;
      }
      if (data.latestTimestamp && data.latestTimestamp > this.lastTimestamp) {
        this.lastTimestamp = data.latestTimestamp;
      }
    } catch {
      // Ignore network errors when server is unreachable
    }
  }

  handleIncomingEvent(event, propagateToChannel = true) {
    if (!event || !event.id) return;
    if (this.processedEventIds.has(event.id)) return;
    this.processedEventIds.add(event.id);

    if (this.processedEventIds.size > 200) {
      const first = this.processedEventIds.values().next().value;
      this.processedEventIds.delete(first);
    }

    if (event.seq && event.seq > this.lastSeq) {
      this.lastSeq = event.seq;
    }
    if (event.timestamp && event.timestamp > this.lastTimestamp) {
      this.lastTimestamp = event.timestamp;
    }

    // Propagate to intra-tab BroadcastChannel
    if (propagateToChannel && this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(event);
      } catch {
        /* noop */
      }
    }

    // Notify React listeners
    this.listeners.forEach((cb) => {
      try {
        cb(event);
      } catch (err) {
        console.error('Error in live sync listener:', err);
      }
    });

    // Play subtle notification chime
    playNotificationChime();

    // Also dispatch global DOM CustomEvent
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('academic:live_sync', { detail: event }));
    }
  }

  async broadcast(type, payload) {
    const event = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type,
      payload,
      senderId: this.clientId,
      timestamp: Date.now(),
    };

    this.handleIncomingEvent(event, true);

    try {
      await fetch('/api/school/live-sync/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, payload }),
      });
    } catch {
      // Network broadcast fallback
    }
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  notifyStatus() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('academic:live_sync_status', { detail: { status: this.status } }));
    }
  }

  getStatus() {
    return this.status;
  }
}

export const liveSyncService = new AcademicLiveSyncService();
