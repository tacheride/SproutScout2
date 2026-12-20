import type { Sun } from '@sproutscout/shared';
export function sunMismatch(need: Sun, exposure: Sun): boolean {
  return need !== 'unknown' && exposure !== 'unknown' && need !== exposure;
}
