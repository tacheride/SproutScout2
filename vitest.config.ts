import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    exclude: ['tests/e2e/**', '**/node_modules/**', '**/dist/**'],
    coverage: {
      include: [
        'packages/core/src/units.ts',
        'packages/core/src/geometry.ts',
        'packages/core/src/tasks.ts',
        'packages/core/src/recurrence.ts',
        'packages/core/src/calendar.ts',
        'packages/core/src/ical.ts',
      ],
      provider: 'v8',
      thresholds: {
        lines: 95,
        'packages/core/src/tasks.ts': { lines: 95 },
        'packages/core/src/recurrence.ts': { lines: 95 },
      },
    },
  },
});
