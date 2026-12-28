import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { authApi, TOKEN_KEY, USER_KEY } from './api';
import { provisionOfflineVerifier } from './offline/offlineAuth';

const AuthCtx = createContext(null);

function readStored() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(readStored);

  // Login goes through the API client only. There are no hardcoded
  // credentials and no locally minted tokens: api() reaches the backend
  // JWT login when online, and the offline fallback (cloud verification
  // or the salted-hash offline verifier) when it is not. Every failure
  // path fails closed.
  const login = useCallback(async (username, password, domain) => {
    const data = await authApi.login(username, password, domain);
    if (!data?.token) throw new Error('LOGIN_FAILED');
    // Provision/refresh the offline verifier (salted hash only — the
    // password itself is never stored).
    try {
      await provisionOfflineVerifier(username, password, data.user || null);
    } catch {
      /* offline login simply stays unavailable until next online login */
    }
    try {
      localStorage.setItem(TOKEN_KEY, data.token);
      localStorage.setItem(USER_KEY, JSON.stringify(data.user || null));
      if (data.user?.tenant_id != null) {
        localStorage.setItem('shopigo_tenant_id', String(data.user.tenant_id));
      }
      // Remembered-user tile for smart PIN login (name/role only — never
      // a credential; the PIN is always verified server-side).
      if (data.user?.username) {
        localStorage.setItem('shopigo_last_user', JSON.stringify({
          username: data.user.username,
          name: data.user.name || data.user.username,
          role: data.user.role || '',
        }));
      }
      // Legacy plaintext password storage from older builds: purge it.
      localStorage.removeItem('shopigo_admin_custom_pwd');
    } catch {
      /* noop */
    }
    setState({ token: data.token, user: data.user || null });
    return data.user;
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      /* noop */
    }
    setState({ token: null, user: null });
  }, []);

  const value = useMemo(
    () => ({ token: state.token, user: state.user, isAuthed: !!state.token, login, logout }),
    [state, login, logout]
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
