// Audit helper: best-effort insert into audit_log. Never throws — a failed
// audit write must not break the request that triggered it.
// Fire-and-forget friendly: returns a promise, callers don't need to await.
import { query } from './db.js';

export async function logAudit(userId, action, entity, entityId, details, tenantId) {
  try {
    await query(
      'INSERT INTO audit_log (tenant_id, user_id, action, entity, entity_id, details) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        tenantId ?? null,
        userId ?? null,
        action ?? null,
        entity ?? null,
        entityId ?? null,
        details === undefined ? null : JSON.stringify(details),
      ]
    );
  } catch {
    // best-effort only
  }
}
