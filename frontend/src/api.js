// Central API client for the Shopigo backend.
import { handleCloudFallback } from './offline/cloudFallback';

// Base URL comes from VITE_API_URL. An explicitly-empty VITE_API_URL ('')
// resolves to relative URLs ('/api/...') for same-origin production deploys,
// so nullish coalescing (??) — not || — is used here.
const getDynamicApiBase = () => {
  if (import.meta.env.VITE_API_URL !== undefined) return import.meta.env.VITE_API_URL;
  // In web browsers (Cloudflare Tunnel, domain, or local Vite dev server),
  // use relative '' so the Vite reverse-proxy forwards /api to port 4000 seamlessly
  // without Mixed-Content, CORS, or blocked external ports.
  return '';
};
export const API_BASE = getDynamicApiBase();

export const TOKEN_KEY = 'shopigo_token';
export const USER_KEY = 'shopigo_user';
export const OWNER_TOKEN_KEY = 'shopigo_owner_token';
export const GRACE_KEY = 'shopigo_grace';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function logoutAndRedirect() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* noop */
  }
  if (window.location.pathname !== '/login') window.location.href = '/login';
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  // When running on Cloudflare Pages / static preview without a local Vite /api proxy,
  // serve directly from IndexedDB cloudFallback so the browser never spams failed /api/* requests.
  const hasLocalProxy =
    typeof window !== 'undefined' &&
    ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && window.location.port === '5173');
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);
  if (!API_BASE && !hasLocalProxy && !isElectron) {
    return await handleCloudFallback(path, method, body);
  }

  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    try {
      return await handleCloudFallback(path, method, body);
    } catch (fallbackErr) {
      // Definitive fallback verdicts (bad credentials, rate limit) keep
      // their status so callers can show the real reason instead of a
      // misleading network error.
      if (fallbackErr.status) throw fallbackErr;
      const e = new Error('NETWORK_ERROR');
      e.cause = err;
      throw e;
    }
  }

  // Handle static preview/Cloudflare Pages returns (404, 405, >=500 proxy errors, or HTML SPA fallback)
  const contentType = res.headers.get('content-type') || '';
  if (res.status === 405 || res.status === 404 || res.status >= 500 || contentType.includes('text/html')) {
    try {
      return await handleCloudFallback(path, method, body);
    } catch (fallbackErr) {
      if (fallbackErr.status) throw fallbackErr;
    }
  }

  if (res.status === 401) {
    if (path === '/api/auth/login') {
      try {
        return await handleCloudFallback(path, method, body);
      } catch (fallbackErr) {
        // Continue to unauthorized
      }
    }
    logoutAndRedirect();
    const e = new Error('UNAUTHORIZED');
    e.status = 401;
    throw e;
  }

  // The backend sets X-Subscription-Grace when the tenant is inside the
  // 7-day grace window; the UI can surface a renew banner from this flag.
  try {
    sessionStorage.setItem(GRACE_KEY, res.headers.get('X-Subscription-Grace') === 'true' ? '1' : '');
  } catch {
    /* noop */
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (res.status === 402) {
    // Subscription past the grace window: send the tenant to the expired
    // screen (unless already there). Do NOT log out — the token is valid,
    // only the subscription lapsed.
    // Skip redirect for public pages that must always be accessible.
    // '/settings' is gate-exempt too: an expired admin manages the
    // subscription card + renewal request there, so a 402 from a settings
    // sub-call must surface as an error, not bounce the page away.
    const PUBLIC_PATHS = ['/editions', '/login', '/onboarding', '/pin-login', '/license-expired', '/subscription-expired', '/settings'];
    const isPublicPage = PUBLIC_PATHS.some(p => window.location.pathname === p || window.location.pathname.startsWith(p + '/'));
    if (!isPublicPage && window.location.pathname !== '/subscription-expired') {
      window.location.href = '/subscription-expired';
    }
    const e = new Error('SUBSCRIPTION_EXPIRED');
    e.status = 402;
    e.data = data;
    throw e;
  }

  if (res.status === 403 && data && data.license_expired) {
    // Installer license blocked (suspended / past grace / no license on the
    // box): send to the license-expired screen (unless already there).
    // Do NOT log out — the token is valid, only the license lapsed.
    // SaaS mode never sets license_expired, so this is a no-op there.
    try {
      sessionStorage.setItem(
        GRACE_KEY + '_license',
        JSON.stringify({ reason: data.reason || null, at: Date.now() })
      );
    } catch {
      /* noop */
    }
    if (window.location.pathname !== '/license-expired') {
      window.location.href = '/license-expired';
    }
    const e = new Error('LICENSE_EXPIRED');
    e.status = 403;
    e.data = data;
    throw e;
  }

  if (!res.ok) {
    const e = new Error((data && (data.message || data.error)) || `Request failed (${res.status})`);
    e.status = res.status;
    e.data = data;
    throw e;
  }
  return data;
}

