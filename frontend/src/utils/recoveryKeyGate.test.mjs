// 2026-12-26 recovery-key gate regression — source assertions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('gate blocks proceed until save checkbox ticked', () => {
  const gate = src('../components/RecoveryKeyGate.jsx');
  assert.match(gate, /data-testid="recovery-key-saved"/);
  assert.match(gate, /disabled=\{!saved\}/);
  assert.match(gate, /Maine key save kar li hai/);
  assert.match(gate, /Ye key dobara nahi dikhegi/);
  assert.match(gate, /Nayi Recovery Key Banayein/);
});

test('start-trial returns key and defers unlock sync', () => {
  const svc = src('../services/saasSubscriptionService.js');
  assert.match(svc, /recoveryKey: data\.recoveryKey \|\| undefined/);
  assert.match(svc, /this\.recoveryGatePending = true/);
  assert.match(svc, /if \(this\.recoveryGatePending\) return \{ online: true, updated: false \}/);
  assert.match(svc, /\/api\/saas\/rotate-recovery-key/);
  const lock = src('../components/SaasLockModal.jsx');
  assert.match(lock, /setPendingRecoveryKey\(res\.recoveryKey\)/);
  assert.match(lock, /clearRecoveryGate\(\)/);
});

test('reset captures rotated key; editions result is gated', () => {
  assert.match(src('../pages/Login.jsx'), /up\.recoveryKey/);
  const ed = src('../pages/Editions.jsx');
  assert.match(ed, /RecoveryKeyGate/);
  assert.match(ed, /trialKeySaved/);
  assert.doesNotMatch(ed, /text-\[11px\] text-amber-300 break-all">Recovery Key:/);
});

test('settings card is admin-only and rotates via service', () => {
  const settings = src('../pages/Settings.jsx');
  assert.match(settings, /RecoveryKeySettingsCard/);
  assert.match(settings, /isAdmin=\{isAdmin\}/);
  assert.match(settings, /rotateRecoveryKey\(u, p\)/);
});
