/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#FFF1EC',
          100: '#FFE1D6',
          200: '#FFC2AD',
          400: '#F27D52',
          500: '#E85D2A',
          600: '#E85D2A',
          700: '#C94B1D',
          800: '#9E3A16',
          900: '#7C2D12'
        },
        ink: '#18181B',
        surface: '#FFFFFF',
        canvas: '#F4F4F5',
        line: '#E4E4E7'
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Noto Sans Thai', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
