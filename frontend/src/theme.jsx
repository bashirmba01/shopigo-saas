import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const ThemeCtx = createContext(null);

export const THEMES = [
  { id: 'awais', label: 'Awais Premium', labelUr: 'عوائس پریمیم', icon: '◆', color: '#0b0f0e', border: '#d4af37', isDark: true },
  { id: 'light', label: 'Light', labelUr: 'روشن', icon: '☀️', color: '#f8fafc', border: '#e2e8f0', isDark: false },
  { id: 'warm', label: 'Warm Sepia', labelUr: 'وارم پیپر', icon: '📜', color: '#faf7f2', border: '#e7dfd5', isDark: false },
  { id: 'dark', label: 'Dark Slate', labelUr: 'تاریک سلیٹ', icon: '🌙', color: '#020617', border: '#334155', isDark: true },
  { id: 'navy', label: 'Midnight Navy', labelUr: 'مڈنائٹ نیوی', icon: '🌌', color: '#060e22', border: '#1e3a8a', isDark: true },
  { id: 'emerald', label: 'Islamic Emerald', labelUr: 'زمردی اسلامی', icon: '🕌', color: '#021a14', border: '#065f46', isDark: true },
];

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem('shopigo_theme');
      if (saved && ['awais', 'light', 'warm', 'dark', 'navy', 'emerald'].includes(saved)) {
        return saved;
      }
      // New installs start on the Awais charcoal/emerald/gold theme.
      return 'awais';
    } catch {
      return 'awais';
    }
  });

  const setTheme = (t) => {
    if (['awais', 'light', 'warm', 'dark', 'navy', 'emerald'].includes(t)) {
      setThemeState(t);
      try {
        localStorage.setItem('shopigo_theme', t);
      } catch {
        /* noop */
      }
    }
  };

  const isDark = theme === 'awais' || theme === 'dark' || theme === 'navy' || theme === 'emerald';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', isDark);
    document.body.classList.toggle('dark', isDark);
  }, [theme, isDark]);

  const toggle = () => {
    setTheme(isDark ? 'light' : 'awais');
  };

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      dark: isDark,
      toggle,
      themes: THEMES,
    }),
    [theme, isDark]
  );

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeCtx);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
