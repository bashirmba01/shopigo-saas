// Installer license model — on-premise / one-time-license deployments.
//
// EVERYTHING in this module is active ONLY when process.env.MODE ===
// 'installer'. In SaaS mode (default) the helpers are no-ops and the routes
// answer 404 {mode:'saas'} — the SaaS subscription flow is never touched.
//
// License state machine:
//   no_license  → no row / no key activated yet        → login blocked
//   suspended   → vendor-suspended                      → login blocked NOW
//                  (data is NEVER deleted — suspend-only product policy)
//   expired     → expires_at passed:
//                   - still inside the 7-day grace     → login allowed, grace_until reported
//                   - past the grace window            → login blocked
//   active      → login allowed
//
// Vendor operations (renew / suspend / change device cap): PATCH
// /api/license/admin with a tenant-admin token.
import rateLimit from 'express-rate-limit';
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { logAudit } from '../audit.js';
import {
  CODE_TO_PACK, isV2Key, verifyLicenseKeyV2, verifyLegacyKey, legacyEnabled,
  licenseKeyHash, maskLicenseKey,
} from '../licenseCrypto.js';

export const GRACE_DAYS = 7;

export function isInstaller() {
  return process.env.MODE === 'installer';
}

export async function initLicenseSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS licenses (
      id serial PRIMARY KEY,
      license_key text UNIQUE NOT NULL,
      tenant_id int REFERENCES tenants(id),
      type text DEFAULT 'installer',
      status text DEFAULT 'active',
      expires_at timestamptz,
      max_devices int DEFAULT 3,
      last_check_at timestamptz,
      created_at timestamptz DEFAULT now()
    )`);
  await query(`
    CREATE TABLE IF NOT EXISTS license_devices (
      id serial PRIMARY KEY,
      license_id int REFERENCES licenses(id) ON DELETE CASCADE,
      device_id text NOT NULL,
      first_seen timestamptz DEFAULT now(),
      UNIQUE (license_id, device_id)
    )`);
}

// The installer box holds exactly ONE local tenant: the seeded default
// tenant (lowest tenants.id). A license row belongs to this box when its
// tenant_id matches that tenant.
async function getDefaultTenantId() {
  const r = await query('SELECT id FROM tenants ORDER BY id ASC LIMIT 1');
  return r.rows[0] ? r.rows[0].id : null;
}

export async function getInstallerLicense() {
  if (!isInstaller()) return null;
  const tid = await getDefaultTenantId();
  if (tid == null) return null;
  const r = await query(
    "SELECT * FROM licenses WHERE tenant_id = $1 AND type = 'installer' ORDER BY id DESC LIMIT 1",
    [tid]
  );
  return r.rows[0] || null;
}

function graceUntilOf(expiresAt) {
  const exp = expiresAt ? new Date(expiresAt).getTime() : NaN;
  if (Number.isNaN(exp)) return null;
  return new Date(exp + GRACE_DAYS * 24 * 60 * 60 * 1000);
}

// Pure license state machine (unit-testable; checkLicense wraps it with
// the DB read). Suspended/unknown statuses block immediately and data is
// never deleted; expiry blocks only after the 7-day grace window.
export function licenseState(lic, nowMs = Date.now()) {
  if (!lic) return { ok: false, reason: 'no_license', state: 'no_license' };
  const status = String(lic.status || '').toLowerCase();
  if (status === 'suspended') return { ok: false, reason: 'suspended', state: 'suspended' };
  if (status !== 'active') return { ok: false, reason: 'inactive', state: status || 'inactive' };
  const graceUntil = graceUntilOf(lic.expires_at);
  if (graceUntil) {
    if (nowMs > graceUntil.getTime()) {
      return { ok: false, reason: 'expired', state: 'expired', grace_until: graceUntil.toISOString() };
    }
    if (nowMs > new Date(lic.expires_at).getTime()) {
      return { ok: true, state: 'grace', in_grace: true, grace_until: graceUntil.toISOString() };
    }
  }
  return { ok: true, state: 'active' };
}

export async function checkLicense() {
  // SaaS mode: licenses don't exist — always pass.
  if (!isInstaller()) return { ok: true };
  return licenseState(await getInstallerLicense());
}

// Cheap best-effort stamp of the last successful license check.
export async function touchLicenseCheck() {
  if (!isInstaller()) return;
  try {
    const lic = await getInstallerLicense();
    if (lic) await query('UPDATE licenses SET last_check_at = $1 WHERE id = $2', [nowIso(), lic.id]);
  } catch {
    // Never fail a login over bookkeeping.
  }
}

function maskKey(key) {
  const k = String(key || '');
  if (k.length <= 8) return '****';
  return `${k.slice(0, 4)}${'*'.repeat(Math.max(4, k.length - 8))}${k.slice(-4)}`;
}

async function devicesUsed(licenseId) {
  const r = await query('SELECT COUNT(*) AS c FROM license_devices WHERE license_id = $1', [licenseId]);
  return Number(r.rows[0].c);
}

// License key cryptography lives in ../licenseCrypto.js (Ed25519 v2 keys,
// verify-only; legacy MBA keys only behind ALLOW_LEGACY_LICENSE_KEYS=1).
// The old in-repo signing salt is gone from the activation path.

export { CODE_TO_PACK };

// GET /api/license/edition-info — PUBLIC: get active edition, branding, trial and license status
export const licenseRouter = newRouter();
const router = licenseRouter;

// SaaS mode: license routes must not read or write tenant state. edition-info
// answers a minimal mode marker (the login page tolerates missing fields);
// every state-changing route 404s. Installer mode passes through.
router.use((req, res, next) => {
  if (isInstaller()) return next();
  if (req.path === '/edition-info' && req.method === 'GET') {
    return res.json({ ok: true, mode: 'saas' });
  }
  return res.status(404).json({ error: 'Not applicable in SaaS mode', mode: 'saas' });
});

// Brute-force guard for the two public write routes.
const licenseWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many license attempts — try again later' },
});

router.get('/edition-info', async (req, res) => {
  try {
    const tid = await getDefaultTenantId();
    if (tid == null) {
      return res.json({
        ok: true, active_pack: 'chakki', store_name: 'Shopigo',
        is_licensed: false, license_pack: null,
        trial_active: false, trial_days_left: 0, trial_used: false, trial_pack: null,
      });
    }
    const sRes = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
    const sMap = {};
    for (const r of sRes.rows) sMap[r.key] = r.value;

    const activePack = sMap.business_pack || 'chakki';
    const storeName = sMap.store_name || 'Shopigo';
    const licStatus = sMap.license_status || 'none';
    const licPack = sMap.license_pack || null;
    const trialStartedAt = sMap.trial_started_at || null;
    const trialPack = sMap.trial_pack || null;

    let trialActive = false;
    let trialDaysLeft = 0;
    if (trialStartedAt) {
      const elapsedMs = Date.now() - new Date(trialStartedAt).getTime();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      if (elapsedMs < sevenDaysMs) {
        trialActive = true;
        trialDaysLeft = Math.max(1, Math.ceil((sevenDaysMs - elapsedMs) / (24 * 60 * 60 * 1000)));
      }
    }

    res.json({
      ok: true,
      active_pack: activePack,
      store_name: storeName,
      is_licensed: licStatus === 'active',
      license_pack: licPack,
      trial_active: trialActive,
      trial_days_left: trialDaysLeft,
      trial_used: !!trialStartedAt,
      trial_pack: trialPack,
    });
  } catch {
    res.json({
      ok: true,
      active_pack: 'chakki',
      store_name: 'Shopigo',
      is_licensed: false,
      license_pack: null,
      trial_active: false,
      trial_days_left: 0,
      trial_used: false,
      trial_pack: null,
    });
  }
});

// Packs a trial may start: every licensable pack plus the Shopigo
// suite packs the frontend offers. Anything else is rejected instead
// of being stored as a bogus business_pack.
export const TRIAL_PACKS = new Set([
  ...Object.values(CODE_TO_PACK),
  'hardware', 'electronics', 'distribution', 'cosmetics', 'campus', 'general',
]);

// POST /api/license/start-trial {pack, device_id} — PUBLIC: 7-day trial per PC once
router.post('/start-trial', licenseWriteLimiter, async (req, res) => {
  const pack = String((req.body || {}).pack || 'chakki').trim().toLowerCase();
  const deviceId = String((req.body || {}).device_id || '').trim();
  if (!TRIAL_PACKS.has(pack)) {
    return res.status(400).json({ error: `Unknown pack: ${pack}`, reason: 'invalid_pack' });
  }
  const tid = await getDefaultTenantId();
  if (tid == null) {
    return res.status(409).json({ error: 'No tenant is configured on this box yet', reason: 'no_tenant' });
  }

  // Atomic claim: the trial start row is insert-only, so two concurrent
  // start-trial calls cannot both win (or extend the trial by racing).
  const now = nowIso();
  const claim = await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'trial_started_at', $2) ON CONFLICT (tenant_id, key) DO NOTHING`,
    [tid, now]
  );
  if (!claim.rowCount) {
    return res.status(403).json({
      error: '7-Day Free Trial has already been used on this PC / system.',
      reason: 'trial_already_used',
    });
  }
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'trial_pack', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tid, pack]
  );
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'trial_device_id', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tid, deviceId]
  );
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'business_pack', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tid, pack]
  );
  try {
    await query('UPDATE tenants SET pack = $1 WHERE id = $2', [pack, tid]);
  } catch {}

  res.json({
    ok: true,
    pack,
    days_left: 7,
    message: `7-Day Free Trial activated for ${pack.toUpperCase()}!`,
  });
});

