// Subscription gate middleware + renewal helper.
//
// requireActiveSubscription: mounted in index.js as app.use('/api', ...) AFTER
// /api/public and BEFORE the business routers. Blocks tenant traffic when the
// subscription is past its 7-day grace window (HTTP 402 {expired:true}) and
// suspended tenants (HTTP 403 {suspended:true}).
//
// Skipped paths (login, health, public signup, owner panel, and the tenant's
// own renewal-request/status endpoints, which must work even when expired).
//
// Note on ordering: this middleware sits ahead of the business routers, which
// run requireAuth per-route. When auth hasn't run yet and a token IS present,
// it runs requireAuth inline so the subscription check has req.user. On auth
// failure requireAuth already answered — the request ends there.
import { requireAuth } from './auth.js';
import { query } from './db.js';
import { trialExpiryFrom } from './subscriptionStatus.js';

export { effectiveSubscriptionStatus, trialExpiryFrom, TRIAL_DAYS } from './subscriptionStatus.js';

export const GRACE_DAYS = 7;

// Matched against req.path with the '/api' mount prefix stripped.
const SKIP = [
  /^\/public(\/|$)/,      // signup
  /^\/auth\/login$/,      // login must answer so clients can show messages
  /^\/auth\/pin-login$/,  // same for PIN login
  /^\/health$/,           // liveness probe
  /^\/owner(\/|$)/,       // platform-owner traffic has no tenant
  /^\/billing\/renew-request$/, // tenants file payment claims even when expired
  /^\/billing\/status$/,        // expired screen needs plan/expiry without a 402
  /^\/license(\/|$)/,     // editions catalog + trial + activation (always public)
  /^\/settings$/,         // Gate() checks /api/settings on every nav; let it return data
  /^\/school\/student\/login$/, // student remote login
  /^\/school\/parent\/lookup$/, // parent & student lookup
  /^\/school\/live-sync(\/|$)/, // real-time live sync SSE and broadcast
];

export function subscriptionSkipped(path) {
  return SKIP.some((re) => re.test(path || ''));
}

async function loadSubscription(tenantId) {
  const r = await query(
    `SELECT s.*, t.status AS tenant_status, p.name AS plan_name
     FROM subscriptions s
     JOIN tenants t ON t.id = s.tenant_id
     LEFT JOIN plans p ON p.id = s.plan_id
     WHERE s.tenant_id = $1`,
    [tenantId]
  );
  return r.rows[0] || null;
}

// Self-heal: tenants provisioned outside the public signup path (SaaS
// approval, imports, restores) can exist without a subscriptions row.
// Billing status then 404'd and the Settings card rendered Expired / —
// for a live trial. Create the trial row the signup path would have:
// 30 days from tenant creation.
export async function ensureSubscription(tenantId) {
  const existing = await loadSubscription(tenantId);
  if (existing) return existing;
  const t = await query('SELECT id, created_at FROM tenants WHERE id = $1', [tenantId]);
  if (!t.rows[0]) return null;
  const plan = await query('SELECT id FROM plans ORDER BY id ASC LIMIT 1');
  const startsAt = t.rows[0].created_at || new Date().toISOString();
  const expiresAt = trialExpiryFrom(startsAt);
  await query(
    `INSERT INTO subscriptions (tenant_id, plan_id, starts_at, expires_at, status, trial_ends_at)
     VALUES ($1, $2, $3, $4, 'trial', $4)
     ON CONFLICT (tenant_id) DO NOTHING`,
    [tenantId, plan.rows[0]?.id ?? null, startsAt, expiresAt]
  );
  return loadSubscription(tenantId);
}

export async function requireActiveSubscription(req, res, next) {
  if (subscriptionSkipped(req.path)) return next();

  if (!req.user && !req.platformOwner) {
    let authed = false;
    await requireAuth(req, res, () => {
      authed = true;
    });
    if (!authed) return; // requireAuth already answered (401/403)
  }

  if (req.platformOwner) return next(); // no tenant on platform traffic
  if (!req.user) return next(); // safety net — auth middleware answers 401

  const sub = await loadSubscription(req.user.tenantId);
  if (!sub) return next(); // fail open on data anomaly; signup always creates one

  if (sub.tenant_status === 'suspended') {
    return res.status(403).json({ error: 'Tenant account is suspended', suspended: true });
  }

  const expiresAt = sub.expires_at ? new Date(sub.expires_at) : null;
  const expiresMs = expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt.getTime() : null;
  if (expiresMs === null) return next();

  const now = Date.now();
  if (now > expiresMs + GRACE_DAYS * 86400000) {
    return res.status(402).json({
      error: 'Subscription expired',
      expired: true,
      expires_at: sub.expires_at,
    });
  }
  if (now > expiresMs) {
    res.set('X-Subscription-Grace', 'true');
    res.set('X-Subscription-Expires', expiresAt.toISOString());
  }
  return next();
}

// Shared renewal logic for /api/billing/renew, /api/owner extend and
// billing-request approval. Adds `months` starting from the later of "now"
// and the current expiry — an already-expired tenant gets a full fresh period
// rather than paying for days already lost. Flips the subscription to
// 'active' and promotes trial tenants to 'active' so owner MRR/stats count
// them. Returns { expires_at, months }.
export async function extendSubscription(tenantId, months) {
  const n = Number(months);
  if (!Number.isInteger(n) || n < 1 || n > 36) {
    const e = new Error('months must be an integer between 1 and 36');
    e.status = 400;
    throw e;
  }
  const sub = await ensureSubscription(tenantId);
  if (!sub) {
    const e = new Error('No subscription found for tenant');
    e.status = 404;
    throw e;
  }
  const now = new Date();
  const current = sub.expires_at ? new Date(sub.expires_at) : now;
  const base = current > now ? current : now;
  const nextExpiry = new Date(base);
  nextExpiry.setMonth(nextExpiry.getMonth() + n);
  const iso = nextExpiry.toISOString();

  await query("UPDATE subscriptions SET expires_at = $1, status = 'active' WHERE tenant_id = $2", [
    iso,
    tenantId,
  ]);
  // A renewing tenant leaves the trial state; suspended tenants stay suspended
  // (unsuspend is a separate owner action).
  await query("UPDATE tenants SET status = 'active' WHERE id = $1 AND status = 'trial'", [tenantId]);
  return { expires_at: iso, months: n };
}
