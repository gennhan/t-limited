/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        tv: {
          bg: '#0b1220',
          surface: '#131d33',
          card: '#1a2742',
          border: '#273859',
        },
      },
    },
  },
  plugins: [],
};