// POST /api/license/activate {key, device_id} — PUBLIC. Binds this device to
// a license key. Must NOT require auth: a blocked box has no usable login,
// and the box's very first activation happens before anyone can sign in.
router.post('/activate', licenseWriteLimiter, async (req, res) => {
  const key = String((req.body || {}).key || '').trim();
  const deviceId = String((req.body || {}).device_id || '').trim();
  if (!key || !deviceId) {
    return res.status(400).json({ error: 'key and device_id are required' });
  }

  // --- Signed-key verification (Ed25519 v2; legacy MBA only behind flag) ---
  const isLegacyMba = key.split('-').length === 6 && key.split('-')[0].toUpperCase() === 'MBA';
  if (isV2Key(key) || isLegacyMba) {
    let verdict;
    if (isV2Key(key)) {
      verdict = verifyLicenseKeyV2(key, deviceId);
      if (!verdict.ok && verdict.reason === 'public_key_not_configured') {
        return res.status(503).json({
          error: 'License verification is not configured on this box (LICENSE_PUBLIC_KEY missing) — contact support',
          reason: 'public_key_not_configured',
        });
      }
    } else {
      if (!legacyEnabled()) {
        return res.status(400).json({
          error: 'This license key format is no longer accepted — contact support for a new key',
          reason: 'legacy_keys_disabled',
        });
      }
      verdict = verifyLegacyKey(key, deviceId);
    }
    // An expired-but-in-grace key still activates: the stored expires_at
    // lets checkLicense apply the same 7-day grace as pre-issued keys.
    const expiredInGrace =
      !verdict.ok &&
      verdict.reason === 'expired' &&
      verdict.expires_at &&
      Date.now() <= new Date(verdict.expires_at).getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000;
    if (!verdict.ok && !expiredInGrace) {
      const status = verdict.reason === 'hwid_mismatch' || verdict.reason === 'expired' ? 403 : 400;
      return res.status(status).json({
        error: verdict.reason === 'hwid_mismatch'
          ? `This license key is locked to Machine HWID [${verdict.expected_hwid}], but this computer's HWID is [${verdict.machine_hwid}].`
          : verdict.reason === 'expired'
            ? 'This license key has expired — contact support for renewal'
            : 'Invalid license key signature (tampered or invalid key)',
        reason: verdict.reason,
        ...(verdict.expires_at ? { expires_at: verdict.expires_at } : {}),
        ...(verdict.expected_hwid ? { expected_hwid: verdict.expected_hwid, machine_hwid: verdict.machine_hwid } : {}),
      });
    }

    const targetPack = verdict.pack;
    const counters = verdict.counters;
    const expiresAt = verdict.expires_at;

    const tid = await getDefaultTenantId();
    if (tid == null) {
      return res.status(409).json({ error: 'No tenant is configured on this box yet', reason: 'no_tenant' });
    }

    // Keys are stored HASHED (sha256), never raw. A pre-existing raw-key
    // row (seeded/legacy) is migrated to its hash on activation.
    const keyHash = licenseKeyHash(key);
    const existingLic = await query(
      'SELECT id, status, tenant_id FROM licenses WHERE license_key = $1 OR license_key = $2',
      [keyHash, key]
    );
    let licId;
    if (existingLic.rows[0]) {
      const existing = existingLic.rows[0];
      // A vendor suspension is never undone by re-entering the key, and
      // a key bound to another tenant is not claimable here.
      if (existing.status === 'suspended') {
        return res.status(403).json({
          error: 'This license is suspended — contact support',
          reason: 'suspended',
          license_expired: true,
        });
      }
      if (existing.tenant_id != null && existing.tenant_id !== tid) {
        return res.status(404).json({ error: 'Invalid license key', reason: 'no_license' });
      }
      licId = existing.id;
      await query(
        "UPDATE licenses SET license_key = $1, status = 'active', expires_at = $2, max_devices = $3, last_check_at = $4, tenant_id = $5 WHERE id = $6",
        [keyHash, expiresAt, counters, nowIso(), tid, licId]
      );
    } else {
      const ins = await query(
        "INSERT INTO licenses (license_key, tenant_id, type, status, expires_at, max_devices, last_check_at) VALUES ($1, $2, 'installer', 'active', $3, $4, $5) RETURNING id",
        [keyHash, tid, expiresAt, counters, nowIso()]
      );
      licId = ins.rows[0].id;
    }

    // Record device — the signed counter cap is enforced exactly like
    // the pre-issued path (an already-registered device always passes).
    const exDev = await query('SELECT id FROM license_devices WHERE license_id = $1 AND device_id = $2', [licId, deviceId]);
    if (!exDev.rows[0]) {
      const used = await devicesUsed(licId);
      if (used >= counters) {
        return res.status(403).json({
          error: 'Device limit reached',
          reason: 'device_limit',
          devices_used: used,
          max_devices: counters,
        });
      }
      await query('INSERT INTO license_devices (license_id, device_id) VALUES ($1, $2)', [licId, deviceId]);
    }

    // Update settings table to lock business_pack permanently.
    // license_key in settings holds ONLY the masked display value.
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'business_pack', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, targetPack]
    );
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'license_key', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, maskLicenseKey(key)]
    );
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'license_status', 'active') ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid]
    );
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'license_pack', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, targetPack]
    );
    try {
      await query('UPDATE tenants SET pack = $1 WHERE id = $2', [targetPack, tid]);
    } catch {}

    return res.json({
      ok: true,
      pack: targetPack,
      product_code: verdict.product_code,
      expires_at: expiresAt,
      status: 'active',
      in_grace: Boolean(expiredInGrace),
      devices_used: await devicesUsed(licId),
      max_devices: counters,
      message: `License activated! Permanently locked to ${targetPack.toUpperCase()} edition.`,
    });
  }

  // --- Pre-issued installer key lookup (rows created by vendor/seed) ---
  // Match by hash first, then by raw value for rows seeded before hashing;
  // a raw match is migrated to its hash below.
  const keyHash = licenseKeyHash(key);
  const r = await query(
    "SELECT * FROM licenses WHERE (license_key = $1 OR license_key = $2) AND type = 'installer'",
    [keyHash, key]
  );
  const lic = r.rows[0];
  if (!lic) {
    return res.status(404).json({ error: 'Invalid license key', reason: 'no_license' });
  }
  // Migrate a pre-hashing raw-key row to its hash so the raw key is not
  // kept at rest.
  if (lic.license_key === key) {
    await query('UPDATE licenses SET license_key = $1 WHERE id = $2', [keyHash, lic.id]);
    lic.license_key = keyHash;
  }

  const tid = await getDefaultTenantId();
  if (tid != null && lic.tenant_id == null) {
    await query('UPDATE licenses SET tenant_id = $1 WHERE id = $2', [tid, lic.id]);
    lic.tenant_id = tid;
  }
  if (tid != null && lic.tenant_id !== tid) {
    return res.status(404).json({ error: 'Invalid license key', reason: 'no_license' });
  }

  if (lic.status === 'suspended') {
    return res.status(403).json({
      error: 'This license is suspended — contact support',
      reason: 'suspended',
      license_expired: true,
    });
  }
  const graceUntil = graceUntilOf(lic.expires_at);
  if (graceUntil && Date.now() > graceUntil.getTime()) {
    return res.status(403).json({
      error: 'License expired — contact support',
      reason: 'expired',
      grace_until: graceUntil.toISOString(),
      license_expired: true,
    });
  }

  const existing = await query(
    'SELECT id FROM license_devices WHERE license_id = $1 AND device_id = $2',
    [lic.id, deviceId]
  );
  if (!existing.rows[0]) {
    const used = await devicesUsed(lic.id);
    const max = Number(lic.max_devices) || 3;
    if (used >= max) {
      return res.status(403).json({
        error: 'Device limit reached',
        reason: 'device_limit',
        devices_used: used,
        max_devices: max,
      });
    }
    await query('INSERT INTO license_devices (license_id, device_id) VALUES ($1, $2)', [lic.id, deviceId]);
  }
  await query('UPDATE licenses SET last_check_at = $1 WHERE id = $2', [nowIso(), lic.id]);

  const used = await devicesUsed(lic.id);
  const inGrace = graceUntil ? Date.now() > new Date(lic.expires_at).getTime() : false;
  res.json({
    ok: true,
    expires_at: lic.expires_at,
    status: lic.status,
    devices_used: used,
    max_devices: Number(lic.max_devices) || 3,
    in_grace: inGrace,
    grace_until: graceUntil ? graceUntil.toISOString() : null,
  });
});

