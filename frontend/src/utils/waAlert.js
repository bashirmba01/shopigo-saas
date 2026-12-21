// waAlert.js — pure helpers for the WhatsApp/SMS alerts fallback path.
// Mirrors backend/src/alerts (normalizePhone + whatsapp-cloud payload) so
// the SaaS-web fallback sends exactly what the backend would send.
// No network, no storage — unit-tested in waAlert.test.mjs.

// 03XXXXXXXXX -> 92XXXXXXXXXX. Returns null when invalid.
export function normalizePhonePk(raw) {
  if (raw === undefined || raw === null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '92' + d.slice(1);
  return /^92\d{10}$/.test(d) ? d : null;
}

// Meta rejects template parameters containing newlines/tabs, long
// space runs, or empty values, and caps a parameter at 1024 chars.
export function sanitizeWaParam(value) {
  const cleaned = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 1024)
    .trim();
  return cleaned || '-';
}

// Graph API payload. Template set -> template message (delivers outside
// the 24h customer-service window); 'hello_world' has no parameters
// (even when cfg.params is provided); cfg.params (non-empty array)
// sends ordered multi-variable parameters; otherwise the legacy
// single {{1}} parameter carries the alert body. No template ->
// free-form text (24h-window only).
export function buildWaPayload(to, body, cfg = {}) {
  const templateName = String(cfg.wa_template_name || cfg.templateName || '').trim();
  if (templateName) {
    const template = {
      name: templateName,
      language: { code: String(cfg.wa_template_lang || cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    if (templateName !== 'hello_world') {
      const params = Array.isArray(cfg.params) && cfg.params.length
        ? cfg.params.map(sanitizeWaParam)
        : [sanitizeWaParam(body)];
      template.components = [
        { type: 'body', parameters: params.map((text) => ({ type: 'text', text })) },
      ];
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return { messaging_product: 'whatsapp', to, type: 'text', text: { body: String(body || '') } };
}

// ---------------------------------------------------------------------------
// Per-event WhatsApp templates (templates pack 2026-12-20) — mirror of
// backend/src/alerts/index.js. Each pack event has its own Meta
// template name field with the pack name as default; blank falls back
// to the single wa_template_name field (legacy single-param payload).
// ---------------------------------------------------------------------------
export const WA_TEMPLATE_EVENTS = {
  udhar_reminder: { field: 'wa_tpl_udhar_reminder', fallback: 'udhar_reminder' },
  payment_received: { field: 'wa_tpl_payment_received', fallback: 'payment_received' },
  receipt_share: { field: 'wa_tpl_sale_receipt', fallback: 'sale_receipt' },
};

export function resolveWaTemplate(perEventValue, legacyValue) {
  const perEvent = String(perEventValue ?? '').trim();
  if (perEvent) return { name: perEvent, multiParams: true };
  const legacy = String(legacyValue ?? '').trim();
  if (legacy) return { name: legacy, multiParams: false };
  return { name: '', multiParams: false };
}

// Resolve from a stored alerts config object (fallback store). A field
// that was never saved (undefined) takes the pack default; an
// explicitly blanked field ('') falls back to wa_template_name.
export function resolveWaTemplateFromCfg(cfg = {}, templateKey) {
  const ev = WA_TEMPLATE_EVENTS[templateKey];
  if (!ev) return { name: String(cfg.wa_template_name || '').trim(), multiParams: false };
  const perEvent = cfg[ev.field] === undefined || cfg[ev.field] === null ? ev.fallback : cfg[ev.field];
  return resolveWaTemplate(perEvent, cfg.wa_template_name);
}

function toAmountNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const n = Number(String(value ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// Amount parameter: comma-grouped, WITHOUT 'Rs' (the template body
// already contains Rs before the variable).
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

// Date parameter like '25 December 2026'. Invalid input -> ''.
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
export function buildWaParamsFor(templateKey, vars = {}) {
  const name = String(vars.name ?? '').trim();
  const shop = String(vars.shop ?? '').trim();
  switch (templateKey) {
    case 'udhar_reminder':
      return [name, shop, formatAmountParam(vars.amount), formatDateParam(vars.due_date ?? vars.date)];
    case 'payment_received':
      return [name, formatAmountParam(vars.amount), shop, formatAmountParam(Math.max(0, toAmountNumber(vars.balance)))];
    case 'receipt_share':
      return [name || 'Customer', shop, String(vars.invoice ?? '').trim(), formatAmountParam(vars.amount)];
    default:
      return null;
  }
}

// Meta error payload -> readable detail ("131047: ..."). Falls back to HTTP status.
export function waErrorDetail(payload, status) {
  const err = payload && payload.error ? payload.error : null;
  if (!err) return `HTTP ${status}`;
  return [err.code, err.message].filter(Boolean).join(': ') || `HTTP ${status}`;
}

// One alerts-log row in the backend's shape. Legacy fallback rows stored
// `to`/`message` and no attempts/provider — normalize so the log table
// never renders a blank recipient.
export function normalizeAlertLogRow(row = {}) {
  return {
    id: row.id,
    to_phone: row.to_phone || row.to || '',
    channel: row.channel || 'whatsapp',
    template_key: row.template_key || null,
    body: row.body ?? row.message ?? '',
    status: row.status || 'pending',
    attempts: row.attempts ?? 1,
    error: row.error || null,
    provider: row.provider || null,
    wa_template_name: row.wa_template_name || null,
    wa_params: row.wa_params || null,
    created_at: row.created_at || null,
    sent_at: row.sent_at || null,
  };
}

// POST /api/alerts/test response in the backend's shape, so the Settings
// test-result box always has status/provider/to to render.
export function buildTestResult({ id = null, to = '', channel = 'whatsapp', provider = 'log', ok = false, error = null, messageId = null, waTemplateName = null } = {}) {
  return {
    id,
    to,
    channel,
    provider,
    status: ok ? 'sent' : 'failed',
    error: ok ? null : error || 'send failed',
    messageId: messageId || null,
    wa_template_name: waTemplateName || null,
  };
}
