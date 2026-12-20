import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const ToastCtx = createContext(null);
const DISMISS_MS = 3200;

function ToastIcon({ type }) {
  const cls = 'w-5 h-5 shrink-0';
  if (type === 'error') {
    return (
      <svg viewBox="0 0 24 24" className={`${cls} text-danger`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }
  if (type === 'info') {
    return (
      <svg viewBox="0 0 24 24" className={`${cls} text-blue-500`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="16" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12.01" y2="8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={`${cls} text-success`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

const BAR_COLORS = {
  success: 'bg-success',
  error: 'bg-danger',
  info: 'bg-blue-500',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const push = useCallback((message, type = 'success') => {
    const id = ++idRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, DISMISS_MS);
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const api = useMemo(
    () => ({
      success: (m) => push(m, 'success'),
      error: (m) => push(m, 'error'),
      info: (m) => push(m, 'info'),
      dismiss,
    }),
    [push, dismiss]
  );

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div
        className="fixed bottom-36 inset-x-4 sm:bottom-auto sm:inset-x-auto sm:top-20 sm:end-6 z-[300] flex flex-col gap-2 max-w-[min(92vw,380px)] sm:ms-auto pointer-events-none [&>*]:pointer-events-auto"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-in relative overflow-hidden flex items-center gap-3 px-4 py-3 rounded-[12px] bg-white dark:bg-[#1a212b] border border-[#E5E7EB] dark:border-white/10 shadow-lg text-[15px] font-medium text-[#111418] dark:text-gray-100 cursor-pointer"
            onClick={() => dismiss(t.id)}
          >
            <ToastIcon type={t.type} />
            <span className="flex-1">{t.message}</span>
            <span
              className={`toast-progress absolute bottom-0 start-0 h-[3px] ${BAR_COLORS[t.type] || BAR_COLORS.success}`}
            />
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
