// WhatsApp Cloud API provider (Meta, graph.facebook.com, API v21+).
//
// Config (per-tenant settings):
//   alerts.wa_phone_number_id — the numeric Phone Number ID from Meta
//   alerts.wa_access_token    — a permanent (system-user) access token
//   alerts.wa_display_name    — display name, used only for logging
//   alerts.wa_template_name   — approved Meta template (e.g. 'hello_world').
//                               When set, messages go out as template
//                               messages, which Meta delivers outside the
//                               24h customer-service window. Free-form
//                               text only delivers inside that window
//                               (error 131047 outside it).
//   alerts.wa_template_lang   — template language code (default 'en_US')
//
// `fetchImpl` is injectable so the unit tests can mock the network
// without real credentials. Defaults to the global fetch (Node >= 18).

// Meta rejects template parameters containing newlines/tabs, long
// space runs, or empty values, and caps a parameter at 1024 chars.
// Sanitize every parameter before it reaches the payload.
export function sanitizeWaParam(value) {
  const cleaned = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 1024)
    .trim();
  return cleaned || '-';
}

// Build the Graph API payload for one message. Pure — unit-tested.
// - templateName set + 'hello_world': template with no parameters
//   (Meta's built-in test template has no {{variables}}), even when
//   cfg.params is provided.
// - templateName set + cfg.params (non-empty array): ordered
//   multi-variable template parameters {{1}}..{{n}}, sanitized.
// - templateName set (custom, no params): legacy behavior — the
//   alert body as the single {{1}} body parameter.
// - no templateName: free-form text (24h-window only).
export function buildWhatsAppPayload(to, body, cfg = {}) {
  const templateName = String(cfg.templateName || '').trim();
  if (templateName) {
    const template = {
      name: templateName,
      language: { code: String(cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    if (templateName !== 'hello_world') {
      const params = Array.isArray(cfg.params) && cfg.params.length
        ? cfg.params.map(sanitizeWaParam)
        : [sanitizeWaParam(body)];
      template.components = [
        {
          type: 'body',
          parameters: params.map((text) => ({ type: 'text', text })),
        },
      ];
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { body: String(body || '') },
  };
}

export async function sendWhatsAppAlert(to, body, cfg = {}) {
  const { phoneNumberId, accessToken, displayName = '', fetchImpl } = cfg;
  const fetchFn = fetchImpl || globalThis.fetch;
  if (!fetchFn) return { ok: false, error: 'fetch is not available in this runtime' };
  if (!phoneNumberId) return { ok: false, error: 'Missing alerts.wa_phone_number_id' };
  if (!accessToken) return { ok: false, error: 'Missing alerts.wa_access_token' };
  if (!to || !/^92\d{10}$/.test(to)) return { ok: false, error: `Invalid recipient phone: ${to || '(empty)'}` };

  const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  let res;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildWhatsAppPayload(to, body, cfg)),
    });
  } catch (err) {
    return { ok: false, error: `network: ${err && err.message ? err.message : err}` };
  }

  let payload = null;
  try { payload = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const metaErr = payload && payload.error ? payload.error : null;
    const detail = metaErr
      ? [metaErr.code, metaErr.message].filter(Boolean).join(': ') || `HTTP ${res.status}`
      : `HTTP ${res.status}`;
    return { ok: false, error: `WhatsApp API error: ${detail}${displayName ? ` (${displayName})` : ''}` };
  }
  const messageId = payload && payload.messages && payload.messages[0] && payload.messages[0].id;
  return {
    ok: true,
    provider: 'whatsapp-cloud',
    messageId: messageId || null,
    templateName: String(cfg.templateName || '').trim() || null,
  };
}
