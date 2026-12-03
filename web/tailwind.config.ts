import type { Config } from 'tailwindcss';

// Change the brand colour in app/globals.css (--brand). The greys are warm and a little darker than Tailwind's own, so small text stays easy to read.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: {
          50: '#fbf7f5', 100: '#f5ede9', 200: '#e8dcd6', 300: '#d3c2ba', 400: '#85726b', 500: '#65544e',
          600: '#50423d', 700: '#3d312d', 800: '#2b2220', 900: '#1c1513', 950: '#120d0c',
        },
        brand: { DEFAULT: 'rgb(var(--brand) / <alpha-value>)', dark: 'rgb(var(--brand-dark) / <alpha-value>)', soft: 'rgb(var(--brand-soft) / <alpha-value>)' },
      },
    },
  },
  plugins: [],
};
export default config;
