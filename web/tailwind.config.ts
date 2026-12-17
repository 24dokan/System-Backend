import type { Config } from 'tailwindcss';

// Change the brand colours in app/globals.css (--brand, --leaf). The greys lean towards the navy of the logo and are a little
// darker than Tailwind's own, so small text stays easy to read (slate-400 and up pass contrast on white).
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: {
          50: '#f6f7fb', 100: '#eceef6', 200: '#dde0ed', 300: '#c3c8dc', 400: '#6b7290', 500: '#586080',
          600: '#444b69', 700: '#333954', 800: '#232842', 900: '#151a36', 950: '#0d1228',
        },
        brand: { DEFAULT: 'rgb(var(--brand) / <alpha-value>)', dark: 'rgb(var(--brand-dark) / <alpha-value>)', soft: 'rgb(var(--brand-soft) / <alpha-value>)' },
        leaf: { DEFAULT: 'rgb(var(--leaf) / <alpha-value>)', dark: 'rgb(var(--leaf-dark) / <alpha-value>)', soft: 'rgb(var(--leaf-soft) / <alpha-value>)' },
      },
    },
  },
  plugins: [],
};
export default config;
