import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { resolveJwtSecret, isUsableJwtSecret, parseEnvFile } from '../src/jwtSecret.js';

const backendDir = fileURLToPath(new URL('..', import.meta.url));

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shopigo-jwt-'));
}

function captureLog() {
  const lines = [];
  return {
    lines,
    log: {
      info: (...a) => lines.push(a.join(' ')),
      warn: (...a) => lines.push(a.join(' ')),
    },
  };
}

const VALID = 'a'.repeat(40);

test('isUsableJwtSecret: length and placeholder rules', () => {
  assert.equal(isUsableJwtSecret(VALID), true);
  assert.equal(isUsableJwtSecret('short'), false);
  assert.equal(isUsableJwtSecret(''), false);
  assert.equal(isUsableJwtSecret(undefined), false);
  assert.equal(isUsableJwtSecret('change-me-please-this-is-long-enough-123456'), false);
  assert.equal(isUsableJwtSecret('dev-only-insecure-jwt-secret-do-not-use-in-prod'), false);
});

test('parseEnvFile handles export, quotes and comments', () => {
  const vars = parseEnvFile('# c\nexport JWT_SECRET="abc123"\nMODE=installer\nEMPTY=\n');
  assert.equal(vars.JWT_SECRET, 'abc123');
  assert.equal(vars.MODE, 'installer');
  assert.equal(vars.EMPTY, '');
});

test('env secret is used as-is and nothing is written', () => {
  const dir = tmpDir();
  const { log } = captureLog();
  const r = resolveJwtSecret({ env: { JWT_SECRET: VALID }, cwd: dir, log });
  assert.equal(r.source, 'env');
  assert.equal(r.secret, VALID);
  assert.equal(fs.existsSync(path.join(dir, '.env')), false);
});

test('installer first boot generates, persists, and reuses a per-box secret', () => {
  const dir = tmpDir();
  const cap = captureLog();
  const env = { MODE: 'installer' };
  const r1 = resolveJwtSecret({ env, cwd: dir, log: cap.log });
  assert.equal(r1.source, 'generated');
  assert.match(r1.secret, /^[0-9a-f]{64}$/);
  assert.equal(env.JWT_SECRET, r1.secret);

  const fileText = fs.readFileSync(path.join(dir, '.env'), 'utf8');
  assert.ok(fileText.includes(`JWT_SECRET=${r1.secret}`));
  // The secret value must never be logged.
  assert.ok(!cap.lines.join('\n').includes(r1.secret));

  // Second boot (fresh env, same box) reuses the persisted secret.
  const r2 = resolveJwtSecret({ env: { MODE: 'installer' }, cwd: dir, log: cap.log });
  assert.equal(r2.source, 'env-file');
  assert.equal(r2.secret, r1.secret);
});

test('installer replaces a placeholder JWT_SECRET and preserves other lines', () => {
  const dir = tmpDir();
  const envPath = path.join(dir, '.env');
  fs.writeFileSync(envPath, 'MODE=installer\nDATABASE_URL=postgres://x\nJWT_SECRET=change-me\nPORT=4000\n');
  const { log } = captureLog();
  const r = resolveJwtSecret({ env: { JWT_SECRET: 'change-me' }, cwd: dir, log });
  assert.equal(r.source, 'generated');
  const text = fs.readFileSync(envPath, 'utf8');
  assert.ok(text.includes('DATABASE_URL=postgres://x'));
  assert.ok(text.includes('PORT=4000'));
  assert.ok(!text.includes('change-me'));
  assert.equal(parseEnvFile(text).JWT_SECRET, r.secret);
});

test('installer mode is picked up from the env file itself', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.env'), 'MODE=installer\n');
  const { log } = captureLog();
  const r = resolveJwtSecret({ env: {}, cwd: dir, log });
  assert.equal(r.source, 'generated');
});

test('env-file secret is honored outside installer mode', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, '.env'), `JWT_SECRET=${VALID}\n`);
  const { log } = captureLog();
  const r = resolveJwtSecret({ env: {}, cwd: dir, log });
  assert.equal(r.source, 'env-file');
  assert.equal(r.secret, VALID);
});

test('non-installer without a secret fails closed and writes nothing', () => {
  const dir = tmpDir();
  const { log } = captureLog();
  assert.throws(() => resolveJwtSecret({ env: {}, cwd: dir, log }), /JWT_SECRET is missing/);
  assert.throws(() => resolveJwtSecret({ env: { MODE: 'saas' }, cwd: dir, log }), /JWT_SECRET is missing/);
  assert.equal(fs.existsSync(path.join(dir, '.env')), false);
});

test('installer with an unwritable env location fails closed', () => {
  const dir = tmpDir();
  const blocker = path.join(dir, 'blocker');
  fs.writeFileSync(blocker, 'not a directory');
  const envFilePath = path.join(blocker, '.env'); // parent is a file -> write fails
  const { log } = captureLog();
  assert.throws(
    () => resolveJwtSecret({ env: { MODE: 'installer', SHOPIGO_ENV_FILE: envFilePath }, cwd: dir, log }),
    /JWT_SECRET is missing/
  );
  // Explicit dev opt-in still works as the last resort.
  const r = resolveJwtSecret({
    env: { MODE: 'installer', SHOPIGO_ENV_FILE: envFilePath, ALLOW_INSECURE_JWT: '1' },
    cwd: dir,
    log,
  });
  assert.equal(r.source, 'insecure-dev');
});

test('fresh installer box boots: auth imports, signs and verifies with the generated secret', () => {
  const dir = tmpDir();
  const envFile = path.join(dir, '.env');
  const script = `
    const { signToken } = await import('./src/auth.js');
    const jwt = (await import('jsonwebtoken')).default;
    const t = signToken({ id: 1, username: 'boot', role: 'admin', kind: 'user', tenant_id: 1 });
    const p = jwt.verify(t, process.env.JWT_SECRET);
    console.log('BOOT_OK ' + p.username);
  `;
  const run = () =>
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: backendDir,
      env: { ...process.env, MODE: 'installer', SHOPIGO_ENV_FILE: envFile, JWT_SECRET: '', ALLOW_INSECURE_JWT: '' },
      encoding: 'utf8',
    });

  const out1 = run();
  assert.ok(out1.includes('BOOT_OK boot'));
  const persisted1 = fs.readFileSync(envFile, 'utf8');
  assert.match(parseEnvFile(persisted1).JWT_SECRET, /^[0-9a-f]{64}$/);

  // Reboot: same persisted secret, file unchanged.
  const out2 = run();
  assert.ok(out2.includes('BOOT_OK boot'));
  assert.equal(fs.readFileSync(envFile, 'utf8'), persisted1);
});
