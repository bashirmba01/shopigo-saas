// Unit tests for the WhatsApp alerts fallback helpers.
// Run: node --test src/utils/waAlert.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhonePk, buildWaPayload, waErrorDetail, normalizeAlertLogRow, buildTestResult,
  sanitizeWaParam, resolveWaTemplate, resolveWaTemplateFromCfg, formatAmountParam,
  formatDateParam, buildWaParamsFor,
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

test('sanitizeWaParam: collapse whitespace, empty -> -, 1024 cap', () => {
  assert.equal(sanitizeWaParam('a\nb\tc  d'), 'a b c d');
  assert.equal(sanitizeWaParam(''), '-');
  assert.equal(sanitizeWaParam(null), '-');
  assert.equal(sanitizeWaParam('x'.repeat(1500)).length, 1024);
});

test('buildWaPayload: multi-variable params in order; hello_world ignores params', () => {
  const p = buildWaPayload('923037700067', 'ignored', {
    wa_template_name: 'sale_receipt',
    params: ['Ahmed Khan', 'QA Test Shop', 'INV-1024', '870'],
  });
  assert.deepEqual(p.template.components, [
    {
      type: 'body',
      parameters: [
        { type: 'text', text: 'Ahmed Khan' },
        { type: 'text', text: 'QA Test Shop' },
        { type: 'text', text: 'INV-1024' },
        { type: 'text', text: '870' },
      ],
    },
  ]);
  const hw = buildWaPayload('923037700067', 'x', { wa_template_name: 'hello_world', params: ['a'] });
  assert.deepEqual(hw.template, { name: 'hello_world', language: { code: 'en_US' } });
});

test('buildWaPayload: no params -> legacy single {{1}} (sanitized body)', () => {
  const p = buildWaPayload('923037700067', 'line1\nline2', { wa_template_name: 'custom_tpl' });
  assert.deepEqual(p.template.components, [
    { type: 'body', parameters: [{ type: 'text', text: 'line1 line2' }] },
  ]);
});

test('resolveWaTemplateFromCfg: pack default, blank -> legacy single field', () => {
  assert.deepEqual(resolveWaTemplateFromCfg({}, 'udhar_reminder'), { name: 'udhar_reminder', multiParams: true });
  assert.deepEqual(resolveWaTemplateFromCfg({ wa_template_name: 'hello_world' }, 'receipt_share'), { name: 'sale_receipt', multiParams: true });
  assert.deepEqual(
    resolveWaTemplateFromCfg({ wa_tpl_sale_receipt: '', wa_template_name: 'hello_world' }, 'receipt_share'),
    { name: 'hello_world', multiParams: false }
  );
  assert.deepEqual(resolveWaTemplateFromCfg({ wa_tpl_udhar_reminder: 'my_tpl' }, 'udhar_reminder'), { name: 'my_tpl', multiParams: true });
  assert.deepEqual(resolveWaTemplate('', ''), { name: '', multiParams: false });
});

test('formatAmountParam / formatDateParam: pack formats', () => {
  assert.equal(formatAmountParam(2500), '2,500');
  assert.equal(formatAmountParam(870.5), '870.50');
  assert.equal(formatDateParam('2026-12-25'), '25 December 2026');
  assert.equal(formatDateParam('bad'), '');
});

test('buildWaParamsFor: pack param order for all three events', () => {
  assert.deepEqual(
    buildWaParamsFor('udhar_reminder', { name: 'Ahmed Khan', shop: 'QA Test Shop', amount: 2500, due_date: '2026-12-25' }),
    ['Ahmed Khan', 'QA Test Shop', '2,500', '25 December 2026']
  );
  assert.deepEqual(
    buildWaParamsFor('payment_received', { name: 'Ahmed Khan', amount: 2500, shop: 'QA Test Shop', balance: -100 }),
    ['Ahmed Khan', '2,500', 'QA Test Shop', '0']
  );
  assert.deepEqual(
    buildWaParamsFor('receipt_share', { name: '', shop: 'QA Test Shop', invoice: 'INV-1024', amount: 870 }),
    ['Customer', 'QA Test Shop', 'INV-1024', '870']
  );
  assert.equal(buildWaParamsFor('low_stock', {}), null);
});

test('normalizeAlertLogRow: carries wa_template_name + wa_params', () => {
  const r = normalizeAlertLogRow({
    id: 'al_9', to_phone: '923037700067', body: 'x', status: 'sent',
    wa_template_name: 'udhar_reminder', wa_params: '["Ahmed Khan"]',
  });
  assert.equal(r.wa_template_name, 'udhar_reminder');
  assert.equal(r.wa_params, '["Ahmed Khan"]');
});

test('buildTestResult: sent and failed shapes carry provider + to', () => {
  assert.deepEqual(
    buildTestResult({ id: 'al_3', to: '923037700067', channel: 'whatsapp', provider: 'whatsapp-cloud', ok: true, messageId: 'wamid.9' }),
    { id: 'al_3', to: '923037700067', channel: 'whatsapp', provider: 'whatsapp-cloud', status: 'sent', error: null, messageId: 'wamid.9', wa_template_name: null }
  );
  const f = buildTestResult({ to: '923037700067', provider: 'whatsapp-cloud', ok: false, error: 'WhatsApp API error: 190: bad token' });
  assert.equal(f.status, 'failed');
  assert.equal(f.provider, 'whatsapp-cloud');
  assert.equal(f.to, '923037700067');
  assert.match(f.error, /190/);
});
