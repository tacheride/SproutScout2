/** Shared SproutScout design tokens for Tailwind consumers. */
module.exports = {
  theme: {
    extend: {
      colors: {
        garden: {
          bg: 'var(--g-bg)',
          surface: 'var(--g-surface)',
          raised: 'var(--g-raised)',
          border: 'var(--g-border)',
          text: 'var(--g-text)',
          muted: 'var(--g-muted)',
          accent: 'var(--g-accent)',
          warning: 'var(--g-warn)',
          danger: 'var(--g-danger)',
        },
      },
      borderRadius: { garden: '18px', 'garden-card': '12px' },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      spacing: { 4.5: '18px', 13: '52px', 18: '72px' },
      transitionDuration: { garden: '180ms' },
    },
  },
};
