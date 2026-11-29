import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        alabaster: '#FAF8F5',
        stonewell: '#F2EFE9',
        hairline: '#E6E1D8',
        espresso: '#191816',
        slatewarm: '#5C5852',
        terracotta: {
          DEFAULT: '#B54A28',
          hover: '#993C1E',
          soft: '#F7EAE4',
        },
        forest: {
          DEFAULT: '#1E4D3B',
          soft: '#E7F1EC',
        },
        ochre: {
          DEFAULT: '#A66D1B',
          soft: '#FBF2E1',
        },
      },
      fontFamily: {
        serif: ['var(--font-newsreader)', 'Georgia', 'serif'],
        sans: ['var(--font-jakarta)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
