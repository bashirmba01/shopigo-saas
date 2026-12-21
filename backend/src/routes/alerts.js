// alerts routes: WhatsApp / SMS alert configuration, templates, message log,
// test sending, and the background sender that drains message_queue.
//
// Mounted at /api/alerts (see src/index.js).
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';
import {
  TEMPLATE_KEYS,
  WA_TEMPLATE_EVENTS,
  WA_PAYMENT_AUTO_SETTING,
  enqueueAlert,
  dispatchAlert,
  getAlertSetting,
  templateEnabledFlag,
  isTemplateEnabledByDefault,
  normalizePhone,
} from '../alerts/index.js';

// ---------------------------------------------------------------------------
// Schema (migration-safe; follow the db.js initSchema convention).
// ---------------------------------------------------------------------------
export async function initAlertsSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS message_templates (
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      body TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      PRIMARY KEY (tenant_id, key)
    );

    CREATE TABLE IF NOT EXISTS message_queue (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      to_phone TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'sms')),
      template_key TEXT,
      body TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      sent_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_message_queue_claim
      ON message_queue (status, attempts, created_at);
    CREATE INDEX IF NOT EXISTS idx_message_queue_tenant
      ON message_queue (tenant_id, id DESC);

    -- KOT customer phone (for the kot_ready_customer alert).
    ALTER TABLE kot_orders ADD COLUMN IF NOT EXISTS customer_phone TEXT;

    -- Which provider handled (or will handle) the row, for the message log.
    ALTER TABLE message_queue ADD COLUMN IF NOT EXISTS provider TEXT;

    -- Resolved per-event Meta template + ordered params (JSON) captured
    -- at enqueue time, so the log records the actual template sent and
    -- retries resend the same payload. NULL = legacy single-template row.
    ALTER TABLE message_queue ADD COLUMN IF NOT EXISTS wa_template_name TEXT;
    ALTER TABLE message_queue ADD COLUMN IF NOT EXISTS wa_params TEXT;
  `);
}

const router = newRouter();
router.use(requireAuth, requireTenant);

// ---------------------------------------------------------------------------
// GET /api/alerts/config — provider + credential config. The access token is
// NEVER echoed back; only a boolean flag saying whether one is stored.
// ---------------------------------------------------------------------------
router.get('/config', async (req, res) => {
  const tid = req.user.tenantId;
  const get = (k, fb = '') => getAlertSetting(query, tid, k, fb);
  const enabled = {};
  for (const k of TEMPLATE_KEYS) {
    enabled[k] =
      (await get(templateEnabledFlag(k), isTemplateEnabledByDefault(k) ? '1' : '0')) === '1';
  }
  res.json({
    provider: (await get('alerts.provider', 'log')) || 'log',
    wa_phone_number_id: await get('alerts.wa_phone_number_id', ''),
    wa_access_token_set: !!(await get('alerts.wa_access_token', '')),
    wa_display_name: await get('alerts.wa_display_name', ''),
    wa_template_name: await get('alerts.wa_template_name', ''),
    wa_template_lang: (await get('alerts.wa_template_lang', 'en_US')) || 'en_US',
    // Per-event Meta template names (templates pack defaults when the
    // setting was never saved; an explicitly blanked field returns ''
    // and dispatch falls back to wa_template_name).
    wa_tpl_udhar_reminder: await get(WA_TEMPLATE_EVENTS.udhar_reminder.setting, WA_TEMPLATE_EVENTS.udhar_reminder.fallback),
    wa_tpl_payment_received: await get(WA_TEMPLATE_EVENTS.payment_received.setting, WA_TEMPLATE_EVENTS.payment_received.fallback),
    wa_tpl_sale_receipt: await get(WA_TEMPLATE_EVENTS.receipt_share.setting, WA_TEMPLATE_EVENTS.receipt_share.fallback),
    wa_payment_received_auto: (await get(WA_PAYMENT_AUTO_SETTING, '0')) === '1',
    sms_url: await get('alerts.sms_url', ''),
    sms_method: (await get('alerts.sms_method', 'GET')) || 'GET',
    owner_phone: await get('alerts.owner_phone', ''),
    enabled,
  });
});

// PUT /api/alerts/config (admin) — bulk upsert into the settings table.
// wa_access_token: empty / missing means "keep the stored value".
router.put('/config', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};
  const pairs = [];

  const provider = b.provider !== undefined ? String(b.provider) : undefined;
  if (provider !== undefined) {
    if (!['log', 'whatsapp-cloud', 'sms-webhook'].includes(provider)) {
      return res.status(400).json({ error: 'provider must be log|whatsapp-cloud|sms-webhook' });
    }
    pairs.push(['alerts.provider', provider]);
  }
  const str = (k, sk) => {
    if (b[k] !== undefined && b[k] !== null) pairs.push([sk, String(b[k])]);
  };
  str('wa_phone_number_id', 'alerts.wa_phone_number_id');
  str('wa_display_name', 'alerts.wa_display_name');
  // Meta template used for WhatsApp sends outside the 24h window.
  // Empty string clears it (falls back to free-form text).
  if (b.wa_template_name !== undefined && b.wa_template_name !== null) {
    pairs.push(['alerts.wa_template_name', String(b.wa_template_name).trim()]);
  }
  if (b.wa_template_lang !== undefined && b.wa_template_lang !== null) {
    const lang = String(b.wa_template_lang).trim() || 'en_US';
    if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(lang)) {
      return res.status(400).json({ error: 'wa_template_lang must look like en_US' });
    }
    pairs.push(['alerts.wa_template_lang', lang]);
  }
  // Per-event Meta template names. Empty string is stored as-is: it
  // means "fall back to the single wa_template_name field". Meta
  // template names are lowercase letters, digits and underscores.
  const tplField = (k, sk) => {
    if (b[k] === undefined || b[k] === null) return true;
    const v = String(b[k]).trim();
    if (v && !/^[a-z0-9_]+$/.test(v)) return false;
    pairs.push([sk, v]);
    return true;
  };
  if (!tplField('wa_tpl_udhar_reminder', WA_TEMPLATE_EVENTS.udhar_reminder.setting)) {
    return res.status(400).json({ error: 'wa_tpl_udhar_reminder must be lowercase letters, digits or underscores' });
  }
  if (!tplField('wa_tpl_payment_received', WA_TEMPLATE_EVENTS.payment_received.setting)) {
    return res.status(400).json({ error: 'wa_tpl_payment_received must be lowercase letters, digits or underscores' });
  }
  if (!tplField('wa_tpl_sale_receipt', WA_TEMPLATE_EVENTS.receipt_share.setting)) {
    return res.status(400).json({ error: 'wa_tpl_sale_receipt must be lowercase letters, digits or underscores' });
  }
  if (b.wa_payment_received_auto !== undefined && b.wa_payment_received_auto !== null) {
    pairs.push([WA_PAYMENT_AUTO_SETTING, b.wa_payment_received_auto ? '1' : '0']);
  }
  str('sms_url', 'alerts.sms_url');
  str('owner_phone', 'alerts.owner_phone');
  if (b.sms_method !== undefined && b.sms_method !== null) {
    const m = String(b.sms_method).toUpperCase();
    if (!['GET', 'POST'].includes(m)) return res.status(400).json({ error: 'sms_method must be GET|POST' });
    pairs.push(['alerts.sms_method', m]);
  }
  // Token: only overwrite when a new non-empty value is supplied.
  // (The masked '••••••' coming back from GET /api/settings must never be
  // stored as the real token.)
  const incomingToken = b.wa_access_token;
  if (
    incomingToken !== undefined && incomingToken !== null &&
    String(incomingToken) !== '' && String(incomingToken) !== '••••••'
  ) {
    pairs.push(['alerts.wa_access_token', String(incomingToken)]);
  }
  // Per-template enabled flags.
  if (b.enabled && typeof b.enabled === 'object') {
    for (const k of TEMPLATE_KEYS) {
      if (b.enabled[k] !== undefined) {
        pairs.push([templateEnabledFlag(k), b.enabled[k] ? '1' : '0']);
      }
    }
  }
  if (!pairs.length) return res.status(400).json({ error: 'nothing to update' });

  for (const [k, v] of pairs) {
    await query(
      `INSERT INTO settings (tenant_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
      [tid, k, v]
    );
  }
  res.json({ ok: true, updated: pairs.map(([k]) => k) });
});

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------
async function ensureTemplates(tid) {
  const { DEFAULT_TEMPLATES } = await import('../alerts/index.js');
  for (const key of TEMPLATE_KEYS) {
    await query(
      `INSERT INTO message_templates (tenant_id, key, body, is_active)
       VALUES ($1, $2, $3, true) ON CONFLICT (tenant_id, key) DO NOTHING`,
      [tid, key, DEFAULT_TEMPLATES[key]]
    );
  }
}

