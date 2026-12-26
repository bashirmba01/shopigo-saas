const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';
const SAAS_SALT = 'MBA_SEC_2026_SAAS_CLOUD_9874';

export function getShopigoTenantDomain() {
  if (typeof window === 'undefined') return 'shopigo.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const pt = params.get('tenant');
    if (pt && pt.trim()) {
      const clean = pt.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      try {
        sessionStorage.setItem('mba_shopigo_tenant', clean);
        localStorage.setItem('mba_shopigo_tenant', clean);
      } catch {}
      return clean;
    }
    try {
      const st = sessionStorage.getItem('mba_shopigo_tenant') || localStorage.getItem('mba_shopigo_tenant');
      if (st && st.trim()) return st.trim();
    } catch {}
    const host = (window.location.hostname || '').toLowerCase().trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return 'shopigo.mbasofthub.com';
    }
    return host;
  } catch {
    return 'shopigo.mbasofthub.com';
  }
}

try {
  if (typeof window !== 'undefined') getShopigoTenantDomain();
} catch {}

export function isShopigoCloudSaasMode() {
  if (typeof window === 'undefined') return false;
  if (window.electronAPI || window.navigator?.userAgent?.toLowerCase().includes('electron')) {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  try {
    if (params.get('tenant') || sessionStorage.getItem('mba_shopigo_tenant')) return true;
  } catch {}
  if (params.get('tenant')) return true;
  const host = (window.location.hostname || '').toLowerCase().trim();
  const port = window.location.port;
  if (host === 'localhost' || host === '127.0.0.1') return false;
  if (port === '5173') return false;
  return host !== '';
}

export function computeDomainHash8(domain) {
  const d = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  let h1 = 0xdeadbeef ^ d.length;
  let h2 = 0x41c6ce57 ^ d.length;
  for (let i = 0; i < d.length; i += 1) {
    const ch = d.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 ^ h2) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function computeSaasSignature(productCode, expHex, limitsHex, domainHash8) {
  const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${domainHash8.toUpperCase()}|${SAAS_SALT}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
}

function verifySaasKeyLocally(keyInput, domain) {
  const cleanKey = String(keyInput || '').trim().toUpperCase();
  const parts = cleanKey.split('-');
  if (parts.length !== 7 || parts[0] !== 'MBA' || parts[1] !== 'SAAS') {
    return { valid: false, message: 'Invalid SaaS Key Format. Expected MBA-SAAS-SHP-... or MBA-SAAS-ALL-...' };
  }
  const [, , productCode, expHex, limitsHex, keyDomainHash, keySig] = parts;
  if (!['SHP', 'SHOPIGO', 'BAG', 'CHK', 'GAR', 'GRO', 'RET', 'ALL'].includes(productCode)) {
    return { valid: false, message: `Product Mismatch: Key is for ${productCode}, not Shopigo (SHP).` };
  }
  const expectedHash = computeDomainHash8(domain);
  if (keyDomainHash !== expectedHash && keyDomainHash !== 'ANYCLOUD') {
    return { valid: false, message: `Domain Mismatch: Key is bound to (${keyDomainHash}), not "${domain}" (${expectedHash}).` };
  }
  if (keySig !== computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash)) {
    return { valid: false, message: 'Invalid SaaS License Signature.' };
  }
  if (expHex === 'FFFF') {
    return { valid: true, expiresAt: 'lifetime', daysRemaining: 36500, message: `Lifetime Portal activated for ${domain}!` };
  }
  const expEpoch = parseInt(expHex, 16);
  const expDate = new Date(expEpoch * 86400 * 1000);
  const daysRemaining = Math.ceil((expDate.getTime() - Date.now()) / (86400 * 1000));
  if (daysRemaining < 0) {
    return { valid: false, message: `License Key expired on ${expDate.toISOString().split('T')[0]}.` };
  }
  return {
    valid: true,
    expiresAt: expDate.toISOString().split('T')[0],
    daysRemaining,
    message: `Cloud Portal "${domain}" activated until ${expDate.toISOString().split('T')[0]}!`,
  };
}

class ShopigoSaasService {
  getCacheKey() {
    return `mba_shp_saas_cache_${getShopigoTenantDomain().replace(/[^a-z0-9]/gi, '_')}`;
  }

  getSaasCache() {
    try {
      const raw = localStorage.getItem(this.getCacheKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.domain === getShopigoTenantDomain() ? parsed : null;
    } catch {
      return null;
    }
  }

  saveSaasCache(cache) {
    try {
      localStorage.setItem(this.getCacheKey(), JSON.stringify(cache));
    } catch {}
  }

  notify() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shopigo_subscription_changed'));
    }
  }

  isPortalLocked() {
    if (!isShopigoCloudSaasMode()) return false;
    const c = this.getSaasCache();
    if (!c) return false;
    return Boolean(c.isRevoked || c.status === 'revoked' || c.status === 'unactivated' || c.isLocked);
  }

  async syncSaasDomainStatus() {
    // Recovery-key gate open: background/interval sync must not unlock
    // (and unmount the key screen) before the user saves the key.
    if (this.recoveryGatePending) return { online: true, updated: false };
    if (!isShopigoCloudSaasMode() || typeof navigator === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getShopigoTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/status?domain=${encodeURIComponent(domain)}&product=SHP&app=Shopigo`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      clearTimeout(timer);
      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      if (!data || !data.ok) return { online: true };

      const prev = this.getSaasCache();
      if (prev && !prev.isRevoked && prev.licenseKey && !prev.isLocked && data.status === 'unactivated') {
        if (verifySaasKeyLocally(prev.licenseKey, domain).valid) {
          return { online: true, updated: false };
        }
      }

      const next = {
        domain,
        clientName: data.clientName || `${domain.split('.')[0].toUpperCase()} Store`,
        productCode: data.productCode || 'SHP',
        status: data.status || 'unactivated',
        effectiveStatus: data.effectiveStatus || 'suspended',
        isLocked: Boolean(data.isLocked),
        isRevoked: data.status === 'revoked',
        isTrial: Boolean(data.isTrial),
        expiresAt: data.expiresAt || 'Unactivated',
        daysRemaining: Number(data.daysRemaining ?? 0),
        // The status payload no longer carries the license key (leak
        // closed server-side): never clobber a key this device already
        // holds — renewal delivery uses it as its fallback credential.
        licenseKey: data.licenseKey || prev?.licenseKey || '',
        lastSyncedAt: Date.now(),
      };
      this.saveSaasCache(next);
      const changed = !prev || prev.isLocked !== next.isLocked || prev.status !== next.status || prev.expiresAt !== next.expiresAt;
      if (changed) this.notify();
      return { online: true, updated: changed };
    } catch {
      return { online: false };
    }
  }

  async startTrial(clientName) {
    const domain = getShopigoTenantDomain();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/start-trial`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          productCode: 'SHP',
          clientName: clientName || `${domain.split('.')[0].toUpperCase()} Store`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { success: false, message: data.message || 'Trial cannot be started.' };
      }
      // Recovery-key gate: with a one-time key in the response, defer
      // sync/unlock until the gated key screen is confirmed, else this
      // screen unmounts before the key can be read.
      if (data.recoveryKey) this.recoveryGatePending = true;
      else await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1-Month (30-Day) Free Trial activated!', recoveryKey: data.recoveryKey || undefined };
    } catch {
      return { success: false, message: 'Server unreachable. Please try again.' };
    }
  }

  async activateKey(keyInput, clientName) {
    const domain = getShopigoTenantDomain();
    const cleanKey = String(keyInput || '').trim().toUpperCase();
    const resolvedName = clientName || `${domain.split('.')[0].toUpperCase()} Store`;
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/activate-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, key: cleanKey, productCode: 'SHP', clientName: resolvedName }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await this.syncSaasDomainStatus();
        return { success: true, message: data.message || `Activated ${domain}!` };
      }
      if (res.status === 403 || /revoked/i.test(data?.message || '')) {
        return { success: false, message: data?.message || 'Domain is revoked.' };
      }
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'SHP',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: local.expiresAt || 'Active',
          daysRemaining: local.daysRemaining ?? 365,
          licenseKey: cleanKey,
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: local.message };
      }
      return { success: false, message: data?.message || local.message };
    } catch {
      const local = verifySaasKeyLocally(cleanKey, domain);
      if (local.valid) {
        this.saveSaasCache({
          domain,
          clientName: resolvedName,
          productCode: 'SHP',
          status: 'active',
          effectiveStatus: 'active',
          isLocked: false,
          isRevoked: false,
          isTrial: false,
          expiresAt: local.expiresAt || 'Active',
          daysRemaining: local.daysRemaining ?? 365,
          licenseKey: cleanKey,
          lastSyncedAt: Date.now(),
        });
        this.notify();
        return { success: true, message: local.message };
      }
      return { success: false, message: local.message };
    }
  }

  async verifyRecoveryKey(keyInput) {
    const domain = getShopigoTenantDomain();
    const cleanKey = String(keyInput || '').trim().toUpperCase();
    if (!cleanKey) return { verified: false, message: 'Please enter your Portal Recovery Key (MBA-REC-...) or Cloud SaaS Key.' };

    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/verify-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, recoveryKey: cleanKey, licenseKey: cleanKey, productCode: 'SHP' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        return {
          verified: true,
          recoveryToken: data.recoveryToken || '',
          message: data.message || 'Portal ownership verified! Set your new Admin password below.',
        };
      }
      return { verified: false, message: data?.message || 'Invalid Recovery Key or Cloud License Key.' };
    } catch {
      return { verified: false, message: 'Unable to reach MBA SoftHub verification server. Check your internet connection.' };
    }
  }

  async updatePasswordWithRecovery({ username = 'admin', newPassword, recoveryToken }) {
    const domain = getShopigoTenantDomain();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/update-tenant-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, username, newPassword, recoveryToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        // Backend rotates the recovery key here, returned once — the
        // caller MUST show it on the gated screen before login.
        return { ok: true, message: data.message || 'Password updated successfully!', recoveryKey: data.recoveryKey || undefined };
      }
      return { ok: false, message: data?.message || 'Could not update password. Please verify recovery key again.' };
    } catch {
      return { ok: false, message: 'Server unreachable while saving new password.' };
    }
  }

  // Self-service recovery-key rotation (Settings, admin only). Server
  // stores only the hash, so the existing key can never be re-shown;
  // username+password re-entry mints a NEW key, old one dies.
  // Called by the gated key screen's proceed button before sync/unlock.
  clearRecoveryGate() {
    this.recoveryGatePending = false;
  }

  async rotateRecoveryKey(username, password) {
    const domain = getShopigoTenantDomain();
    try {
      const res = await fetch(`${CLOUD_BACKEND_URL}/api/saas/rotate-recovery-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, username: String(username || '').trim().toLowerCase(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.recoveryKey) {
        return { success: false, message: data?.message || data?.error || 'Recovery Key nahi ban saki — username/password check karein' };
      }
      return { success: true, message: data.message || 'Nayi Recovery Key ban gayi hai', recoveryKey: data.recoveryKey };
    } catch {
      return { success: false, message: 'Server se rabta nahi ho saka — dobara koshish karein' };
    }
  }
}

export const shopigoSaasService = new ShopigoSaasService();
