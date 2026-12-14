import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: { vinrent: '#DC2626', ink: '#111827' },
      fontFamily: { sans: ['Be Vietnam Pro', 'sans-serif'] },
    },
  },
  plugins: [],
};

export default config;
