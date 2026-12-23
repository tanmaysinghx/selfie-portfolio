// Colours live in src/styles.scss so themes can swap them; color-mix keeps `/opacity` modifiers working.
const themed = name => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts,scss}"
  ],
  theme: {
    extend: {
      colors: {
        bg: themed('bg'),
        'bg-2': themed('bg-2'),
        fg: themed('fg'),
        muted: themed('muted'),
        'muted-2': themed('muted-2'),
        hair: themed('hair'),
        'hair-2': themed('hair-2'),
        accent: themed('accent'),
        'accent-ink': themed('accent-ink'),
        'accent-wash': 'var(--accent-wash)',
        'surface-page': themed('surface-page'),
        'surface-alt': themed('surface-alt')
      },
      fontFamily: {
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['Geist', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"Geist Mono"', 'monospace']
      }
    }
  },
  plugins: []
};
