// Unit tests for the WhatsApp alerts fallback helpers.
// Run: node --test src/utils/waAlert.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhonePk, buildWaPayload, waErrorDetail, normalizeAlertLogRow, buildTestResult,
} from './waAlert.js';

test('normalizePhonePk: 03xx -> 92xx, invalid -> null', () => {
  assert.equal(normalizePhonePk('03037700067'), '923037700067');
  assert.equal(normalizePhonePk('+92 303 7700067'), '923037700067');
  assert.equal(normalizePhonePk('12345'), null);
  assert.equal(normalizePhonePk(''), null);
});

test('buildWaPayload: hello_world template without parameters', () => {
  assert.deepEqual(buildWaPayload('923037700067', 'body ignored', { wa_template_name: 'hello_world' }), {
    messaging_product: 'whatsapp',
    to: '923037700067',
    type: 'template',
    template: { name: 'hello_world', language: { code: 'en_US' } },
  });
});

test('buildWaPayload: custom template passes body as {{1}}', () => {
  assert.deepEqual(
    buildWaPayload('923037700067', 'Udhar Rs 500', { wa_template_name: 'udhar_wa', wa_template_lang: 'ur' }),
    {
      messaging_product: 'whatsapp',
      to: '923037700067',
      type: 'template',
      template: {
        name: 'udhar_wa',
        language: { code: 'ur' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Udhar Rs 500' }] }],
      },
    }
  );
});

test('buildWaPayload: no template -> free-form text', () => {
  assert.deepEqual(buildWaPayload('923037700067', 'Hi', {}), {
    messaging_product: 'whatsapp',
    to: '923037700067',
    type: 'text',
    text: { body: 'Hi' },
  });
});

test('waErrorDetail: code + message, HTTP fallback', () => {
  assert.equal(waErrorDetail({ error: { code: 131047, message: 'Re-engagement message' } }, 400), '131047: Re-engagement message');
  assert.equal(waErrorDetail(null, 502), 'HTTP 502');
});

test('normalizeAlertLogRow: legacy row (to/message) -> backend shape', () => {
  const r = normalizeAlertLogRow({ id: 'al_1', to: '03037700067', message: 'hi', status: 'sent', template_key: 'test' });
  assert.equal(r.to_phone, '03037700067');
  assert.equal(r.body, 'hi');
  assert.equal(r.attempts, 1);
  assert.equal(r.error, null);
  assert.equal(r.provider, null);
  assert.equal(r.channel, 'whatsapp');
});

test('normalizeAlertLogRow: new row keeps recipient + provider', () => {
  const r = normalizeAlertLogRow({
    id: 'al_2', to_phone: '923037700067', body: 'x', status: 'failed',
    attempts: 1, error: 'WhatsApp API error: 131047: Re-engagement message', provider: 'whatsapp-cloud',
  });
  assert.equal(r.to_phone, '923037700067');
  assert.equal(r.provider, 'whatsapp-cloud');
  assert.match(r.error, /131047/);
});

test('buildTestResult: sent and failed shapes carry provider + to', () => {
  assert.deepEqual(
    buildTestResult({ id: 'al_3', to: '923037700067', channel: 'whatsapp', provider: 'whatsapp-cloud', ok: true, messageId: 'wamid.9' }),
    { id: 'al_3', to: '923037700067', channel: 'whatsapp', provider: 'whatsapp-cloud', status: 'sent', error: null, messageId: 'wamid.9' }
  );
  const f = buildTestResult({ to: '923037700067', provider: 'whatsapp-cloud', ok: false, error: 'WhatsApp API error: 190: bad token' });
  assert.equal(f.status, 'failed');
  assert.equal(f.provider, 'whatsapp-cloud');
  assert.equal(f.to, '923037700067');
  assert.match(f.error, /190/);
});
