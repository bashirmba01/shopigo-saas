// SMS webhook provider for local Pakistani SMS gateways.
//
// Config (per-tenant settings):
//   alerts.sms_url    — URL template with {to} and {msg} placeholders, e.g.
//                       "https://api.smsgateway.pk/send?user=U&pass=P&to={to}&text={msg}"
//   alerts.sms_method — GET (default) or POST
//
// Placeholders are URL-encoded before substitution. `fetchImpl` is
// injectable for unit tests.
export async function sendSmsWebhookAlert(to, body, cfg = {}) {
  const { urlTemplate, method = 'GET', fetchImpl } = cfg;
  const fetchFn = fetchImpl || globalThis.fetch;
  if (!fetchFn) return { ok: false, error: 'fetch is not available in this runtime' };
  if (!urlTemplate || !String(urlTemplate).includes('{to}') || !String(urlTemplate).includes('{msg}')) {
    return { ok: false, error: 'Missing/invalid alerts.sms_url (needs {to} and {msg} placeholders)' };
  }
  if (!to || !/^92\d{10}$/.test(to)) return { ok: false, error: `Invalid recipient phone: ${to || '(empty)'}` };

  const url = String(urlTemplate)
    .split('{to}').join(encodeURIComponent(to))
    .split('{msg}').join(encodeURIComponent(String(body || '')));

  let res;
  try {
    if (String(method).toUpperCase() === 'POST') {
      res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, message: String(body || '') }),
      });
    } else {
      res = await fetchFn(url, { method: 'GET' });
    }
  } catch (err) {
    return { ok: false, error: `network: ${err && err.message ? err.message : err}` };
  }
  if (!res.ok) return { ok: false, error: `SMS gateway HTTP ${res.status}` };
  return { ok: true, provider: 'sms-webhook' };
}
