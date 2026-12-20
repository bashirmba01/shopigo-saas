// Unit tests for alert providers + phone normalization.
// Run: node --test src/alerts/providers.test.mjs
// No network, no credentials — fetch is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, renderTemplate } from './index.js';
import { sendWhatsAppAlert, buildWhatsAppPayload } from './providers/whatsapp-cloud.js';
import { sendSmsWebhookAlert } from './providers/sms-webhook.js';
import { sendLogAlert } from './providers/log.js';

test('normalizePhone: 03xx -> 92xx', () => {
  assert.equal(normalizePhone('0300 1234567'), '923001234567');
  assert.equal(normalizePhone('0300-1234567'), '923001234567');
  assert.equal(normalizePhone('+92 300 1234567'), '923001234567');
  assert.equal(normalizePhone('923001234567'), '923001234567');
  assert.equal(normalizePhone('00923001234567'), '923001234567');
});

test('normalizePhone: invalid -> null', () => {
  assert.equal(normalizePhone(''), null);
  assert.equal(normalizePhone(null), null);
  assert.equal(normalizePhone('0300123456'), null); // too short
  assert.equal(normalizePhone('030012345678'), null); // too long
  assert.equal(normalizePhone('12345'), null);
});

test('renderTemplate replaces {{vars}}', () => {
  const out = renderTemplate('Hi {{name}}, Rs {{amount}} at {{shop}} {{missing}}', {
    name: 'علی', amount: '1,500', shop: 'Test Shop',
  });
  assert.equal(out, 'Hi علی, Rs 1,500 at Test Shop ');
});

test('whatsapp-cloud: URL, Authorization header, payload shape', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({ messages: [{ id: 'wamid.123' }] }) };
  };
  const r = await sendWhatsAppAlert('923001234567', 'Hello جی', {
    phoneNumberId: 'PNID-999',
    accessToken: 'TOK-ABC',
    fetchImpl,
  });
  assert.equal(r.ok, true);
  assert.equal(r.messageId, 'wamid.123');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes('/PNID-999/messages'), 'URL contains phone number id');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer TOK-ABC');
  const payload = JSON.parse(calls[0].opts.body);
  assert.deepEqual(payload, {
    messaging_product: 'whatsapp',
    to: '923001234567',
    type: 'text',
    text: { body: 'Hello جی' },
  });
});

test('whatsapp-cloud: hello_world template sends without parameters', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({ messages: [{ id: 'wamid.tpl1' }] }) };
  };
  const r = await sendWhatsAppAlert('923001234567', 'ignored body', {
    phoneNumberId: 'PNID-999',
    accessToken: 'TOK-ABC',
    templateName: 'hello_world',
    fetchImpl,
  });
  assert.equal(r.ok, true);
  assert.equal(r.provider, 'whatsapp-cloud');
  assert.deepEqual(JSON.parse(calls[0].opts.body), {
    messaging_product: 'whatsapp',
    to: '923001234567',
    type: 'template',
    template: { name: 'hello_world', language: { code: 'en_US' } },
  });
});

test('whatsapp-cloud: custom template passes body as {{1}} parameter', () => {
  const payload = buildWhatsAppPayload('923001234567', 'Udhar Rs 1,500 hai', {
    templateName: 'udhar_reminder_wa',
    templateLang: 'ur',
  });
  assert.deepEqual(payload, {
    messaging_product: 'whatsapp',
    to: '923001234567',
    type: 'template',
    template: {
      name: 'udhar_reminder_wa',
      language: { code: 'ur' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: 'Udhar Rs 1,500 hai' }] },
      ],
    },
  });
});

test('whatsapp-cloud: no template configured -> free-form text fallback', () => {
  assert.deepEqual(buildWhatsAppPayload('923001234567', 'Hi', { templateName: '  ' }), {
    messaging_product: 'whatsapp',
    to: '923001234567',
    type: 'text',
    text: { body: 'Hi' },
  });
});

test('whatsapp-cloud: API error surfaces code + message (24h window)', async () => {
  const r = await sendWhatsAppAlert('923001234567', 'x', {
    phoneNumberId: '1',
    accessToken: 'tok',
    fetchImpl: async () => ({
      ok: false, status: 400,
      json: async () => ({ error: { message: 'Re-engagement message', code: 131047 } }),
    }),
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /131047: Re-engagement message/);
});

test('whatsapp-cloud: missing credentials -> ok:false', async () => {
  const r = await sendWhatsAppAlert('923001234567', 'x', { fetchImpl: async () => ({}) });
  assert.equal(r.ok, false);
  assert.match(r.error, /wa_phone_number_id/);
});

test('whatsapp-cloud: API error surfaces message', async () => {
  const r = await sendWhatsAppAlert('923001234567', 'x', {
    phoneNumberId: '1',
    accessToken: 'bad',
    fetchImpl: async () => ({
      ok: false, status: 401,
      json: async () => ({ error: { message: 'Invalid OAuth token', code: 190 } }),
    }),
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /Invalid OAuth token/);
});

test('sms-webhook: GET substitutes and URL-encodes {to} and {msg}', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return { ok: true }; };
  const r = await sendSmsWebhookAlert('923001234567', 'Balance Rs 1,500 & dues', {
    urlTemplate: 'https://sms.example/send?user=U&to={to}&text={msg}',
    fetchImpl,
  });
  assert.equal(r.ok, true);
  assert.equal(
    calls[0].url,
    'https://sms.example/send?user=U&to=923001234567&text=' + encodeURIComponent('Balance Rs 1,500 & dues')
  );
  assert.equal(calls[0].opts.method, 'GET');
});

test('sms-webhook: POST sends JSON body', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return { ok: true }; };
  const r = await sendSmsWebhookAlert('923001234567', 'hi', {
    urlTemplate: 'https://sms.example/api?to={to}&text={msg}',
    method: 'POST',
    fetchImpl,
  });
  assert.equal(r.ok, true);
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { to: '923001234567', message: 'hi' });
});

test('sms-webhook: invalid phone -> ok:false', async () => {
  const r = await sendSmsWebhookAlert('bad', 'x', {
    urlTemplate: 'https://x/?to={to}&text={msg}',
    fetchImpl: async () => ({ ok: true }),
  });
  assert.equal(r.ok, false);
});

test('sms-webhook: missing {msg} placeholder -> ok:false', async () => {
  const r = await sendSmsWebhookAlert('923001234567', 'hi', {
    urlTemplate: 'https://x/?to={to}',
    fetchImpl: async () => ({ ok: true }),
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /\{msg\}/);
});

test('log provider always ok', async () => {
  const r = await sendLogAlert('923001234567', 'anything', {});
  assert.equal(r.ok, true);
});
