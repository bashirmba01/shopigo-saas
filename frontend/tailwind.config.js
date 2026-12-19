/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F6F7F9',
        surface: '#FFFFFF',
        ink: '#111418',
        muted: '#6B7280',
        line: '#E5E7EB',
        accent: {
          DEFAULT: '#0E9F6E',
          dark: '#0B7A56',
          light: '#E6F6EF',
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
