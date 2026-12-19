/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ischool: {
          50: '#FFF1EC',
          100: '#FFE1D6',
          200: '#FFC2AD',
          300: '#F79D7D',
          400: '#F27D52',
          500: '#E85D2A',
          600: '#E85D2A',
          700: '#C94B1D',
          800: '#9E3A16',
          900: '#7C2D12',
          navy: '#18181B',
        },
        cream: {
          50: '#FAFAFA',
          100: '#F4F4F5',
          200: '#E4E4E7',
          300: '#D4D4D8',
          400: '#A1A1AA',
          500: '#71717A',
        },
        korean: {
          lavender: '#F4F4F5',
          pink: '#FFF1EC',
          mint: '#D1FAE5',
          butter: '#FEF3C7',
          charcoal: '#18181B',
          graphite: '#27272A',
          border: '#E4E4E7',
        },
        ink: '#18181B',
        surface: '#FFFFFF',
        canvas: '#F4F4F5',
        line: '#E4E4E7',
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Noto Sans Thai', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'soft': 'none',
        'touch': 'none',
        'glow': 'none',
        'glow-orange': 'none',
        'touch-orange': 'none',
      },
      animation: {
        'flash': 'flash 0.5s ease-out',
        'pop': 'pop 0.2s ease-out',
        'pulse-subtle': 'pulseSubtle 2s infinite ease-in-out',
      },
      keyframes: {
        flash: {
          '0%': { opacity: '0.9', backgroundColor: '#FFFFFF' },
          '100%': { opacity: '0', backgroundColor: 'transparent' }
        },
        pop: {
          '0%': { transform: 'scale(0.96)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' }
        },
        pulseSubtle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' }
        }
      }
    },
  },
  plugins: [],
}
