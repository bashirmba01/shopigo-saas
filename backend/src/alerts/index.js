// alerts/index.js — WhatsApp / SMS alert pipeline.
//
// sendAlert(tenantId, {to, channel, templateKey, vars, body?, force?})
//   Best-effort entry point used by every trigger. It:
//     1. checks the per-template enabled flag (alerts.<key>_enabled),
//     2. ensures the tenant's default templates exist,
//     3. normalizes the recipient phone (03xx -> 92xx),
//     4. renders the template (or uses the explicit `body` override),
//     5. inserts a `pending` row into message_queue.
//   Never throws — callers must not break their flow because of an alert.
//
// A background sender (routes/alerts.js, every 60s) claims pending rows,
// dispatches them through the configured provider (alerts.provider), and
// marks them sent/failed.
import { query as poolQuery, nowIso } from '../db.js';
import { sendLogAlert } from './providers/log.js';
import { sendWhatsAppAlert } from './providers/whatsapp-cloud.js';
import { sendSmsWebhookAlert } from './providers/sms-webhook.js';

// ---------------------------------------------------------------------------
// Default templates (Urdu + English mix). {{variables}} are rendered per send.
// Seeded per tenant on first use; admins can edit them in Settings -> Alerts.
// ---------------------------------------------------------------------------
export const TEMPLATE_KEYS = [
  'udhar_reminder',
  'payment_received',
  'low_stock',
  'expiry_alert',
  'receipt_share',
  'dayclose_summary',
  'kot_ready_customer',
  'school_diary_notice',
];

export const DEFAULT_TEMPLATES = {
  udhar_reminder:
    'السلام علیکم {{name}}! {{shop}} ki taraf se yaad-dahani: aap ka udhar balance Rs {{amount}} hai ({{date}}). Barah-e-karam jald ada farmaein. Shukriya!',
  low_stock:
    'Low stock alert — {{shop}}: "{{name}}" ka stock sirf {{qty}} reh gaya hai (minimum {{min}}). Barah-e-karam dobara order karein.',
  expiry_alert:
    'Expiry alert — {{shop}}: {{count}} batch(es) ki expiry qareeb hai:\n{{items}}',
  payment_received:
    'Assalam-o-Alaikum {{name}}, aapki Rs {{amount}} ki payment {{shop}} ko mil gayi hai. Aapka baqi balance ab Rs {{balance}} hai. Shukriya.',
  receipt_share:
    '{{shop}}\nInvoice: {{invoice}}\nDate: {{date}}\nTotal: Rs {{amount}}\nAdaigi ka shukriya! (شکریہ)',
  dayclose_summary:
    'Day close — {{shop}} ({{date}})\nExpected cash: Rs {{expected}}\nCounted cash: Rs {{counted}}\nDifference: Rs {{difference}}',
  kot_ready_customer:
    'Assalam-o-Alaikum {{name}}! Aap ka order ({{invoice}}) tayyar hai — {{shop}}. Shukriya!',
  school_diary_notice:
    'السلام علیکم {{parent_name}}!\n{{school}} کی طرف سے {{student_name}} (کلاس: {{class}}) کے لیے نوٹس/ہوم ورک:\n📌 عنوان: {{title}}\n📚 مضمون: {{subject}}\n📝 تفصیل: {{content}}\n📅 آخری تاریخ: {{due_date}}\nشکریہ! ({{school}})',
};

// Templates whose alerts go to the shop owner (not a customer).
export const OWNER_TEMPLATES = new Set(['low_stock', 'expiry_alert', 'dayclose_summary']);

// Templates enabled by default (others are opt-in per template).
const DEFAULT_ENABLED = new Set(['udhar_reminder', 'low_stock', 'expiry_alert', 'school_diary_notice']);

