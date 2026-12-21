// Sync-auth wiring tests: snapshot push/pull must carry the tenant
// session token. The SaaS sync endpoints answer 401 "session token
// required" without Authorization, so a bare x-tenant-domain call
// silently syncs nothing (cross-device data never arrives).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const fallbackSrc = readFileSync(join(here, '../offline/cloudFallback.js'), 'utf8');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; console.log(`ok - ${name}`); }
  else { fail += 1; console.log(`FAIL - ${name}`); }
}

check('tenant sync fetch helper exists', fallbackSrc.includes('async function fetchTenantSync('));
check('sync helper attaches tenant auth headers', fallbackSrc.includes('...renewAuthHeaders({ tenantToken, licenseKey: getCachedLicenseKey() })'));
check('sync helper keeps tenant domain header', fallbackSrc.includes("'x-tenant-domain': getShopigoTenantDomain()"));
check('sync helper refreshes stale token before attempt', fallbackSrc.includes('if (!isTenantTokenUsable(tenantToken)) tenantToken = (await refreshTenantToken())'));
check('sync helper retries once on 401 after refresh', /if \(res\.status === 401\) \{\s*const fresh = await refreshTenantToken\(\);\s*if \(fresh\) res = await attempt\(fresh\);/.test(fallbackSrc));
check('push uses tenant sync fetch', fallbackSrc.includes('fetchTenantSync(`${CLOUD_SYNC_BASE}/api/shopigo/sync-batch`'));
check('pull uses tenant sync fetch', fallbackSrc.includes('fetchTenantSync(\n      `${CLOUD_SYNC_BASE}/api/shopigo/sync?tenant_id='));
check('no bare unauthenticated sync fetch remains', !/await fetch\(\s*`\$\{CLOUD_SYNC_BASE\}\/api\/shopigo\/sync/.test(fallbackSrc));

console.log(`\nsyncAuth: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