// ---- Resource helpers -------------------------------------------------

export const authApi = {
  // Domain optional: omitted on first attempt so the server can find the
  // shop from username+password; sent only after a needsDomain reply.
  login: (username, password, domain) =>
    api('/api/auth/login', { method: 'POST', body: { username, password, ...(domain ? { domain } : {}) } }),
  changePassword: (oldPassword, newPassword) =>
    api('/api/auth/change-password', { method: 'POST', body: { oldPassword, newPassword } }),
};

// ---- Platform-owner client --------------------------------------------
// Uses a separate token (shopigo_owner_token) and never touches the tenant
// session: owner 401s are thrown, never tenant-logged-out.

export function getOwnerToken() {
  try {
    return localStorage.getItem(OWNER_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setOwnerToken(token) {
  try {
    if (token) localStorage.setItem(OWNER_TOKEN_KEY, token);
    else localStorage.removeItem(OWNER_TOKEN_KEY);
  } catch {
    /* noop */
  }
}

export async function ownerApi(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getOwnerToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const e = new Error('NETWORK_ERROR');
    e.cause = err;
    throw e;
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const e = new Error((data && (data.message || data.error)) || `Request failed (${res.status})`);
    e.status = res.status;
    e.data = data;
    throw e;
  }
  return data;
}

export const ownerAuthApi = {
  login: (username, password) =>
    ownerApi('/api/owner/login', { method: 'POST', body: { username, password } }),
};

export const ownerTenantsApi = {
  list: (status) => ownerApi(`/api/owner/tenants${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  stats: () => ownerApi('/api/owner/stats'),
  plans: () => ownerApi('/api/owner/plans'),
  suspend: (id) => ownerApi(`/api/owner/tenants/${id}/suspend`, { method: 'POST' }),
  unsuspend: (id) => ownerApi(`/api/owner/tenants/${id}/unsuspend`, { method: 'POST' }),
  extend: (id, months) => ownerApi(`/api/owner/tenants/${id}/extend`, { method: 'POST', body: { months } }),
  changePlan: (id, plan_id) => ownerApi(`/api/owner/tenants/${id}/plan`, { method: 'PUT', body: { plan_id } }),
};

export const ownerBillingApi = {
  requests: (status = 'pending') => ownerApi(`/api/billing/requests?status=${encodeURIComponent(status)}`),
  approve: (id) => ownerApi(`/api/owner/billing-requests/${id}/approve`, { method: 'POST' }),
  reject: (id) => ownerApi(`/api/owner/billing-requests/${id}/reject`, { method: 'POST' }),
  renew: (tenant_id, months) => ownerApi('/api/billing/renew', { method: 'POST', body: { tenant_id, months } }),
};

export const billingApi = {
  status: () => api('/api/billing/status'),
  renewRequest: (months, ref) => api('/api/billing/renew-request', { method: 'POST', body: { months, ref } }),
};

// ---- Installer license client -------------------------------------------
// Installer mode only (MODE=installer on the backend). In SaaS mode /status
// answers {mode:'saas'} and the other endpoints 404.
export const licenseApi = {
  status: () => api('/api/license/status'),
  activate: (key, device_id) =>
    api('/api/license/activate', { method: 'POST', body: { key, device_id } }),
  adminUpdate: (payload) =>
    api('/api/license/admin', { method: 'PATCH', body: payload }),
};

export const productsApi = {
  list: ({ q = '', category = '' } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    const qs = params.toString();
    return api(`/api/products${qs ? `?${qs}` : ''}`);
  },
  create: (payload) => api('/api/products', { method: 'POST', body: payload }),
  update: (id, payload) => api(`/api/products/${id}`, { method: 'PUT', body: payload }),
  remove: (id) => api(`/api/products/${id}`, { method: 'DELETE' }),
};

export const salesApi = {
  create: (payload) => api('/api/sales', { method: 'POST', body: payload }),
  list: ({ page = 1, limit = 15 } = {}) => api(`/api/sales?page=${page}&limit=${limit}`),
  get: (id) => api(`/api/sales/${id}`),
};

export const dashboardApi = {
  stats: () => api('/api/dashboard/stats'),
};

export const settingsApi = {
  get: () => api('/api/settings'),
  update: (payload) => api('/api/settings', { method: 'PUT', body: payload }),
};

function isStaticSaasHost() {
  if (typeof window === 'undefined') return false;
  const hasLocalProxy =
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    window.location.port === '5173';
  const isElectron = Boolean(window.electronAPI);
  return !API_BASE && !hasLocalProxy && !isElectron;
}

function fileToCompressedDataUrl(file, maxDim = 640) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const isPng = file.type === 'image/png' || file.type === 'image/webp';
          const outUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.86);
          resolve(outUrl);
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export const uploadsApi = {
  // POST /api/uploads — multipart image upload on local server, compressed DataURL on SaaS cloud web.
  upload: async (file) => {
    if (isStaticSaasHost()) {
      const url = await fileToCompressedDataUrl(file);
      return { url };
    }
    const token = getToken();
    const form = new FormData();
    form.append('image', file);
    let res;
    try {
      res = await fetch(`${API_BASE}/api/uploads`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
    } catch {
      const url = await fileToCompressedDataUrl(file);
      return { url };
    }
    if (res.status === 401) {
      const e = new Error('UNAUTHORIZED');
      e.status = 401;
      throw e;
    }
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      const url = await fileToCompressedDataUrl(file);
      return { url };
    }
    const data = await res.json().catch(() => ({}));
    return data?.url ? data : { url: await fileToCompressedDataUrl(file) };
  },

  // POST /api/uploads/proof — khata proof (cheque/bill photo, <=5MB).
  // Stored tenant-scoped on the server; on static SaaS hosting falls back
  // to a compressed data URL (backend caps its size on save).
  uploadProof: async (file) => {
    if (isStaticSaasHost()) {
      const url = await fileToCompressedDataUrl(file);
      return { url };
    }
    const token = getToken();
    const form = new FormData();
    form.append('image', file);
    const res = await fetch(`${API_BASE}/api/uploads/proof`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (res.status === 401) {
      const e = new Error('UNAUTHORIZED');
      e.status = 401;
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.url) {
      const e = new Error(data?.error || 'Proof upload failed');
      e.status = res.status;
      throw e;
    }
    return data;
  },
};

/** Build a viewable URL for a stored khata proof. Server proofs are
 * tenant-checked; <img> tags cannot send headers, so the JWT rides as ?t=. */
export function proofSrc(url) {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  const base = assetUrl(url);
  if (url.startsWith('/api/uploads/proof/')) {
    const token = getToken();
    return token ? `${base}?t=${encodeURIComponent(token)}` : base;
  }
  return base;
}

// ---- Bulk Excel/CSV import & export ------------------------------------
async function importPost(type, file, { dryRun = false, mode = 'skip' } = {}) {
  if (isStaticSaasHost()) {
    const { importShopigoFile } = await import('./utils/excelClient');
    return await importShopigoFile(type, file, { dryRun, mode });
  }
  const token = getToken();
  const form = new FormData();
  form.append('file', file);
  let res;
  try {
    res = await fetch(
      `${API_BASE}/api/import/${type}?dry_run=${dryRun ? '1' : '0'}&mode=${mode}`,
      {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      }
    );
  } catch {
    const { importShopigoFile } = await import('./utils/excelClient');
    return await importShopigoFile(type, file, { dryRun, mode });
  }
  const ct = res.headers.get('content-type') || '';
  if (res.status === 404 || res.status === 405 || res.status >= 500 || ct.includes('text/html')) {
    const { importShopigoFile } = await import('./utils/excelClient');
    return await importShopigoFile(type, file, { dryRun, mode });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error((data && (data.error || data.message)) || `Import failed (${res.status})`);
    e.status = res.status;
    throw e;
  }
  return data;
}

export const importApi = {
  upload: (type, file, opts) => importPost(type, file, opts),

  template: async (type, opts = {}) => {
    if (isStaticSaasHost()) {
      const { downloadShopigoTemplate } = await import('./utils/excelClient');
      return downloadShopigoTemplate(type, opts);
    }
    const token = getToken();
    const q = new URLSearchParams(opts).toString();
    const res = await fetch(`${API_BASE}/api/import/${type}/template${q ? `?${q}` : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => null);
    if (!res || !res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
      const { downloadShopigoTemplate } = await import('./utils/excelClient');
      return downloadShopigoTemplate(type, opts);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shopigo-${type}-${opts.template || 'standard'}-template.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  export: async (type, opts = {}) => {
    if (isStaticSaasHost()) {
      const { exportShopigoData } = await import('./utils/excelClient');
      return await exportShopigoData(type, opts);
    }
    const token = getToken();
    const format = opts.format || 'xlsx';
    const q = new URLSearchParams(opts).toString();
    const res = await fetch(`${API_BASE}/api/import/${type}/export${q ? `?${q}` : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => null);
    if (!res || !res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
      const { exportShopigoData } = await import('./utils/excelClient');
      return await exportShopigoData(type, opts);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shopigo-${type}-export.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
};

// ---- Formatting -------------------------------------------------------

/** Resolve a backend-relative asset path (e.g. "/uploads/x.jpg") to a full
 *  URL so <img> tags work when the frontend is served on another origin
 *  (dev: :5173 vs backend :4000). Absolute URLs and data: URIs pass through. */
export function assetUrl(path) {
  if (!path) return null;
  if (/^(https?:)?\/\//.test(path) || path.startsWith('data:')) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Returns active currency symbol (defaults to Rs) */
export function getCurrencySymbol() {
  try {
    const c = localStorage.getItem('shopigo_currency') || 'Rs';
    if (c === 'USD' || c === '$') return '$';
    if (c === 'EUR' || c === '€') return '€';
    if (c === 'GBP' || c === '£') return '£';
    if (c === 'SAR' || c === 'ر.س') return 'ر.س';
    if (c === 'AED' || c === 'د.إ') return 'د.إ';
    if (c === 'PKR') return 'Rs';
    return c;
  } catch {
    return 'Rs';
  }
}

/** Formats price with active currency symbol — tabular numerals, lakh-style grouping */
export function fmtRs(n) {
  const v = Number(n);
  const sym = getCurrencySymbol();
  if (!Number.isFinite(v)) return `${sym} 0`;
  const rounded = Math.round(v * 100) / 100;
  const str = rounded.toLocaleString('en-PK', { maximumFractionDigits: 2 });
  return `${sym} ${str}`;
}

export function fmtNum(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString('en-PK') : '0';
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleString('en-PK', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso || '—';
  }
}

export function fmtDate(iso) {
  if (!iso) return '—';
  try {
    const s = String(iso);
    const dt = /^\d{4}-\d{2}$/.test(s) ? new Date(`${s}-28T00:00:00`) : /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return iso || '—';
  }
}
