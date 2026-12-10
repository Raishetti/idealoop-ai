import type { Config } from 'tailwindcss';

/** Tokens come from src/styles/tokens.css (design-system §11), so mockups and the app share one source. */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: v('ink'), muted: v('ink-muted') },
        canvas: v('canvas'),
        surface: v('surface'),
        line: { DEFAULT: v('line'), strong: v('line-strong') },
        pine: { DEFAULT: v('pine'), dark: v('pine-dark'), tint: v('pine-tint') },
        marigold: { DEFAULT: v('marigold'), ink: v('marigold-ink'), tint: v('marigold-tint') },
        success: { DEFAULT: v('success'), tint: v('success-tint') },
        warning: { DEFAULT: v('warning'), tint: v('warning-tint') },
        danger: { DEFAULT: v('danger'), tint: v('danger-tint') },
        info: { DEFAULT: v('info'), tint: v('info-tint') },
      },
      fontFamily: { sans: ['"Public Sans"', 'system-ui', 'sans-serif'] },
      fontSize: {
        micro: ['12px', '16px'], small: ['13px', '18px'], ui: ['14px', '20px'], body: ['15px', '24px'],
        h3: ['16px', '24px'], h2: ['19px', '26px'], h1: ['24px', '32px'], display: ['32px', '40px'], score: ['40px', '44px'],
      },
      borderRadius: { control: '6px', panel: '8px', modal: '12px' },
      boxShadow: { pop: '0 6px 24px rgba(27,36,48,.14)', modal: '0 16px 48px rgba(27,36,48,.22)' },
      maxWidth: { content: '1360px', read: '72ch' },
      transitionTimingFunction: { loop: 'cubic-bezier(.2,.8,.2,1)' },
    },
  },
  plugins: [],
} satisfies Config;
