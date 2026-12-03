/**
 * Payment gateway integrations (JazzCash / Easypaisa) — STUB.
 * ==========================================================================
 * Why a stub: accepting real money requires the business owner's OWN merchant
 * credentials (JazzCash merchant ID + password + integrity salt, or Easypaisa
 * merchant account + store ID). Those credentials do not exist in this
 * codebase and must never be invented, hardcoded, or faked here.
 *
 * What "real" integration looks like when the owner is ready:
 *   1. The owner signs up for a JazzCash/Easypaisa merchant account and gets
 *      sandbox + production credentials from the bank.
 *   2. Those credentials go into the server's .env (e.g. JAZZCASH_MERCHANT_ID,
 *      JAZZCASH_PASSWORD, JAZZCASH_INTEGRITY_SALT) — never into source code
 *      and never into git. A webhook endpoint verifies the bank's callback
 *      signature server-side before extending any subscription.
 *   3. initiatePayment() below is replaced with a real call to the bank's
 *      API, returning the hosted payment URL / mobile-account push request.
 *
 * Until then the platform runs on MANUAL payments: the tenant pays via
 * JazzCash/Easypaisa to the owner's number, then files a claim with
 * POST /api/billing/renew-request {months, ref}, and the platform owner
 * approves it from the owner panel after confirming the money arrived.
 * This function must NEVER pretend a payment succeeded.
 */

export function isConfigured() {
  return false;
}

/**
 * Attempt to start an online payment for a subscription renewal.
 * Always reports "not_configured" until real merchant credentials exist.
 * @param {{ tenant: object, plan: object, months: number }} _args
 * @returns {{ status: 'not_configured', message: string }}
 */
export async function initiatePayment(_args) {
  return {
    status: 'not_configured',
    message: 'JazzCash/Easypaisa merchant account required — see docs',
  };
}
