/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand scale
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          200: '#bcd9ff',
          300: '#8ec1ff',
          400: '#599dff',
          500: '#2f74ff',
          600: '#1854f5',
          700: '#113fe0',
          800: '#1334b5',
          900: '#15308e',
          950: '#111f56',
        },
        slate: {
          850: '#162032',
          950: '#0b1120',
        },
        // ------------------------------------------------------------------
        // Semantic design-system tokens. These powers utilities such as
        // `bg-bg-card`, `bg-bg-card/60`, `text-text-primary`,
        // `border-border-default`, `hover:bg-bg-secondary`, etc.
        // ------------------------------------------------------------------
        bg: {
          primary: '#F8FAFC',
          secondary: '#F1F5F9',
          card: '#FFFFFF',
          surface: '#FFFFFF',
        },
        text: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
        border: {
          default: '#E2E8F0',
          soft: '#CBD5E1',
        },
        accent: {
          primary: '#4F46E5',
          secondary: '#6366F1',
          muted: '#A5B4FC',
        },
        status: {
          // Darkened one step for AA contrast when used as small foreground text.
          success: '#047857',
          warning: '#B45309',
          danger: '#DC2626',
          info: '#1D4ED8',
        },
        success: '#047857',
        warning: '#B45309',
        danger: '#DC2626',
        info: '#1D4ED8',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
        soft: '0 1px 3px 0 rgba(15, 23, 42, 0.08), 0 1px 2px -1px rgba(15, 23, 42, 0.06)',
        elevated: '0 10px 30px -12px rgba(15, 23, 42, 0.18)',
        glow: '0 0 0 1px rgba(79, 70, 229, 0.08), 0 12px 32px -12px rgba(79, 70, 229, 0.35)',
      },
      animation: {
        'pulse-subtle': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
}
