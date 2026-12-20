// JWT secret resolution with installer first-run self-provisioning.
//
// Resolution order:
//   1. JWT_SECRET env var, when it is a real secret (>= 32 chars and not
//      a placeholder) — the cloud/SaaS path: set it in the host dashboard.
//   2. JWT_SECRET from the local env file (SHOPIGO_ENV_FILE or ./.env),
//      for entry points that import auth without dotenv having run.
//   3. Installer mode only (MODE=installer): generate a per-box secret
//      (crypto.randomBytes(32) hex) and persist it into the local env
//      file so restarts keep signing with the same secret. The value is
//      never logged. This is what makes a fresh installer box boot
//      without hand-editing secrets — each box gets its own.
//   4. ALLOW_INSECURE_JWT=1 (explicit throwaway-dev opt-in) — dev secret.
//   5. Otherwise fail closed: a missing/weak secret means forgeable
//      tokens (including platform_owner), so refuse to start.
//
// Cloud deployments never auto-generate: their disk is ephemeral and
// instances would diverge, so a missing env secret there stays a hard
// boot error until the operator sets JWT_SECRET in the dashboard.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PLACEHOLDER_MARKERS = [
  'change-me',
  'changeme',
  'change_me',
  'replace-me',
  'placeholder',
  'your-secret',
  'your_secret',
  'example',
  'dev-only-insecure',
];

export function isUsableJwtSecret(value) {
  const s = String(value || '').trim();
  if (s.length < 32) return false;
  const lower = s.toLowerCase();
  return !PLACEHOLDER_MARKERS.some((m) => lower.includes(m));
}

// Minimal .env parser for the two keys we care about (JWT_SECRET, MODE).
// Handles `export KEY=value`, single/double quotes, and comments.
export function parseEnvFile(content) {
  const out = {};
  for (const line of String(content || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"') && v.length >= 2) ||
      (v.startsWith("'") && v.endsWith("'") && v.length >= 2)
    ) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

function upsertEnvValue(content, key, value) {
  const line = `${key}=${value}`;
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=.*$`, 'm');
  if (re.test(content)) return content.replace(re, line);
  const sep = content === '' || content.endsWith('\n') ? '' : '\n';
  return `${content}${sep}${line}\n`;
}

export function resolveJwtSecret({
  env = process.env,
  cwd = process.cwd(),
  fsImpl = fs,
  log = console,
} = {}) {
  if (isUsableJwtSecret(env.JWT_SECRET)) {
    return { secret: String(env.JWT_SECRET).trim(), source: 'env' };
  }

  const envFilePath = env.SHOPIGO_ENV_FILE
    ? path.resolve(env.SHOPIGO_ENV_FILE)
    : path.join(cwd, '.env');

  let fileContent = null;
  let fileVars = {};
  try {
    fileContent = fsImpl.readFileSync(envFilePath, 'utf8');
    fileVars = parseEnvFile(fileContent);
  } catch {
    fileContent = null; // missing/unreadable file: treated as no local config
  }

  if (isUsableJwtSecret(fileVars.JWT_SECRET)) {
    env.JWT_SECRET = String(fileVars.JWT_SECRET).trim();
    return { secret: env.JWT_SECRET, source: 'env-file' };
  }

  const mode = String(env.MODE || fileVars.MODE || '').trim().toLowerCase();
  if (mode === 'installer') {
    const secret = crypto.randomBytes(32).toString('hex');
    try {
      const header =
        '# Shopigo local configuration. JWT_SECRET below was generated on\n' +
        '# first start for this box only — keep this file private and back\n' +
        '# it up with the database. Rotating it logs everyone out.\n';
      const next =
        fileContent === null
          ? `${header}JWT_SECRET=${secret}\n`
          : upsertEnvValue(fileContent, 'JWT_SECRET', secret);
      fsImpl.writeFileSync(envFilePath, next, { mode: 0o600 });
      try {
        fsImpl.chmodSync(envFilePath, 0o600);
      } catch {
        /* best effort (e.g. Windows) */
      }
      env.JWT_SECRET = secret;
      log.info(
        `[auth] No JWT_SECRET configured — generated a per-installation secret and stored it in ${envFilePath}. ` +
          'Keep that file private and include it in backups.'
      );
      return { secret, source: 'generated' };
    } catch (err) {
      log.warn(
        `[auth] Could not persist a generated JWT_SECRET to ${envFilePath} (${err.message}). ` +
          'Make the backend folder writable or set JWT_SECRET in the environment.'
      );
      // fall through to fail-closed below
    }
  }

  if (env.ALLOW_INSECURE_JWT === '1') {
    log.warn('\n⚠️  WARNING: ALLOW_INSECURE_JWT=1 — using a dev-only JWT secret. Never use this in production.\n');
    return { secret: 'dev-only-insecure-jwt-secret-do-not-use-in-prod', source: 'insecure-dev' };
  }

  throw new Error(
    'JWT_SECRET is missing or shorter than 32 characters. Refusing to start with a forgeable token secret. ' +
      'Set JWT_SECRET in the environment (e.g. `openssl rand -hex 32`). ' +
      'Installer boxes (MODE=installer) auto-generate one into backend/.env on first start when that folder is writable. ' +
      'For throwaway local dev only, set ALLOW_INSECURE_JWT=1.'
  );
}
