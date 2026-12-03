import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { STRINGS } from './i18n';

/**
 * Strips bracketed or slashed Urdu/Arabic annotations from text
 * e.g., "Retail Store (میڈیکل اسٹور)" -> "Retail Store"
 * e.g., "Export Excel (ایکسپورٹ ایکسل)" -> "Export Excel"
 * e.g., "English / اردو" -> "English"
 */
export function cleanPureEnglish(text) {
  if (!text || typeof text !== 'string') return text;
  // Remove parenthesized Urdu/Arabic text: (ریٹیل), (سٹور), (حاضری), etc.
  let cleaned = text.replace(/\s*\([^)]*[\u0600-\u06FF][^)]*\)/g, '');
  // Remove slashed Urdu/Arabic text: / اردو
  cleaned = cleaned.replace(/\s*\/\s*[^a-zA-Z0-9]*[\u0600-\u06FF][\u0600-\u06FF\s،۔؛!؟-]*/g, '');
  // Remove trailing Urdu/Arabic text after dash, colon or bullet
  cleaned = cleaned.replace(/\s*[-•:]\s*[^a-zA-Z0-9]*[\u0600-\u06FF].*$/g, '');
  return cleaned.trim();
}

const LangCtx = createContext(null);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      return localStorage.getItem('shopigo_lang') || 'en';
    } catch {
      return 'en';
    }
  });

  // Display mode: 'international' (100% clean English) | 'bilingual' (English + Urdu subtitles) | 'urdu' (Pure Urdu)
  const [displayMode, setDisplayModeState] = useState(() => {
    try {
      const saved = localStorage.getItem('shopigo_display_mode');
      if (saved) return saved;
      // Smart detection: if currency is not PKR, default to international
      const curr = localStorage.getItem('shopigo_currency') || 'PKR';
      return (curr === 'PKR' || curr === 'Rs' || curr === 'Rs.') ? 'bilingual' : 'international';
    } catch {
      return 'international';
    }
  });

  const currency = typeof window !== 'undefined' ? (localStorage.getItem('shopigo_currency') || 'PKR') : 'PKR';
  const isPureEnglish = lang === 'en' && (displayMode === 'international' || (!['PKR', 'Rs', 'Rs.'].includes(currency) && displayMode !== 'bilingual'));

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ur' ? 'rtl' : 'ltr');
    document.body.classList.toggle('font-urdu', lang === 'ur');
    try {
      localStorage.setItem('shopigo_lang', lang);
    } catch {
      /* noop */
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem('shopigo_display_mode', displayMode);
    } catch {
      /* noop */
    }
  }, [displayMode]);

  const setLang = useCallback((l) => {
    const target = l === 'ur' ? 'ur' : 'en';
    setLangState(target);
    if (target === 'ur') {
      setDisplayModeState('urdu');
    } else if (displayMode === 'urdu') {
      const curr = localStorage.getItem('shopigo_currency') || 'PKR';
      setDisplayModeState((curr === 'PKR' || curr === 'Rs' || curr === 'Rs.') ? 'bilingual' : 'international');
    }
  }, [displayMode]);

  const setDisplayMode = useCallback((m) => {
    if (m === 'urdu') {
      setLangState('ur');
      setDisplayModeState('urdu');
    } else {
      setLangState('en');
      setDisplayModeState(m === 'bilingual' ? 'bilingual' : 'international');
    }
  }, []);

  const t = useCallback(
    (key) => {
      const raw = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
      if (isPureEnglish && typeof raw === 'string') {
        return cleanPureEnglish(raw);
      }
      return raw;
    },
    [lang, isPureEnglish]
  );

  /**
   * Universal component label helper:
   * Returns Urdu if lang === 'ur'
   * Returns clean English if isPureEnglish
   * Returns bilingual (e.g. "English (اردو)") if displayMode === 'bilingual'
   */
  const tLabel = useCallback(
    (enText, urText, bilingualText) => {
      if (lang === 'ur') return urText || cleanPureEnglish(enText);
      if (isPureEnglish) return cleanPureEnglish(enText);
      return bilingualText || (urText ? `${cleanPureEnglish(enText)} (${urText})` : enText);
    },
    [lang, isPureEnglish]
  );

  const value = useMemo(
    () => ({
      lang,
      setLang,
      displayMode,
      setDisplayMode,
      isPureEnglish,
      currency,
      t,
      tLabel,
      cleanPureEnglish,
    }),
    [lang, setLang, displayMode, setDisplayMode, isPureEnglish, currency, t, tLabel]
  );

  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useLang() {
  const ctx = useContext(LangCtx);
  if (!ctx) throw new Error('useLang must be used inside LangProvider');
  return ctx;
}
