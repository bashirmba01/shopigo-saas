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

// Graph API payload. Template set -> template message (delivers outside
// the 24h customer-service window); 'hello_world' has no parameters,
// custom templates get the alert body as the single {{1}} parameter.
// No template -> free-form text (24h-window only).
export function buildWaPayload(to, body, cfg = {}) {
  const templateName = String(cfg.wa_template_name || cfg.templateName || '').trim();
  if (templateName) {
    const template = {
      name: templateName,
      language: { code: String(cfg.wa_template_lang || cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    if (templateName !== 'hello_world') {
      template.components = [
        { type: 'body', parameters: [{ type: 'text', text: String(body || '').slice(0, 1024) }] },
      ];
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return { messaging_product: 'whatsapp', to, type: 'text', text: { body: String(body || '') } };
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
    created_at: row.created_at || null,
    sent_at: row.sent_at || null,
  };
}

// POST /api/alerts/test response in the backend's shape, so the Settings
// test-result box always has status/provider/to to render.
export function buildTestResult({ id = null, to = '', channel = 'whatsapp', provider = 'log', ok = false, error = null, messageId = null } = {}) {
  return {
    id,
    to,
    channel,
    provider,
    status: ok ? 'sent' : 'failed',
    error: ok ? null : error || 'send failed',
    messageId: messageId || null,
  };
}
