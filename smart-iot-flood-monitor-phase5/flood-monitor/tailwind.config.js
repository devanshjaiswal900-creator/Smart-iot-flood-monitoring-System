/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        navy: {
          950: '#060b17',
          900: '#0a1122',
          850: '#0d162b',
          800: '#111c36',
          700: '#182647',
          600: '#223660',
          500: '#33497a',
        },
        charcoal: {
          900: '#101319',
          800: '#171b23',
          700: '#1f242e',
        },
        status: {
          ok: '#22c55e',
          watch: '#eab308',
          warn: '#f97316',
          crit: '#ef4444',
          info: '#38bdf8',
        },
      },
      keyframes: {
        wave: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-40px)' } },
        fadeUp: { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        ping2: { '0%': { transform: 'scale(1)', opacity: 0.7 }, '100%': { transform: 'scale(2.6)', opacity: 0 } },
        flow: { '0%': { strokeDashoffset: 24 }, '100%': { strokeDashoffset: 0 } },
        siren: { '0%,100%': { opacity: 1 }, '50%': { opacity: 0.45 } },
      },
      animation: {
        wave: 'wave 2.4s linear infinite',
        'wave-slow': 'wave 4s linear infinite',
        'fade-up': 'fadeUp .45s ease-out both',
        ping2: 'ping2 1.6s cubic-bezier(0,0,.2,1) infinite',
        flow: 'flow 1s linear infinite',
        siren: 'siren 1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
