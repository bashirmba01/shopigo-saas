// Platform-owner sign-in. Separate from the tenant Login page: it mints a
// platform JWT stored under shopigo_owner_token and never touches the tenant
// session (a tenant may be signed in on the same browser).
import { useState } from 'react';
import { ownerAuthApi, setOwnerToken } from '../api';
import { useLang } from '../lang';
import { Button, Input, Field, AlertInline, cx } from '../components/ui';

export default function OwnerLogin({ onAuthed }) {
  const { t, lang } = useLang();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await ownerAuthApi.login(username.trim(), password);
      if (!data?.token) throw new Error('LOGIN_FAILED');
      setOwnerToken(data.token);
      onAuthed?.(data.token);
    } catch (err) {
      setError(err?.message === 'NETWORK_ERROR' ? t('login.networkError') : t('owner.loginError'));
    } finally {
      setBusy(false);
    }
  };

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  return (
    <div className="min-h-screen grid place-items-center bg-[#F6F7F9] dark:bg-[#0d1117] px-4">
      <div className="w-full max-w-[380px]">
        <div className="card p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-[12px] bg-[#0E9F6E] grid place-items-center text-white">
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-4h6v4" />
              </svg>
            </div>
            <div>
              <h1 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                {t('owner.title')}
              </h1>
              <p className={cx('text-xs text-muted', fontCls)}>{t('owner.loginSubtitle')}</p>
            </div>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <Field label={t('login.username')}>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
            </Field>
            <Field label={t('login.password')}>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </Field>
            {error && <AlertInline>{error}</AlertInline>}
            <Button type="submit" className="w-full" disabled={busy || !username || !password}>
              {busy ? t('login.signingIn') : t('login.signin')}
            </Button>
          </form>
        </div>
        <p className="text-center text-xs text-muted mt-6">Shopigo · Platform console</p>
      </div>
    </div>
  );
}
