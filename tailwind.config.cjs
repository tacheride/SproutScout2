const path = require('node:path');

module.exports = {
  content: [
    path.join(__dirname, 'apps/web/src/**/*.{ts,tsx}'),
    path.join(__dirname, 'packages/ui/src/**/*.{ts,tsx}'),
  ],
  presets: [require('./packages/ui/tailwind.preset.cjs')],
};
