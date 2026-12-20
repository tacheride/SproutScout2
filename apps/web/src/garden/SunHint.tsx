import { sunMismatch } from '@sproutscout/core';
import { sunSchema, type Sun } from '@sproutscout/shared';
import { sunlight } from './AreaForm.js';
export function SunHint({ need: value, exposure }: { need: string; exposure: Sun }) {
  const need = sunSchema.safeParse(value).data ?? 'unknown';
  if (!sunMismatch(need, exposure)) return null;
  return (
    <small>
      ☀ Prefers {sunlight[need].toLowerCase()}. This area gets {sunlight[exposure].toLowerCase()}.
    </small>
  );
}
