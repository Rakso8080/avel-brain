import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#04070d',
          900: '#070b13',
          850: '#0a101a',
          800: '#0e1522',
          750: '#131c2d',
          700: '#1a2538',
          600: '#25334a',
        },
        mist: {
          50: '#f4f7fb',
          100: '#e6edf7',
          200: '#c8d4e6',
          300: '#a3b3cc',
          400: '#7d8ea9',
          500: '#5f708a',
        },
        azure: {
          200: '#c5e2ff',
          300: '#96cbff',
          400: '#68b0ff',
          500: '#4293ff',
          600: '#2875f2',
          700: '#1b5ac6',
        },
        ion: '#6fe4ff',
        nova: '#a997ff',
        solar: '#ffbe7e',
        mint: '#5be8c2',
        aurora: '#7fe3ff',
        success: '#3ddc97',
        warn: '#ffb454',
        danger: '#ff5d6c',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        lg: '0.42rem',
        xl: '0.48rem',
        '2xl': '0.6rem',
        '3xl': '0.76rem',
      },
      boxShadow: {
        glass: '0 1px 0 0 rgba(255,255,255,0.06) inset, 0 20px 50px -24px rgba(0,0,0,0.8)',
        glow: '0 0 0 1px rgba(99,166,255,0.25), 0 12px 40px -12px rgba(59,139,255,0.45)',
        lift: '0 24px 60px -30px rgba(0,0,0,0.9)',
      },
      backgroundImage: {
        'radial-fade': 'radial-gradient(ellipse at top, rgba(59,139,255,0.16), transparent 60%)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pulseSoft: { '0%,100%': { opacity: '0.5' }, '50%': { opacity: '1' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-4px)' } },
      },
      animation: {
        shimmer: 'shimmer 1.8s infinite',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
        floaty: 'floaty 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