// GET /api/license/status — current license state of this box.
router.get('/status', requireAuth, requireTenant, async (req, res) => {
  if (!isInstaller()) return res.json({ mode: 'saas' });
  const lic = await getInstallerLicense();
  if (!lic) {
    return res.json({
      mode: 'installer',
      status: 'no_license',
      key_masked: null,
      expires_at: null,
      grace_until: null,
      devices_used: 0,
      max_devices: 3,
      last_check_at: null,
    });
  }
  const graceUntil = graceUntilOf(lic.expires_at);
  const state = licenseState(lic);
  res.json({
    mode: 'installer',
    key_masked: /^[0-9a-f]{64}$/.test(String(lic.license_key || ''))
      ? `sha256:${String(lic.license_key).slice(0, 8)}…`
      : maskKey(lic.license_key),
    status: lic.status,
    // Computed state (active | grace | expired | suspended | inactive)
    // so clients never render "Active" for a past-grace license whose
    // stored status is still 'active'.
    state: state.state,
    in_grace: Boolean(state.in_grace),
    expires_at: lic.expires_at,
    grace_until: graceUntil ? graceUntil.toISOString() : null,
    devices_used: await devicesUsed(lic.id),
    max_devices: Number(lic.max_devices) || 3,
    last_check_at: lic.last_check_at,
  });
});

