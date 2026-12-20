// Express app entry: middleware, routes, error handling.
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initSchema } from './db.js';
import publicRoutes from './routes/public.js';
import authRoutes from './routes/auth.js';
// installer license (no-op in SaaS mode)
import licenseRoutes, { initLicenseSchema, startLicenseWatcher } from './routes/license.js';
import productRoutes from './routes/products.js';
import uploadRoutes, { UPLOAD_DIR } from './routes/uploads.js';
import saleRoutes from './routes/sales.js';
import dashboardRoutes from './routes/dashboard.js';
import settingsRoutes from './routes/settings.js';
import supplierRoutes from './routes/suppliers.js';
import purchaseRoutes from './routes/purchase.js';
import customerRoutes from './routes/customers.js';
import { employeesRouter, attendanceRouter, payrollRouter } from './routes/staff.js';
import expenseRoutes from './routes/expenses.js';
import restaurantRoutes from './routes/restaurant.js';
import hotelRoutes from './routes/hotel.js';
import appointmentRoutes from './routes/appointments.js';
import batchRoutes from './routes/batches.js';
import serialRoutes from './routes/serials.js';
import reportRoutes from './routes/reports.js';
import loyaltyRoutes from './routes/loyalty.js';
import shiftRoutes from './routes/shifts.js';
import auditRoutes from './routes/audit.js';
import daycloseRoutes from './routes/dayclose.js';
import backupRoutes from './routes/backup.js';
import userRoutes, { rolesRouter } from './routes/users.js';
import billingRoutes from './routes/billing.js';
import ownerRoutes from './routes/owner.js';
import voucherRoutes from './routes/vouchers.js';
import promoCodeRoutes from './routes/promoCodes.js';
import notificationRoutes from './routes/notifications.js';
import importRoutes from './routes/import.js';
// WhatsApp / SMS alerts (message queue + background sender)
import alertsRoutes, { initAlertsSchema, startAlertsSender } from './routes/alerts.js';
// offline sync: PWA offline-first push/pull (client_uuid idempotency on sales)
import syncRoutes, { initSyncSchema } from './routes/sync.js';
import schoolRoutes from './routes/school.js';
import timetableRoutes from './routes/timetable.js';
import chakkiRoutes from './routes/chakki.js';
import categoryRoutes from './routes/categories.js';
import distributionRoutes from './routes/distribution.js';
import aiRoutes from './routes/ai.js';
import cloudSyncRoutes from './routes/cloudSync.js';
import { initCloudSyncSchema, cloudSyncEngine } from './cloudSync.js';
import { requireActiveSubscription } from './subscription.js';

// Schema must exist before the server accepts traffic.
try {
  await initSchema();
  // offline sync: adds sales.client_uuid + uniqueness (idempotent, re-runnable)
  await initSyncSchema();
  // alerts: message_templates + message_queue (idempotent, re-runnable)
  await initAlertsSchema();
} catch (err) {
  console.error('\n❌ Failed to initialize the PostgreSQL schema.');
  console.error('   ' + (err && err.message ? err.message : err));
  console.error('   Make sure PostgreSQL is running and DATABASE_URL is set in .env.\n');
  process.exit(1);
}

// installer license: create the licenses tables. Non-fatal — a license
// schema failure must never prevent the SaaS server from starting.
try {
  await initLicenseSchema();
} catch (err) {
  console.error('[license] schema init failed:', err && err.message ? err.message : err);
}

// cloud sync: sync_id/updated_at columns + triggers + state table.
// Non-fatal for the same reason — sync must never block boot.
try {
  await initCloudSyncSchema();
} catch (err) {
  console.error('[cloud-sync] schema init failed:', err && err.message ? err.message : err);
}

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors({
  origin: true,
  credentials: true
}));
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'shopigo-backend' }));

// Product images. Public static (no JWT): <img> tags cannot carry an
// Authorization header, so the frontend renders these directly.
// Mounted outside /api so the subscription gate never blocks images.
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', index: false }));

// Public (unauthenticated) endpoints — signup is rate-limited.
app.use('/api/public', publicRoutes);

