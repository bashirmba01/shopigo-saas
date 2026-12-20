// Cloud-sync admin endpoints (installer <-> SaaS data convergence).
//
// GET  /api/cloud-sync/status  — config (license masked), last sync,
//                                pending change count, last error.
// PUT  /api/cloud-sync/config  — {enabled?, domain?, licenseKey?, base?}
//                                Enabling verifies the license against
//                                the cloud first (token refresh).
// POST /api/cloud-sync/run     — run one cycle now (Sync now button).
//
// Admin-only. The license key is stored in settings (cloud_sync_* keys
// are stripped from settings sync and masked in settings reads via the
// shared secret-key rule) and never echoed back.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import { cloudSyncEngine, getCloudSyncConfig, saveCloudSyncConfig } from '../cloudSync.js';

const router = newRouter();
router.use(requireAuth, requireTenant, requireRole('admin'));

router.get('/status', async (req, res) => {
  const status = await cloudSyncEngine.status(req.user.tenantId);
  res.json({ ok: true, ...status });
});

router.put('/config', async (req, res) => {
  const { enabled, domain, licenseKey, base } = req.body || {};
  const patch = {};
  if (enabled !== undefined) patch.enabled = Boolean(enabled);
  if (domain !== undefined) patch.domain = String(domain || '').trim().toLowerCase();
  if (licenseKey !== undefined) patch.licenseKey = String(licenseKey || '').trim();
  if (base !== undefined) patch.base = String(base || '').trim();
  try {
    const cfg = await saveCloudSyncConfig(query, req.user.tenantId, patch);
    if (cfg.enabled) {
      // Kick a cycle immediately so the owner sees the first sync (and
      // any error) without waiting for the scheduler tick.
      void cloudSyncEngine.runCycle(req.user.tenantId);
    }
    res.json({
      ok: true,
      enabled: cfg.enabled,
      domain: cfg.domain,
      base: cfg.base,
      hasLicenseKey: Boolean(cfg.licenseKey),
    });
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

router.post('/run', async (req, res) => {
  const cfg = await getCloudSyncConfig(query, req.user.tenantId);
  if (!cfg.enabled) return res.status(400).json({ ok: false, error: 'Cloud sync is not enabled' });
  const out = await cloudSyncEngine.runCycle(req.user.tenantId);
  res.json({ ok: out.ok !== false, ...out });
});

export default router;
