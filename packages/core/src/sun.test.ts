import { test, expect } from 'vitest';
import { sunSchema } from '@sproutscout/shared';
import { sunMismatch } from './sun.js';
for (const need of sunSchema.options) {
  for (const exposure of sunSchema.options) {
    test(need + ' in ' + exposure, () => {
      const compatible = need === exposure || [need, exposure].includes('unknown');
      expect(sunMismatch(need, exposure)).toBe(!compatible);
    });
  }
}
