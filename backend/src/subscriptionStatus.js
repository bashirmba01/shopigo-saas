// Pure subscription-status helpers (no DB/auth imports, unit-testable).

export const TRIAL_DAYS = 30;

// Trial expiry for a tenant provisioned at `createdAt` (ISO string/Date).
export function trialExpiryFrom(createdAt) {
  const base = createdAt ? new Date(createdAt) : new Date();
  const start = Number.isNaN(base.getTime()) ? new Date() : base;
  return new Date(start.getTime() + TRIAL_DAYS * 86400000).toISOString();
}

// The status a client should display: a stored 'trial'/'active' whose
// expiry has passed is 'expired' (with its date still shown); suspended
// tenants stay 'suspended' regardless of dates.
export function effectiveSubscriptionStatus(sub, nowMs = Date.now()) {
  if (!sub) return 'expired';
  if (sub.tenant_status === 'suspended') return 'suspended';
  const status = String(sub.status || '').toLowerCase();
  if (status === 'revoked') return 'revoked';
  const exp = sub.expires_at ? new Date(sub.expires_at).getTime() : NaN;
  if (!Number.isNaN(exp) && exp < nowMs) return 'expired';
  return status || 'trial';
}
