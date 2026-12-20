// Subscription renewal from Settings.
//
// A tenant can never renew itself: renewal happens only after the platform
// owner confirms payment and approves the request. The Settings UI therefore
// files a renewal *request* (POST /api/billing/renew-request) and reports
// exactly that — it must never claim "Subscription renewed" or flip the
// subscription status locally.

export const RENEW_MONTH_OPTIONS = [1, 3, 6, 12];

export function buildRenewRequest(months, ref) {
  const n = Number(months);
  if (!Number.isInteger(n) || n < 1 || n > 36) {
    throw new Error('months must be an integer between 1 and 36');
  }
  const cleanRef = ref ? String(ref).trim().slice(0, 120) : '';
  return { months: n, ref: cleanRef || undefined };
}

// Files the renewal request through the billing API. The outcome kind is
// always 'request-sent' — there is intentionally no 'renewed' outcome here,
// because only the owner's approval (server-side) can extend a subscription.
export async function submitRenewRequest(renewRequestFn, months, ref) {
  const payload = buildRenewRequest(months, ref);
  const result = await renewRequestFn(payload.months, payload.ref);
  return { kind: 'request-sent', request: result };
}

// True only when a billing-status payload actually carries subscription
// fields. A bare `{ ok: true }` stub (offline fallback tail) must NOT count
// as "billing answered" — that stub previously blocked the settings
// fallback and the card rendered Expired / — for live trial tenants.
export function hasBillingFields(billingStatus) {
  return Boolean(
    billingStatus &&
      (billingStatus.plan_name || billingStatus.expires_at || billingStatus.trial_ends_at || billingStatus.status)
  );
}

function expiryIsFuture(expiry, now = Date.now()) {
  if (!expiry) return null; // unknown — caller decides from status alone
  if (String(expiry).toLowerCase() === 'lifetime') return true;
  const t = new Date(expiry).getTime();
  if (Number.isNaN(t)) return null;
  return t >= now;
}

function deriveIsActive(status, expiry) {
  if (status !== 'active' && status !== 'trial') return false;
  // A trial/active row whose expiry date has passed is expired, whatever
  // the stored status string says.
  return expiryIsFuture(expiry) !== false;
}

// Matches the backend gate (backend/src/subscription.js GRACE_DAYS): the
// app stays usable for 7 days past expiry, then the expired screen gates.
export const SUBSCRIPTION_GRACE_DAYS = 7;

// Date-aware subscription gate decision for the app shell. Input is a
// subscriptionCardState() result ({status, expiry}).
//
// The previous gate compared the settings status string to 'active' only,
// so every TRIAL tenant (status 'trial', expiry in the future) was bounced
// to /subscription-expired — which then displayed the future expiry date
// under "Expired on". The date is the authority here:
//   - revoked/suspended gate immediately, whatever the date says;
//   - past expiry + grace gates, whatever the status string says;
//   - a future expiry never gates, even if a stale mirrored status string
//     still says 'expired' (renewals update the date first);
//   - inside the grace window the app stays open (renew banner territory);
//   - with no usable date, the status string decides.
export function subscriptionGateState(card, now = Date.now()) {
  const status = String(card?.status || '').toLowerCase();
  const expiry = card?.expiry || '';
  if (status === 'revoked' || status === 'suspended') {
    return { gated: true, reason: status };
  }
  if (String(expiry).toLowerCase() === 'lifetime') {
    return { gated: false, reason: 'lifetime' };
  }
  const t = expiry ? new Date(expiry).getTime() : NaN;
  if (!Number.isNaN(t)) {
    if (now > t + SUBSCRIPTION_GRACE_DAYS * 86400000) {
      return { gated: true, reason: 'expired' };
    }
    if (now > t) return { gated: false, reason: 'grace' };
    return { gated: false, reason: status === 'trial' ? 'trial' : 'active' };
  }
  if (status === 'expired') return { gated: true, reason: 'expired' };
  return { gated: false, reason: status || 'active' };
}

// Derives the Settings subscription card state from the billing status API
// (the source of truth), falling back to legacy settings keys only when the
// billing endpoint is unavailable (e.g. installer/offline mode).
export function subscriptionCardState(billingStatus, settingsFallback) {
  if (hasBillingFields(billingStatus)) {
    const status = String(billingStatus.status || '').toLowerCase();
    const expiry = billingStatus.expires_at || billingStatus.trial_ends_at || '';
    return {
      plan: billingStatus.plan_name || '',
      status,
      expiry,
      isActive: deriveIsActive(status, expiry),
      source: 'billing',
    };
  }
  const s = settingsFallback || {};
  const status = String(s.subscription_status || '').toLowerCase();
  const expiry = s.subscription_expiry || '';
  return {
    plan: s.subscription_plan || '',
    status,
    expiry,
    isActive: deriveIsActive(status, expiry),
    source: 'settings',
  };
}

// Maps the MBA SoftHub SaaS status payload (api.mbasofthub.com
// /api/saas/status, cached by shopigoSaasService) into the billing-status
// shape the Settings card consumes. The SaaS record is the source of truth
// for cloud tenants: an approved trial must render Active with its real
// expiry date, and a lapsed one Expired WITH the date it lapsed.
export function saasStatusToBilling(saas) {
  if (!saas) return null;
  const rawExpiry = saas.expiresAt || saas.expires_at || '';
  const expiry =
    rawExpiry && String(rawExpiry).toLowerCase() !== 'unactivated' ? String(rawExpiry) : '';
  const future = expiryIsFuture(expiry);
  const rawStatus = String(saas.status || '').toLowerCase();
  const effective = String(saas.effectiveStatus || '').toLowerCase();
  let status;
  if (rawStatus === 'revoked' || saas.isRevoked) status = 'revoked';
  else if (saas.isLocked || effective === 'suspended') status = 'suspended';
  else if (future === false) status = 'expired';
  else if (saas.isTrial || rawStatus === 'trial') status = 'trial';
  else if (rawStatus === 'active' || effective === 'active') status = 'active';
  else status = rawStatus || 'trial';
  return {
    plan_name: status === 'trial' ? '1-Month Free Trial' : 'Cloud SaaS ERP',
    status,
    expires_at: expiry,
    trial_ends_at: status === 'trial' ? expiry : '',
    days_remaining: Number(saas.daysRemaining ?? 0),
  };
}
