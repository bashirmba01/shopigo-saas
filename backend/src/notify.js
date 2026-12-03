// notify.js: lightweight in-app notifications. Best-effort by design —
// failures never break the calling flow.
//
// notify(tenantId, {type, title, body, link}, clientOrQuery?)
//
// Pass the transaction's client when the notification must commit/roll back
// atomically with other writes (e.g. low-stock alerts inside the sale
// transaction). Omit it to use the pooled connection for post-commit events
// (KOT created, KOT ready, day-close).
import { query as poolQuery, nowIso } from './db.js';

export async function notify(tenantId, { type, title, body = null, link = null } = {}, clientOrQuery = null) {
  try {
    const run = clientOrQuery ? clientOrQuery.query.bind(clientOrQuery) : poolQuery;
    await run(
      'INSERT INTO notifications (tenant_id, type, title, body, link, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [tenantId, type || 'info', title || '', body, link, nowIso()]
    );
  } catch {
    /* notifications are best-effort */
  }
}
