/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'var(--paper)',
        'paper-2': 'var(--paper-2)',
        surface: 'var(--surface)',
        ink: 'var(--ink)',
        ink2: 'var(--ink-2)',
        ink3: 'var(--ink-3)',
        rule: 'var(--rule)',
        yes: 'var(--yes)',
        no: 'var(--no)',
        stamp: 'var(--stamp)',
      },
      fontFamily: {
        ui: ['Instrument Sans', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '14px',
        pill: '999px',
      },
      boxShadow: {
        card: '0 1px 0 rgba(21,19,13,.05), 0 18px 40px -28px rgba(21,19,13,.45)',
      },
    },
  },
  plugins: [],
};
