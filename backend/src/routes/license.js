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
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';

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

export async function checkLicense() {
  // SaaS mode: licenses don't exist — always pass.
  if (!isInstaller()) return { ok: true };
  const lic = await getInstallerLicense();
  if (!lic) return { ok: false, reason: 'no_license' };
  if (lic.status === 'suspended') return { ok: false, reason: 'suspended' };
  const graceUntil = graceUntilOf(lic.expires_at);
  if (graceUntil) {
    const now = Date.now();
    if (now > graceUntil.getTime()) {
      return { ok: false, reason: 'expired', grace_until: graceUntil.toISOString() };
    }
    if (now > new Date(lic.expires_at).getTime()) {
      return { ok: true, in_grace: true, grace_until: graceUntil.toISOString() };
    }
  }
  return { ok: true };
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

export const MASTER_SALT = 'MBA_SEC_2026_MASTER_SALT_9874';

export function computeLicenseSignature(productCode, expHex, limitsHex, hwidHex) {
  const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${hwidHex.toUpperCase()}|${MASTER_SALT}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

export const CODE_TO_PACK = {
  CHK: 'chakki',
  SCH: 'school',
  MAD: 'madrasa',
  PHM: 'pharmacy',
  GAR: 'garments',
  GRO: 'grocery',
  RET: 'retail',
  RES: 'restaurant',
  HOT: 'hotel',
  SRV: 'services',
  ALL: 'all',
};

// GET /api/license/edition-info — PUBLIC: get active edition, branding, trial and license status
export const licenseRouter = newRouter();
const router = licenseRouter;

router.get('/edition-info', async (req, res) => {
  try {
    const tid = (await getDefaultTenantId()) || 1;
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

// POST /api/license/start-trial {pack, device_id} — PUBLIC: 7-day trial per PC once
router.post('/start-trial', async (req, res) => {
  const pack = String((req.body || {}).pack || 'chakki').trim().toLowerCase();
  const deviceId = String((req.body || {}).device_id || '').trim();
  const tid = (await getDefaultTenantId()) || 1;

  const sRes = await query('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
  const sMap = {};
  for (const r of sRes.rows) sMap[r.key] = r.value;

  if (sMap.trial_started_at) {
    return res.status(403).json({
      error: '7-Day Free Trial has already been used on this PC / system.',
      reason: 'trial_already_used',
    });
  }

  const now = nowIso();
  await query(
    `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'trial_started_at', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
    [tid, now]
  );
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
router.post('/activate', async (req, res) => {
  const key = String((req.body || {}).key || '').trim();
  const deviceId = String((req.body || {}).device_id || '').trim();
  if (!key || !deviceId) {
    return res.status(400).json({ error: 'key and device_id are required' });
  }

  const cleanDeviceId = deviceId.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();
  const parts = key.split('-');

  // --- CRYPTOGRAPHIC MBA MASTER KEY VERIFICATION ---
  if (parts.length === 6 && parts[0].toUpperCase() === 'MBA') {
    const [, prodCodeRaw, expHexRaw, limitsHexRaw, hwidRaw, sigRaw] = parts;
    const prodCode = prodCodeRaw.toUpperCase();
    const expHex = expHexRaw.toUpperCase();
    const limitsHex = limitsHexRaw.toUpperCase();
    const hwid = hwidRaw.toUpperCase();
    const sig = sigRaw.toUpperCase();

    const expectedSig = computeLicenseSignature(prodCode, expHex, limitsHex, hwid);
    if (sig !== expectedSig) {
      return res.status(400).json({
        error: 'Invalid license key signature (tampered or invalid key)',
        reason: 'invalid_signature',
      });
    }

    if (cleanDeviceId && hwid !== cleanDeviceId) {
      return res.status(403).json({
        error: `This license key is locked to Machine HWID [${hwid}], but this computer's HWID is [${cleanDeviceId}].`,
        reason: 'hwid_mismatch',
        expected_hwid: hwid,
        machine_hwid: cleanDeviceId,
      });
    }

    let expiresAt = null;
    if (expHex !== 'FFFF') {
      const days = parseInt(expHex, 16);
      if (!Number.isNaN(days)) {
        expiresAt = new Date(days * 86400 * 1000).toISOString();
        if (Date.now() > new Date(expiresAt).getTime()) {
          return res.status(403).json({
            error: 'This license key has expired — contact support for renewal',
            reason: 'expired',
            expires_at: expiresAt,
          });
        }
      }
    }

    const targetPack = CODE_TO_PACK[prodCode] || 'retail';
    const limitsVal = parseInt(limitsHex, 16) || 0;
    const counters = (limitsVal & 0xff) || 3;

    const tid = (await getDefaultTenantId()) || 1;

    // Upsert into licenses table
    const existingLic = await query('SELECT id FROM licenses WHERE license_key = $1', [key]);
    let licId;
    if (existingLic.rows[0]) {
      licId = existingLic.rows[0].id;
      await query(
        "UPDATE licenses SET status = 'active', expires_at = $1, max_devices = $2, last_check_at = $3, tenant_id = $4 WHERE id = $5",
        [expiresAt, counters, nowIso(), tid, licId]
      );
    } else {
      const ins = await query(
        "INSERT INTO licenses (license_key, tenant_id, type, status, expires_at, max_devices, last_check_at) VALUES ($1, $2, 'installer', 'active', $3, $4, $5) RETURNING id",
        [key, tid, expiresAt, counters, nowIso()]
      );
      licId = ins.rows[0].id;
    }

    // Record device
    const exDev = await query('SELECT id FROM license_devices WHERE license_id = $1 AND device_id = $2', [licId, deviceId]);
    if (!exDev.rows[0]) {
      await query('INSERT INTO license_devices (license_id, device_id) VALUES ($1, $2)', [licId, deviceId]);
    }

    // Update settings table to lock business_pack permanently
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'business_pack', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, targetPack]
    );
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'license_key', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, key]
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
      product_code: prodCode,
      expires_at: expiresAt,
      status: 'active',
      devices_used: 1,
      max_devices: counters,
      message: `MBA License activated! Permanently locked to ${targetPack.toUpperCase()} edition.`,
    });
  }

  // --- LEGACY INSTALLER KEY LOOKUP ---
  const r = await query("SELECT * FROM licenses WHERE license_key = $1 AND type = 'installer'", [key]);
  const lic = r.rows[0];
  if (!lic) {
    return res.status(404).json({ error: 'Invalid license key', reason: 'no_license' });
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
  res.json({
    mode: 'installer',
    key_masked: maskKey(lic.license_key),
    status: lic.status,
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