// PATCH /api/license/admin — vendor/owner operations on this box's license:
// renew ({expires_at}), suspend/reactivate ({status: 'active'|'suspended'}),
// change the device cap ({max_devices}).
router.patch('/admin', requireAuth, requireTenant, requireRole('admin'), async (req, res) => {
  if (!isInstaller()) {
    return res.status(404).json({ error: 'Not applicable in SaaS mode', mode: 'saas' });
  }
  const lic = await getInstallerLicense();
  if (!lic) return res.status(404).json({ error: 'No license found on this box' });

  const { expires_at, status, max_devices } = req.body || {};
  const sets = [];
  const params = [];
  if (expires_at !== undefined) {
    const d = new Date(expires_at);
    if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid expires_at' });
    params.push(d.toISOString());
    sets.push(`expires_at = $${params.length}`);
  }
  if (status !== undefined) {
    if (!['active', 'suspended'].includes(String(status))) {
      return res.status(400).json({ error: "status must be 'active' or 'suspended'" });
    }
    params.push(String(status));
    sets.push(`status = $${params.length}`);
  }
  if (max_devices !== undefined) {
    const m = Number(max_devices);
    if (!Number.isInteger(m) || m < 1) {
      return res.status(400).json({ error: 'max_devices must be a positive integer' });
    }
    params.push(m);
    sets.push(`max_devices = $${params.length}`);
  }
  if (!sets.length) {
    return res.status(400).json({ error: 'Nothing to update (expires_at, status, max_devices)' });
  }
  params.push(lic.id);
  await query(`UPDATE licenses SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  // Vendor operations (renew/suspend/cap) are audited like every other
  // privileged mutation; suspension never deletes tenant data.
  try {
    await logAudit(req.user.id, 'license.admin', 'licenses', lic.id, { expires_at, status, max_devices }, req.user.tenantId);
  } catch {}
  const updated = await query('SELECT * FROM licenses WHERE id = $1', [lic.id]);
  const l = updated.rows[0];
  res.json({ ok: true, status: l.status, expires_at: l.expires_at, max_devices: Number(l.max_devices) });
});

// Periodic re-check for installer mode: logs the license state every 24h.
// Logins are already gated per-attempt; this is the paper trail.
let watcher = null;
export function startLicenseWatcher() {
  if (!isInstaller() || watcher) return;
  const run = async () => {
    try {
      const c = await checkLicense();
      if (c.ok) {
        console.log(
          c.in_grace
            ? `[license] OK — inside 7-day grace until ${c.grace_until}`
            : '[license] OK — license valid'
        );
      } else {
        console.log(
          `[license] BLOCKED — reason=${c.reason}. Logins are refused; all data is kept (suspend-only policy).`
        );
      }
    } catch (err) {
      console.error('[license] watcher check failed:', err && err.message ? err.message : err);
    }
  };
  run();
  watcher = setInterval(run, 24 * 60 * 60 * 1000);
  if (watcher.unref) watcher.unref();
}

export default router;