// ---------------------------------------------------------------------------
// Phone normalization: 03XXXXXXXXX -> 92XXXXXXXXXX. Returns null when invalid.
// ---------------------------------------------------------------------------
export function normalizePhone(raw) {
  if (raw === undefined || raw === null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '92' + d.slice(1);
  return /^92\d{10}$/.test(d) ? d : null;
}

// ---------------------------------------------------------------------------
// Settings helpers. `run` is either the pooled `query` or a transaction
// client's bound query (for in-transaction enqueueing).
// ---------------------------------------------------------------------------
export async function getAlertSetting(run, tenantId, key, fallback = '') {
  const r = await run('SELECT value FROM settings WHERE tenant_id = $1 AND key = $2', [tenantId, key]);
  const row = r.rows[0];
  return row && row.value !== null && row.value !== undefined ? row.value : fallback;
}

export function templateEnabledFlag(templateKey) {
  return `alerts.${templateKey}_enabled`;
}

export function isTemplateEnabledByDefault(templateKey) {
  return DEFAULT_ENABLED.has(templateKey);
}

// ---------------------------------------------------------------------------
// Template rendering: {{var}} -> vars[var] (missing -> '').
// ---------------------------------------------------------------------------
export function renderTemplate(body, vars = {}) {
  return String(body || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) =>
    vars[k] === undefined || vars[k] === null ? '' : String(vars[k])
  );
}

// ---------------------------------------------------------------------------
// Per-event WhatsApp (Meta) templates — templates pack 2026-12-20.
// Each pack event maps to its own approved Meta template name setting
// with the pack name as default. A blank per-event field falls back to
// the legacy single template field (alerts.wa_template_name) with the
// legacy single-{{1}} payload; a resolved per-event template sends the
// ordered multi-variable params built below.
// ---------------------------------------------------------------------------
export const WA_TEMPLATE_EVENTS = {
  udhar_reminder: { setting: 'alerts.wa_tpl_udhar_reminder', fallback: 'udhar_reminder' },
  payment_received: { setting: 'alerts.wa_tpl_payment_received', fallback: 'payment_received' },
  receipt_share: { setting: 'alerts.wa_tpl_sale_receipt', fallback: 'sale_receipt' },
};

// Setting that auto-sends payment_received on khata payment save.
// Default OFF — only the exact stored value '1' enables it.
export const WA_PAYMENT_AUTO_SETTING = 'alerts.wa_payment_received_auto';

export function resolveWaTemplate(perEventValue, legacyValue) {
  const perEvent = String(perEventValue ?? '').trim();
  if (perEvent) return { name: perEvent, multiParams: true };
  const legacy = String(legacyValue ?? '').trim();
  if (legacy) return { name: legacy, multiParams: false };
  return { name: '', multiParams: false };
}

function toAmountNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const n = Number(String(value ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// Amount parameter: comma-grouped, WITHOUT 'Rs' (the approved template
// body already contains Rs before the variable). Accepts a raw number
// or an already-formatted string like '2,500'.
export function formatAmountParam(value) {
  const n = toAmountNumber(value);
  return n.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Date parameter like '25 December 2026'. Accepts 'YYYY-MM-DD', an ISO
// timestamp, or a Date. Invalid input -> '' (sanitized to '-' later).
export function formatDateParam(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCDate()} ${MONTH_NAMES[value.getUTCMonth()]} ${value.getUTCFullYear()}`;
  }
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const month = Number(m[2]);
  if (month < 1 || month > 12) return '';
  return `${Number(m[3])} ${MONTH_NAMES[month - 1]} ${m[1]}`;
}

// Ordered Meta template params per pack event ({{1}}..{{4}}).
// `vars` must include shop (enqueueAlert injects it). Returns null for
// template keys that are not pack events.
export function buildWaParamsFor(templateKey, vars = {}) {
  const name = String(vars.name ?? '').trim();
  const shop = String(vars.shop ?? '').trim();
  switch (templateKey) {
    case 'udhar_reminder':
      // {{1}} customer, {{2}} shop, {{3}} udhar amount, {{4}} due date
      return [name, shop, formatAmountParam(vars.amount), formatDateParam(vars.due_date ?? vars.date)];
    case 'payment_received':
      // {{1}} customer, {{2}} amount paid, {{3}} shop, {{4}} remaining
      // balance (an overpayment advance is not a negative baqi balance)
      return [name, formatAmountParam(vars.amount), shop, formatAmountParam(Math.max(0, toAmountNumber(vars.balance)))];
    case 'receipt_share':
      // {{1}} customer, {{2}} shop, {{3}} invoice number, {{4}} total
      return [name || 'Customer', shop, String(vars.invoice ?? '').trim(), formatAmountParam(vars.amount)];
    default:
      return null;
  }
}

async function ensureTemplates(run, tenantId) {
  for (const key of TEMPLATE_KEYS) {
    await run(
      `INSERT INTO message_templates (tenant_id, key, body, is_active)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [tenantId, key, DEFAULT_TEMPLATES[key]]
    );
  }
}

