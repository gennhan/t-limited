/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Baloo 2"', '"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
      },
      colors: {
        tv: {
          bg: '#0c0e22',
          surface: '#151936',
          card: '#1c2247',
          border: '#2d3768',
        },
        cosmic: {
          pink: '#ff4d8d',
          pinkLight: '#ff85b8',
          blue: '#2f80ff',
          cyan: '#38bdf8',
          violet: '#8b5cf6',
        },
      },
    },
  },
  plugins: [],
};
