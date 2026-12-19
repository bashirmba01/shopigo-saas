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

// Derives the Settings subscription card state from the billing status API
// (the source of truth), falling back to legacy settings keys only when the
// billing endpoint is unavailable (e.g. installer/offline mode).
export function subscriptionCardState(billingStatus, settingsFallback) {
  if (billingStatus && (billingStatus.plan_name || billingStatus.expires_at || billingStatus.status)) {
    const status = String(billingStatus.status || '').toLowerCase();
    return {
      plan: billingStatus.plan_name || '',
      status,
      expiry: billingStatus.expires_at || billingStatus.trial_ends_at || '',
      isActive: status === 'active' || status === 'trial',
      source: 'billing',
    };
  }
  const s = settingsFallback || {};
  const status = String(s.subscription_status || '').toLowerCase();
  return {
    plan: s.subscription_plan || '',
    status,
    expiry: s.subscription_expiry || '',
    isActive: status === 'active' || status === 'trial',
    source: 'settings',
  };
}
