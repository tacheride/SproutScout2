import { dimensions } from './landscape.js';
import { MoveRight, MoveLeft, MoveUp, MoveDown } from 'lucide-react';
import type { Area } from '@sproutscout/shared';
import { formatLength } from '@sproutscout/core';
import { sunlight } from './AreaForm.js';

export function describe(a: Area, metric: boolean) {
  const { w, h } = dimensions(a);
  const fmt = (v: number) =>
    metric ? +v.toFixed(1) + ' cm' : formatLength(v).replace(' ft 0 in', ' ft');
  const style =
    a.kind === 'bed' ? (a.bedType === 'ground' ? 'Ground bed · ' : 'Raised bed · ') : '';
  return (
    style +
    (a.shape === 'circle' ? 'Ø ' + fmt(w) : fmt(w) + ' × ' + fmt(h)) +
    (a.sun === 'unknown' ? '' : ' · ' + sunlight[a.sun])
  );
}
export function Arrows({ move }: { move: (dx: number, dy: number) => void }) {
  return (
    <div className="row">
      {(
        [
          [MoveLeft, 'left', -1, 0],
          [MoveUp, 'up', 0, -1],
          [MoveDown, 'down', 0, 1],
          [MoveRight, 'right', 1, 0],
        ] as const
      ).map(([Icon, label, x, y]) => (
        <button
          className="icon"
          key={label}
          aria-label={'Move ' + label}
          onClick={() => move(x, y)}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}