router.get('/templates', async (req, res) => {
  const tid = req.user.tenantId;
  await ensureTemplates(tid);
  const r = await query(
    'SELECT key, body, is_active FROM message_templates WHERE tenant_id = $1 ORDER BY key',
    [tid]
  );
  res.json(r.rows);
});

router.put('/templates', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const list = (req.body || {}).templates;
  if (!Array.isArray(list) || !list.length) {
    return res.status(400).json({ error: 'templates array is required' });
  }
  const updated = [];
  for (const t of list) {
    if (!t || !TEMPLATE_KEYS.includes(t.key)) continue;
    await query(
      `INSERT INTO message_templates (tenant_id, key, body, is_active)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, key) DO UPDATE SET body = excluded.body, is_active = excluded.is_active`,
      [tid, t.key, String(t.body || ''), t.is_active === false ? false : true]
    );
    updated.push(t.key);
  }
  res.json({ ok: true, updated });
});

// ---------------------------------------------------------------------------
// POST /api/alerts/test (admin) — enqueue + immediately attempt a send,
// so the shop owner can verify credentials from the Settings tab.
// ---------------------------------------------------------------------------
router.post('/test', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};
  const phone = normalizePhone(b.to);
  if (!phone) return res.status(400).json({ error: 'valid `to` phone number is required (03XXXXXXXXX)' });
  const channel = b.channel === 'sms' ? 'sms' : 'whatsapp';
  const message = b.message !== undefined && b.message !== null ? String(b.message) : 'Shopigo test alert — agar yeh message mila hai to alerts kaam kar rahe hain.';

  const enq = await enqueueAlert(query, tid, { to: phone, channel, templateKey: null, body: message });
  if (!enq.ok) return res.status(400).json({ error: `could not enqueue: ${enq.skipped}` });

  const qr = await query('SELECT * FROM message_queue WHERE tenant_id = $1 AND id = $2', [tid, enq.id]);
  const row = qr.rows[0];
  const result = await dispatchAlert(tid, row, undefined);
  const finalStatus = result.ok ? 'sent' : 'failed';
  const provider = (await getAlertSetting(query, tid, 'alerts.provider', 'log')) || 'log';
  await query(
    `UPDATE message_queue SET status = $1, attempts = 1, error = $2, provider = $3,
       wa_template_name = COALESCE(wa_template_name, $6),
       sent_at = CASE WHEN $1 = 'sent' THEN now() ELSE NULL END
     WHERE tenant_id = $4 AND id = $5`,
    [finalStatus, result.ok ? null : result.error, result.provider || provider, tid, enq.id, result.templateName || null]
  );
  res.json({
    id: enq.id,
    to: phone,
    channel,
    provider: result.provider || provider,
    status: finalStatus,
    error: result.ok ? null : result.error,
    messageId: result.messageId || null,
    wa_template_name: result.templateName || null,
  });
});