// Resolve the channel when the caller didn't pass one:
// whatsapp-cloud -> whatsapp, sms-webhook -> sms, log -> whatsapp.
function channelForProvider(provider) {
  return provider === 'sms-webhook' ? 'sms' : 'whatsapp';
}

// ---------------------------------------------------------------------------
// enqueueAlert: the real work. `run` is pooled query or tx client.
// Returns {ok:true,id} or {ok:false,skipped:<reason>} — never throws.
// ---------------------------------------------------------------------------
export async function enqueueAlert(run, tenantId, { to, channel, templateKey, vars = {}, body = null, force = false } = {}) {
  try {
    const provider = (await getAlertSetting(run, tenantId, 'alerts.provider', 'log')) || 'log';
    const ch = channel || channelForProvider(provider);

    let finalBody = body;
    let shopName = '';
    if (finalBody === null || finalBody === undefined) {
      if (!templateKey || !TEMPLATE_KEYS.includes(templateKey)) {
        return { ok: false, skipped: 'unknown template' };
      }
      if (!force) {
        const enabled = await getAlertSetting(
          run, tenantId, templateEnabledFlag(templateKey),
          isTemplateEnabledByDefault(templateKey) ? '1' : '0'
        );
        if (enabled !== '1') return { ok: false, skipped: 'template disabled' };
      }

      await ensureTemplates(run, tenantId);
      const tr = await run(
        'SELECT body, is_active FROM message_templates WHERE tenant_id = $1 AND key = $2',
        [tenantId, templateKey]
      );
      const tpl = tr.rows[0];
      if (!tpl || !tpl.is_active) return { ok: false, skipped: 'template inactive' };
      shopName = (await getAlertSetting(run, tenantId, 'store_name', ''))
        || (await getAlertSetting(run, tenantId, 'shop_name', ''));
      finalBody = renderTemplate(tpl.body, { shop: shopName, ...vars });
    }

    // Recipient: explicit `to`, else the owner phone for owner-targeted
    // templates (low stock / expiry / day close go to the shop owner).
    let recipient = to;
    if (!recipient && templateKey && OWNER_TEMPLATES.has(templateKey)) {
      recipient = await getAlertSetting(run, tenantId, 'alerts.owner_phone', '');
    }
    const phone = normalizePhone(recipient);
    if (!phone) return { ok: false, skipped: 'no/invalid recipient phone' };

    // Pack events carry their resolved Meta template name + ordered
    // params on the queue row, so dispatch (and any retry) sends
    // exactly what was resolved at enqueue time and the log records
    // the actual template used. Non-event rows keep NULLs and take
    // the legacy single-template path at dispatch.
    let waTemplateName = null;
    let waParams = null;
    const waEvent = templateKey ? WA_TEMPLATE_EVENTS[templateKey] : null;
    if (waEvent && ch === 'whatsapp') {
      if (!shopName) {
        shopName = (await getAlertSetting(run, tenantId, 'store_name', ''))
          || (await getAlertSetting(run, tenantId, 'shop_name', ''));
      }
      const perEvent = await getAlertSetting(run, tenantId, waEvent.setting, waEvent.fallback);
      const legacy = await getAlertSetting(run, tenantId, 'alerts.wa_template_name', '');
      const resolved = resolveWaTemplate(perEvent, legacy);
      waTemplateName = resolved.name;
      if (resolved.multiParams) {
        const params = buildWaParamsFor(templateKey, { shop: shopName, ...vars });
        waParams = params ? JSON.stringify(params) : null;
      }
    }

    const ir = await run(
      `INSERT INTO message_queue (tenant_id, to_phone, channel, template_key, body, status, attempts, provider, created_at, wa_template_name, wa_params)
       VALUES ($1, $2, $3, $4, $5, 'pending', 0, $6, $7, $8, $9) RETURNING id`,
      [tenantId, phone, ch, templateKey || null, String(finalBody || ''), provider, nowIso(), waTemplateName, waParams]
    );
    return { ok: true, id: ir.rows[0].id };
  } catch (err) {
    // Best-effort: an alert must never break the calling flow.
    return { ok: false, skipped: `error: ${err && err.message ? err.message : err}` };
  }
}

