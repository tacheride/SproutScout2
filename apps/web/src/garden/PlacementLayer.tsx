import { memo, useMemo } from 'react';
import type { Point } from '@sproutscout/core';
import { coordinates } from './BedSurface.js';
import type { CanvasProps } from './Canvas.js';

export const Placement = memo(function Placement({
  reticle,
  preview,
  region,
  cmPerPixel,
}: Pick<CanvasProps, 'reticle' | 'preview' | 'region'> & { cmPerPixel: number }) {
  const valid = '#c3f6a5';
  const blocked = '#ffc3ad';
  const size = 4 * cmPerPixel;
  const candidates = useMemo(() => {
    const accepted: string[] = [];
    const rejected: string[] = [];
    const spots = new Map<string, { point: Point; rounds: number[] }>();
    for (const { point, round } of preview) {
      if (!round) continue;
      const key = point.x + ',' + point.y;
      const spot = spots.get(key) ?? { point, rounds: [] };
      spot.rounds.push(round);
      spots.set(key, spot);
    }
    for (const {
      point: { x, y },
      valid,
    } of preview) {
      if (valid) accepted.push(`M${x - size} ${y}h${size * 2}M${x} ${y - size}v${size * 2}`);
      else
        rejected.push(
          `M${x - size} ${y - size}l${size * 2} ${size * 2}m0 ${-size * 2}l${-size * 2} ${size * 2}`,
        );
    }
    return {
      spots: [...spots.values()],
      accepted: accepted.join(' '),
      rejected: rejected.join(' '),
      count: accepted.length,
    };
  }, [preview, size]);
  return (
    <g pointerEvents="none">
      <g
        role="img"
        aria-label={`${preview[0]?.round ? 'Succession' : 'Fill'} preview: ${candidates.count} available, ${preview.length - candidates.count} blocked`}
        visibility={region.length || preview.length ? 'visible' : 'hidden'}
      >
        <g stroke="#f2dcb1" strokeWidth="1.5" strokeDasharray="4 4">
          {region.length > 2 ? (
            <polygon
              points={coordinates(region)}
              fill="#efdcb7"
              fillOpacity=".18"
              vectorEffect="non-scaling-stroke"
            />
          ) : region.length === 2 ? (
            <polyline points={coordinates(region)} fill="none" vectorEffect="non-scaling-stroke" />
          ) : (
            region[0] && <circle cx={region[0].x} cy={region[0].y} r={size} fill="#f2dcb1" />
          )}
        </g>
        <path
          d={candidates.accepted}
          stroke={valid}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={candidates.rejected}
          stroke={blocked}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      {candidates.spots.map(({ point, rounds }) => (
        <g key={rounds[0]} transform={'translate(' + point.x + ' ' + point.y + ')'}>
          <title>Rounds {rounds.join(', ')}</title>
          <circle r={10 * cmPerPixel} fill="#94ebbc" stroke="#143629" strokeWidth={cmPerPixel} />
          <text
            textAnchor="middle"
            dy=".35em"
            fontWeight="bold"
            fontSize={12 * cmPerPixel}
            fill="#143629"
          >
            {rounds.length === 1 ? rounds[0] : rounds.length + '×'}
          </text>
        </g>
      ))}
      {reticle && (
        <g
          transform={`translate(${reticle.point.x} ${reticle.point.y})`}
          role="img"
          aria-label={`${reticle.valid ? 'Available' : 'Blocked'}, ${reticle.label}`}
        >
          <circle
            r={reticle.radius}
            fill={reticle.valid ? valid : blocked}
            fillOpacity=".13"
            stroke={reticle.valid ? valid : blocked}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeDasharray={reticle.valid ? undefined : '5 3'}
          />
          <path
            d={`M${-size * 2} 0h${size * 4}M0 ${-size * 2}v${size * 4}`}
            stroke="#251e18"
            strokeWidth="4"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={`M${-size * 2} 0h${size * 4}M0 ${-size * 2}v${size * 4}`}
            stroke={reticle.valid ? valid : blocked}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <text
            y={-Math.max(size * 3, reticle.radius + size)}
            fill={reticle.valid ? valid : blocked}
            stroke="#251e18"
            strokeWidth={4 * cmPerPixel}
            paintOrder="stroke"
            fontSize={11 * cmPerPixel}
            textAnchor="middle"
            fontWeight="750"
          >
            {reticle.label}
          </text>
        </g>
      )}
    </g>
  );
});
