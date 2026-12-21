// Unit tests for alert providers + phone normalization.
// Run: node --test src/alerts/providers.test.mjs
// No network, no credentials — fetch is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone, renderTemplate, resolveWaTemplate, formatAmountParam,
  formatDateParam, buildWaParamsFor, WA_TEMPLATE_EVENTS,
} from './index.js';
import { sendWhatsAppAlert, buildWhatsAppPayload, sanitizeWaParam } from './providers/whatsapp-cloud.js';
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

// --- Per-event templates (templates pack 2026-12-20) ---

test('sanitizeWaParam: newlines/tabs/space-runs collapse, trim, empty -> -', () => {
  assert.equal(sanitizeWaParam('Ahmed\nKhan'), 'Ahmed Khan');
  assert.equal(sanitizeWaParam('a\t\tb   c'), 'a b c');
  assert.equal(sanitizeWaParam('  padded  '), 'padded');
  assert.equal(sanitizeWaParam(''), '-');
  assert.equal(sanitizeWaParam(null), '-');
  assert.equal(sanitizeWaParam(' \n\t '), '-');
});

test('sanitizeWaParam: caps at 1024 chars', () => {
  const out = sanitizeWaParam('x'.repeat(2000));
  assert.equal(out.length, 1024);
});

test('whatsapp-cloud: multi-variable params send in order, sanitized', () => {
  const payload = buildWhatsAppPayload('923001234567', 'body ignored', {
    templateName: 'udhar_reminder',
    templateLang: 'ur',
    params: ['Ahmed\nKhan', 'QA Test Shop', '2,500', '25 December 2026'],
  });
  assert.deepEqual(payload.template.components, [
    {
      type: 'body',
      parameters: [
        { type: 'text', text: 'Ahmed Khan' },
        { type: 'text', text: 'QA Test Shop' },
        { type: 'text', text: '2,500' },
        { type: 'text', text: '25 December 2026' },
      ],
    },
  ]);
});

test('whatsapp-cloud: hello_world ignores params (no components)', () => {
  const payload = buildWhatsAppPayload('923001234567', 'x', {
    templateName: 'hello_world',
    params: ['a', 'b'],
  });
  assert.deepEqual(payload.template, { name: 'hello_world', language: { code: 'en_US' } });
});

test('whatsapp-cloud: empty params array -> legacy single {{1}} body param', () => {
  const payload = buildWhatsAppPayload('923001234567', 'line1\nline2', {
    templateName: 'custom_tpl',
    params: [],
  });
  assert.deepEqual(payload.template.components, [
    { type: 'body', parameters: [{ type: 'text', text: 'line1 line2' }] },
  ]);
});

test('whatsapp-cloud: send returns the template name used', async () => {
  const r = await sendWhatsAppAlert('923001234567', 'x', {
    phoneNumberId: '1',
    accessToken: 'tok',
    templateName: 'sale_receipt',
    params: ['Ahmed Khan', 'QA Test Shop', 'INV-1024', '870'],
    fetchImpl: async () => ({ ok: true, json: async () => ({ messages: [{ id: 'wamid.7' }] }) }),
  });
  assert.equal(r.ok, true);
  assert.equal(r.templateName, 'sale_receipt');
});

test('resolveWaTemplate: per-event wins, blank falls back to legacy, none -> free-form', () => {
  assert.deepEqual(resolveWaTemplate('udhar_reminder', 'hello_world'), { name: 'udhar_reminder', multiParams: true });
  assert.deepEqual(resolveWaTemplate('', 'hello_world'), { name: 'hello_world', multiParams: false });
  assert.deepEqual(resolveWaTemplate('  ', ' custom_tpl '), { name: 'custom_tpl', multiParams: false });
  assert.deepEqual(resolveWaTemplate('', ''), { name: '', multiParams: false });
});

test('WA_TEMPLATE_EVENTS: pack defaults', () => {
  assert.equal(WA_TEMPLATE_EVENTS.udhar_reminder.fallback, 'udhar_reminder');
  assert.equal(WA_TEMPLATE_EVENTS.payment_received.fallback, 'payment_received');
  assert.equal(WA_TEMPLATE_EVENTS.receipt_share.fallback, 'sale_receipt');
});

test('formatAmountParam: comma-grouped without Rs, decimals kept', () => {
  assert.equal(formatAmountParam(2500), '2,500');
  assert.equal(formatAmountParam('2,500'), '2,500');
  assert.equal(formatAmountParam(870), '870');
  assert.equal(formatAmountParam(870.5), '870.50');
  assert.equal(formatAmountParam(0), '0');
  assert.equal(formatAmountParam('garbage'), '0');
});

test('formatDateParam: long English date, invalid -> empty', () => {
  assert.equal(formatDateParam('2026-12-25'), '25 December 2026');
  assert.equal(formatDateParam('2026-01-05T10:00:00Z'), '5 January 2026');
  assert.equal(formatDateParam('not-a-date'), '');
  assert.equal(formatDateParam('2026-13-01'), '');
});

test('buildWaParamsFor udhar_reminder: name, shop, amount, due date', () => {
  assert.deepEqual(
    buildWaParamsFor('udhar_reminder', { name: 'Ahmed Khan', shop: 'QA Test Shop', amount: 2500, due_date: '2026-12-25' }),
    ['Ahmed Khan', 'QA Test Shop', '2,500', '25 December 2026']
  );
});

test('buildWaParamsFor payment_received: name, paid, shop, remaining (advance clamps to 0)', () => {
  assert.deepEqual(
    buildWaParamsFor('payment_received', { name: 'Ahmed Khan', amount: '2,500', shop: 'QA Test Shop', balance: 0 }),
    ['Ahmed Khan', '2,500', 'QA Test Shop', '0']
  );
  assert.deepEqual(
    buildWaParamsFor('payment_received', { name: 'Ahmed Khan', amount: 3000, shop: 'QA Test Shop', balance: -500 }),
    ['Ahmed Khan', '3,000', 'QA Test Shop', '0']
  );
});

test('buildWaParamsFor receipt_share: name, shop, invoice, total; walk-in -> Customer', () => {
  assert.deepEqual(
    buildWaParamsFor('receipt_share', { name: 'Ahmed Khan', shop: 'QA Test Shop', invoice: 'INV-1024', amount: 870 }),
    ['Ahmed Khan', 'QA Test Shop', 'INV-1024', '870']
  );
  assert.deepEqual(
    buildWaParamsFor('receipt_share', { name: '', shop: 'QA Test Shop', invoice: 'INV-9', amount: 100 }),
    ['Customer', 'QA Test Shop', 'INV-9', '100']
  );
});

test('buildWaParamsFor: non-pack template keys -> null', () => {
  assert.equal(buildWaParamsFor('low_stock', {}), null);
  assert.equal(buildWaParamsFor('test', {}), null);
});