// Convenience wrapper over the pooled connection.
export async function sendAlert(tenantId, opts = {}) {
  return enqueueAlert(poolQuery, tenantId, opts);
}

// ---------------------------------------------------------------------------
// Dispatch one queue row through the configured provider. Used by the
// background sender and by POST /api/alerts/test.
// ---------------------------------------------------------------------------
export async function dispatchAlert(tenantId, row, fetchImpl) {
  const run = poolQuery;
  const provider = (await getAlertSetting(run, tenantId, 'alerts.provider', 'log')) || 'log';
  if (provider === 'log') {
    return sendLogAlert(row.to_phone, row.body, {});
  }
  if (provider === 'whatsapp-cloud') {
    if (row.channel !== 'whatsapp') {
      return { ok: false, error: `provider whatsapp-cloud cannot send channel '${row.channel}'` };
    }
    // Rows enqueued with a resolved per-event template carry it (and
    // its params) on the row; older / non-event rows (NULL) resolve
    // the legacy single template field here, as before.
    const hasStoredTemplate = row.wa_template_name !== null && row.wa_template_name !== undefined;
    let params;
    if (hasStoredTemplate && row.wa_params) {
      try {
        const parsed = JSON.parse(row.wa_params);
        if (Array.isArray(parsed)) params = parsed;
      } catch { /* corrupt params -> legacy single-param payload */ }
    }
    const templateNameUsed = hasStoredTemplate
      ? row.wa_template_name
      : await getAlertSetting(run, tenantId, 'alerts.wa_template_name', '');
    const result = await sendWhatsAppAlert(row.to_phone, row.body, {
      phoneNumberId: await getAlertSetting(run, tenantId, 'alerts.wa_phone_number_id', ''),
      accessToken: await getAlertSetting(run, tenantId, 'alerts.wa_access_token', ''),
      displayName: await getAlertSetting(run, tenantId, 'alerts.wa_display_name', ''),
      templateName: templateNameUsed,
      templateLang: await getAlertSetting(run, tenantId, 'alerts.wa_template_lang', 'en_US'),
      params,
      fetchImpl,
    });
    // The log records the actual template attempted, success or not.
    return { ...result, templateName: result.templateName ?? (String(templateNameUsed || '').trim() || null) };
  }
  if (provider === 'sms-webhook') {
    if (row.channel !== 'sms') {
      return { ok: false, error: `provider sms-webhook cannot send channel '${row.channel}'` };
    }
    return sendSmsWebhookAlert(row.to_phone, row.body, {
      urlTemplate: await getAlertSetting(run, tenantId, 'alerts.sms_url', ''),
      method: await getAlertSetting(run, tenantId, 'alerts.sms_method', 'GET'),
      fetchImpl,
    });
  }
  return { ok: false, error: `unknown alerts.provider '${provider}'` };
}