// Platform-owner panel. Mounted BEFORE the subscription gate: owner traffic
// carries no tenant and owner login must always answer.
app.use('/api/owner', ownerRoutes);

// installer license — mounted BEFORE the subscription gate so
// /api/license/activate stays reachable on a blocked box (a blocked box has
// no usable login). No-op (404 {mode:'saas'}) in SaaS mode.
app.use('/api/license', licenseRoutes);

// Khata proof images render in <img> tags, which cannot send Authorization
// headers. For proof GETs only, accept the same JWT as ?t=<token> and hand
// it to the normal auth/subscription verification unchanged. This must run
// BEFORE the subscription gate, which resolves auth inline.
app.use((req, res, next) => {
  if (req.method === 'GET' && req.path.startsWith('/api/uploads/proof/') && !req.headers.authorization && req.query.t) {
    req.headers.authorization = `Bearer ${String(req.query.t)}`;
  }
  next();
});

// Subscription gate (billing worker): 402 {expired:true} when a tenant is
// past its 7-day grace window, 403 {suspended:true} for suspended tenants.
// Skips /api/public/*, /api/auth/login, /api/auth/pin-login, /api/health,
// /api/owner/*, and the tenant's own /api/billing/renew-request + /status
// (see src/subscription.js). Resolves auth inline when it hasn't run yet, so
// it sits ahead of the business routers below.
app.use('/api', requireActiveSubscription);

// Mounted here (ahead of the business routers) on purpose: several business
// routers are mounted on the bare '/api' prefix with a global
// router.use(requireAuth, requireTenant) — e.g. restaurantRoutes for
// /api/tables — and Express matches those prefixes first. If billing were
// mounted after them, platform-owner tokens would die at their requireTenant
// (401) before ever reaching these routes.
app.use('/api/billing', billingRoutes);

app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/promo-codes', promoCodeRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/alerts', alertsRoutes);
// offline sync: /api/sync/push (upload offline sales), /api/sync/pull (snapshots)
app.use('/api/sync', syncRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/purchase-orders', purchaseRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/employees', employeesRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/payroll', payrollRouter);
app.use('/api/expenses', expenseRoutes);
app.use('/api/vouchers', voucherRoutes);
app.use('/api/restaurant', restaurantRoutes);
app.use('/api', restaurantRoutes); // /api/tables, /api/kot (frontend contract)
app.use('/api/hotel', hotelRoutes);
app.use('/api', hotelRoutes); // /api/rooms (frontend contract)
app.use('/api/appointments', appointmentRoutes);
app.use('/api/batches', batchRoutes);
app.use('/api/serials', serialRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api', auditRoutes); // GET /api/audit
app.use('/api/day-close', daycloseRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', rolesRouter);
app.use('/api/import', importRoutes);
app.use('/api/school', schoolRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/chakki', chakkiRoutes);
app.use('/api/distribution', distributionRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/cloud-sync', cloudSyncRoutes);

// 404 for unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// installer packaging: serve the bundled frontend (frontend/dist) from the
// backend when SERVE_FRONTEND=1 — single-origin on-premise deploys.
// Disabled by default; SaaS deploys serve the SPA separately.
if (process.env.SERVE_FRONTEND === '1') {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const distDir = path.join(__dirname, '..', '..', 'frontend', 'dist');
  app.use(express.static(distDir));
  // SPA fallback: client-side routes (/license, /pos, …) → index.html.
  // /api/* and /uploads/* are backend routes — never fall through to the SPA.
  app.get(/^\/(?!api\/|uploads\/).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Central error handler — never leak stack traces or internals to clients.
app.use((err, req, res, next) => {
  console.error('API error:', err && err.message ? err.message : err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Shopigo backend listening on http://localhost:${PORT}`);
  // alerts: drain message_queue every 60s (guarded — starts once per process)
  startAlertsSender();
  // installer license: 24h re-check + logging (installer mode only)
  startLicenseWatcher();
  // cloud sync: background pull/merge/push cycles for enabled tenants
  cloudSyncEngine.start();
});
