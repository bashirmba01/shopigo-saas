/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Theme tokens: values live in CSS vars per [data-theme] (index.css),
        // so bg/surface/ink/muted/line/accent stay readable in every theme.
        bg: 'rgb(var(--c-bg) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)',
          dark: 'rgb(var(--c-accent-dark) / <alpha-value>)',
          light: 'rgb(var(--c-accent-light) / <alpha-value>)',
          strong: 'rgb(var(--c-accent-strong) / <alpha-value>)',
        },
        success: '#16A34A',
        warn: '#D97706',
        danger: '#DC2626',
      },
      borderRadius: { card: '12px', input: '8px' },
      boxShadow: {
        sm: '0 1px 2px rgba(16,24,40,0.05)',
        md: '0 4px 12px rgba(16,24,40,0.08)',
        lg: '0 12px 32px rgba(16,24,40,0.12)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Rubik', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        urdu: ['"Noto Nastaliq Urdu"', '"Plus Jakarta Sans"', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: { base: '15px' },
    },
  },
  plugins: [],
}
