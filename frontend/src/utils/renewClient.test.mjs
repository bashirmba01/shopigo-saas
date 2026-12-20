// Renew-client wiring tests: direct SaaS delivery outcomes + auth headers.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  buildSaasRenewPayload,
  isTenantTokenUsable,
  renewAuthHeaders,
  renewOutcome,
  submitRenewRequest,
} from './subscriptionRenew.js';

const here = dirname(fileURLToPath(import.meta.url));
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');
const settingsSrc = readFileSync(join(here, '../pages/Settings.jsx'), 'utf8');
const expiredSrc = readFileSync(join(here, '../pages/SubscriptionExpired.jsx'), 'utf8');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; console.log(`ok - ${name}`); }
  else { fail += 1; console.log(`FAIL - ${name}`); }
}

function fakeJwt(expSec) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64({ exp: expSec, role: 'tenant_session' })}.sig`;
}
const now = Date.now();

// Outcome mapping (honest UI states, never 'renewed')
check('sent outcome', renewOutcome({ delivered: 'sent' }) === 'request-sent');
check('alreadyPending outcome', renewOutcome({ alreadyPending: true, delivered: 'already-pending' }) === 'already-pending');
check('queued outcome', renewOutcome({ delivered: 'queued' }) === 'queued');
check('bare result defaults to request-sent', renewOutcome({}) === 'request-sent');

const sent = await submitRenewRequest(async () => ({ delivered: 'sent', requestId: 7 }), 3, 'JC-1');
check('submitRenewRequest sent kind', sent.kind === 'request-sent' && sent.request.requestId === 7);
const dup = await submitRenewRequest(async () => ({ alreadyPending: true, delivered: 'already-pending' }), 3, '');
check('submitRenewRequest already-pending kind', dup.kind === 'already-pending');
const queued = await submitRenewRequest(async () => ({ delivered: 'queued' }), 12, '');
check('submitRenewRequest queued kind', queued.kind === 'queued');

// Direct SaaS payload
const payload = buildSaasRenewPayload('qa-test-shop.shopigo.mbasofthub.com', 6, ' EP-9 ');
check('payload domain/product/months', payload.domain === 'qa-test-shop.shopigo.mbasofthub.com' && payload.productCode === 'SHP' && payload.months === 6);
check('payload paymentRef trimmed', payload.paymentRef === 'EP-9');

// Tenant token usability + auth header preference
const fresh = fakeJwt(Math.floor(now / 1000) + 3600);
const stale = fakeJwt(Math.floor(now / 1000) + 60); // inside 5-min margin
const expired = fakeJwt(Math.floor(now / 1000) - 10);
check('fresh token usable', isTenantTokenUsable(fresh, now) === true);
check('token inside safety margin unusable', isTenantTokenUsable(stale, now) === false);
check('expired token unusable', isTenantTokenUsable(expired, now) === false);
check('garbage token unusable', isTenantTokenUsable('not-a-jwt', now) === false);
check('fresh token wins over license', renewAuthHeaders({ tenantToken: fresh, licenseKey: 'LIC' }).Authorization === `Bearer ${fresh}`);
check('license fallback when token stale', renewAuthHeaders({ tenantToken: stale, licenseKey: 'LIC' }).Authorization === 'Bearer LIC');
check('no credential -> no header', Object.keys(renewAuthHeaders({})).length === 0);

// Wiring: fallback delivers directly with tenant credentials + queue fallback
check('direct POST to SaaS renew endpoint', fallbackSrc.includes('/api/saas/renew-request'));
check('auth headers attached', fallbackSrc.includes('renewAuthHeaders({ tenantToken, licenseKey: getCachedLicenseKey() })'));
check('tenant domain header attached', fallbackSrc.includes("'x-tenant-domain': domain"));
check('401 refresh retry', fallbackSrc.includes('/api/saas/tenant-token/refresh') && fallbackSrc.includes('res.status === 401'));
check('queue fallback persists request', fallbackSrc.includes("key: 'renewal_request_pending'"));
check('queued flush after login', fallbackSrc.includes('flushQueuedRenewal'));
check('tenant token stored at cloud login', fallbackSrc.includes('storeTenantToken(d.tenantToken'));
check('definitive 4xx surfaces (no silent queue)', fallbackSrc.includes('Renewal request rejected (HTTP ${res.status})'));

// Wiring: honest UI states in both surfaces
check('Settings shows already-pending state', settingsSrc.includes("'sub.requestAlreadyPending'"));
check('Settings shows queued state', settingsSrc.includes("'sub.requestQueued'"));
check('Expired page shows already-pending state', expiredSrc.includes("'sub.requestAlreadyPending'"));
check('Expired page shows queued state', expiredSrc.includes("'sub.requestQueued'"));

console.log(`\nrenewClient: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
