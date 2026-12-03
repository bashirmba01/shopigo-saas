// WhatsApp Cloud API provider (Meta, graph.facebook.com, API v21+).
//
// Config (per-tenant settings):
//   alerts.wa_phone_number_id — the numeric Phone Number ID from Meta
//   alerts.wa_access_token    — a permanent (system-user) access token
//   alerts.wa_display_name    — display name, used only for logging
//
// `fetchImpl` is injectable so the unit tests can mock the network
// without real credentials. Defaults to the global fetch (Node >= 18).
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
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: String(body || '') },
      }),
    });
  } catch (err) {
    return { ok: false, error: `network: ${err && err.message ? err.message : err}` };
  }

  let payload = null;
  try { payload = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const detail =
      (payload && payload.error && (payload.error.message || payload.error.code)) ||
      `HTTP ${res.status}`;
    return { ok: false, error: `WhatsApp API error: ${detail}${displayName ? ` (${displayName})` : ''}` };
  }
  const messageId = payload && payload.messages && payload.messages[0] && payload.messages[0].id;
  return { ok: true, provider: 'whatsapp-cloud', messageId: messageId || null };
}