// ---------------------------------------------------------------------------
// GET /api/alerts/log — paginated message queue, latest first, optional
// status filter.
// ---------------------------------------------------------------------------
router.get('/log', async (req, res) => {
  const tid = req.user.tenantId;
  const status = (req.query.status || '').trim();
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const conds = ['tenant_id = $1'];
  const params = [tid];
  if (['pending', 'sending', 'sent', 'failed'].includes(status)) {
    conds.push(`status = $${params.length + 1}`);
    params.push(status);
  }
  const where = `WHERE ${conds.join(' AND ')}`;
  const cr = await query(`SELECT COUNT(*) AS c FROM message_queue ${where}`, params);
  const rr = await query(
    `SELECT id, to_phone, channel, template_key, body, status, attempts, error, provider, wa_template_name, created_at, sent_at
     FROM message_queue ${where} ORDER BY id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  res.json({ total: Number(cr.rows[0].c), rows: rr.rows });
});

// ---------------------------------------------------------------------------
// POST /api/alerts/retry/:id (admin) — reset a failed row back to pending.
// ---------------------------------------------------------------------------
router.post('/retry/:id', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `UPDATE message_queue SET status = 'pending', attempts = 0, error = NULL
     WHERE tenant_id = $1 AND id = $2 AND status = 'failed' RETURNING id`,
    [tid, Number(req.params.id)]
  );
  if (!r.rows[0]) return res.status(404).json({ error: 'failed message not found' });
  res.json({ ok: true, id: r.rows[0].id });
});

// ---------------------------------------------------------------------------
// POST /api/alerts/udhar-reminder {customer_ids:[...]} — one WhatsApp/SMS
// reminder per customer with balance_due > 0. Customers without a usable
// phone are skipped and reported.
// ---------------------------------------------------------------------------
router.post('/udhar-reminder', async (req, res) => {
  const tid = req.user.tenantId;
  const ids = (req.body || {}).customer_ids;
  if (!Array.isArray(ids) || !ids.length) {
    return res.status(400).json({ error: 'customer_ids array is required' });
  }
  const date = new Date().toISOString().slice(0, 10);
  let queued = 0;
  const skipped = [];
  for (const rawId of ids) {
    const id = Number(rawId);
    if (!id) continue;
    const cr = await query(
      'SELECT id, name, phone, balance FROM customers WHERE tenant_id = $1 AND id = $2',
      [tid, id]
    );
    const c = cr.rows[0];
    if (!c) { skipped.push({ id, reason: 'not found' }); continue; }
    if (!(Number(c.balance) > 0)) { skipped.push({ id, name: c.name, reason: 'no balance due' }); continue; }
    // Due date for the reminder: the earliest open credit-sale due
    // date for this customer; today when no dated udhar sale exists.
    const dr = await query(
      `SELECT MIN(due_date) AS due_date FROM sales
       WHERE tenant_id = $1 AND customer_id = $2 AND voided = false
         AND COALESCE(due_amount, 0) > 0 AND due_date IS NOT NULL AND due_date <> ''`,
      [tid, id]
    );
    const dueDate = (dr.rows[0] && dr.rows[0].due_date) || date;
    const r = await enqueueAlert(query, tid, {
      to: c.phone,
      templateKey: 'udhar_reminder',
      vars: { name: c.name, amount: Number(c.balance).toLocaleString('en-PK'), date: dueDate, due_date: dueDate },
    });
    if (r.ok) queued++;
    else skipped.push({ id, name: c.name, reason: r.skipped || 'skipped' });
  }
  res.json({ ok: true, queued, skipped });
});

// ---------------------------------------------------------------------------
// POST /api/alerts/receipt-share {sale_id, to?} — share the sale receipt on
// WhatsApp. `to` defaults to the sale customer's phone when present.
// ---------------------------------------------------------------------------
router.post('/receipt-share', async (req, res) => {
  const tid = req.user.tenantId;
  const saleId = Number((req.body || {}).sale_id);
  if (!saleId) return res.status(400).json({ error: 'sale_id is required' });
  const sr = await query(
    `SELECT s.id, s.invoice_no, s.total, s.customer_name, s.customer_id, s.created_at, s.voided, c.phone AS customer_phone, c.name AS khata_customer_name
     FROM sales s LEFT JOIN customers c ON c.tenant_id = s.tenant_id AND c.id = s.customer_id
     WHERE s.tenant_id = $1 AND s.id = $2`,
    [tid, saleId]
  );
  const sale = sr.rows[0];
  if (!sale) return res.status(404).json({ error: 'sale not found' });
  if (sale.voided) return res.status(400).json({ error: 'sale is voided — receipt cannot be shared' });
  const to = (req.body || {}).to || sale.customer_phone;
  const phone = normalizePhone(to);
  if (!phone) return res.status(400).json({ error: 'customer has no usable phone — pass `to` explicitly' });

  const r = await enqueueAlert(query, tid, {
    to: phone,
    channel: 'whatsapp',
    templateKey: 'receipt_share',
    // Explicit user action (tap "Send on WhatsApp") bypasses the
    // template's on/off toggle, which only governs automatic sends.
    force: true,
    vars: {
      invoice: sale.invoice_no,
      date: String(sale.created_at || '').slice(0, 10),
      amount: Number(sale.total || 0).toLocaleString('en-PK'),
      // sale_receipt {{1}}: khata customer name, else the name typed
      // at POS; the params builder falls back to 'Customer'.
      name: sale.khata_customer_name || sale.customer_name || '',
    },
  });
  if (!r.ok) return res.status(400).json({ error: `could not queue: ${r.skipped}` });
  res.json({ ok: true, id: r.id, to: phone });
});

// ---------------------------------------------------------------------------
// Background sender: every 60s, claim up to 50 pending rows (SKIP LOCKED so
// two processes never double-send), dispatch, and mark sent/failed.
// Exponential backoff: a row becomes eligible again only after
// created_at + 2^attempts * 60s. After 3 attempts it stays 'failed'.
// The same tick runs the once-a-day expiry scan (grocery expiry_alert).
// ---------------------------------------------------------------------------
const BATCH = 50;
const MAX_ATTEMPTS = 3;

async function processQueue() {
  const cr = await query(
    `UPDATE message_queue SET status = 'sending', attempts = attempts + 1
     WHERE id IN (
       SELECT id FROM message_queue
       WHERE status = 'pending' AND attempts < $1
         AND created_at <= now() - (POWER(2, attempts) * INTERVAL '60 seconds')
       ORDER BY created_at ASC
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
    [MAX_ATTEMPTS, BATCH]
  );
  for (const row of cr.rows) {
    let result;
    try {
      result = await dispatchAlert(row.tenant_id, row, undefined);
    } catch (err) {
      result = { ok: false, error: err && err.message ? err.message : String(err) };
    }
    const done = result.ok;
    const giveUp = !done && row.attempts >= MAX_ATTEMPTS;
    await query(
      `UPDATE message_queue
       SET status = $1, error = $2, provider = COALESCE($3, provider),
           wa_template_name = COALESCE(wa_template_name, $5),
           sent_at = CASE WHEN $1 = 'sent' THEN now() ELSE sent_at END
       WHERE id = $4`,
      [done ? 'sent' : giveUp ? 'failed' : 'pending', done ? null : (result.error || 'send failed'), result.provider || null, row.id, result.templateName || null]
    );
  }
  return cr.rows.length;
}

// Once a day per tenant: if expiry alerts are enabled (default on) and there
// are expired / soon-expiring batches, queue one summary to the owner phone.
async function expiryScan() {
  const today = new Date().toISOString().slice(0, 10);
  const tr = await query(`SELECT id FROM tenants WHERE status IN ('trial', 'active')`);
  for (const t of tr.rows) {
    const tid = t.id;
    try {
      const enabled = await getAlertSetting(query, tid, 'alerts.expiry_alert_enabled', '1');
      if (enabled !== '1') continue;
      const lastScan = await getAlertSetting(query, tid, 'alerts.expiry_last_scan', '');
      if (lastScan === today) continue;
      const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const br = await query(
        `SELECT b.batch_no, b.expiry_date, b.qty, p.name
         FROM product_batches b JOIN products p ON p.tenant_id = b.tenant_id AND p.id = b.product_id
         WHERE b.tenant_id = $1 AND b.qty > 0 AND b.expiry_date IS NOT NULL AND b.expiry_date <= $2
         ORDER BY b.expiry_date ASC LIMIT 20`,
        [tid, soon]
      );
      await query(
        `INSERT INTO settings (tenant_id, key, value) VALUES ($1, 'alerts.expiry_last_scan', $2)
         ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`,
        [tid, today]
      );
      if (!br.rows.length) continue;
      const items = br.rows
        .map((r) => `${r.name || ''} (batch ${r.batch_no || '—'}) — exp ${r.expiry_date}, qty ${r.qty}`)
        .join('\n');
      await enqueueAlert(query, tid, {
        templateKey: 'expiry_alert',
        vars: { count: br.rows.length, items },
      });
    } catch {
      /* best-effort per tenant */
    }
  }
}

export function startAlertsSender() {
  if (global.__alertsSender) return;
  global.__alertsSender = true;
  const tick = async () => {
    try {
      await expiryScan();
    } catch (err) {
      console.error('[alerts] expiry scan failed:', err && err.message ? err.message : err);
    }
    try {
      await processQueue();
    } catch (err) {
      console.error('[alerts] queue processing failed:', err && err.message ? err.message : err);
    }
  };
  // First run shortly after boot so QA / manual tests don't wait a minute.
  setTimeout(tick, 5000);
  const timer = setInterval(tick, 60000);
  // Don't hold the process open in scripts/tests.
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export default router;
