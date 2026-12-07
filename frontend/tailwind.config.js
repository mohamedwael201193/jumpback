/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        jb: {
          ground: 'var(--jb-ground)',
          surface: 'var(--jb-surface)',
          sunken: 'var(--jb-sunken)',
          paper: 'var(--jb-paper)',
          ink: 'var(--jb-ink)',
          muted: 'var(--jb-muted)',
          line: 'var(--jb-line)',
          accent: 'var(--jb-accent)',
          'accent-ink': 'var(--jb-accent-ink)',
          'accent-fill': 'var(--jb-accent-fill)',
          'accent-deep': 'var(--jb-accent-deep)',
          'accent-soft': 'var(--jb-accent-soft)',
          ok: 'var(--jb-ok)',
          'ok-bg': 'var(--jb-ok-bg)',
          warn: 'var(--jb-warn)',
          'warn-bg': 'var(--jb-warn-bg)',
          bad: 'var(--jb-bad)',
          'bad-bg': 'var(--jb-bad-bg)',
          dark: 'var(--jb-dark)',
          'dark-surface': 'var(--jb-dark-surface)',
          'dark-line': 'var(--jb-dark-line)',
          'dark-muted': 'var(--jb-dark-muted)',
          'dark-accent': 'var(--jb-dark-accent)',
        },
      },
      fontFamily: {
        display: 'var(--jb-display)',
        body: 'var(--jb-body)',
        mono: 'var(--jb-mono)',
      },
      borderRadius: {
        card: 'var(--jb-r-card)',
        ctl: 'var(--jb-r-ctl)',
      },
      boxShadow: {
        card: 'var(--jb-shadow-card)',
        lift: 'var(--jb-shadow-lift)',
        printer: 'var(--jb-shadow-printer)',
      },
      maxWidth: {
        jb: 'var(--jb-max)',
      },
    },
  },
  plugins: [],
};
