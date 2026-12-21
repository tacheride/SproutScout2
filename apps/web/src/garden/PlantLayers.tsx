import { memo, type KeyboardEvent, type MouseEvent } from 'react';
import { plantKind } from '../PlantArt.js';
import { iconFor, type Marker } from './scene.js';

const status = {
  Crowded: { symbol: '▲', color: '#ffe29c' },
  Antagonist: { symbol: '×', color: '#ffc0ae' },
  Outside: { symbol: '↗', color: '#ffd4ac' },
  Good: { symbol: '✓', color: '#c4edac' },
  Unknown: { symbol: '?', color: '#e3e0d5' },
};

// Convert screen pixels once per zoom so a pan can reuse the same painted strokes.
export const Spacing = memo(function Spacing({
  markers,
  cmPerPixel,
}: {
  markers: Marker[];
  cmPerPixel: number;
}) {
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      fill="none"
      strokeWidth={cmPerPixel}
      strokeDasharray={[4 * cmPerPixel, 3 * cmPerPixel].join(' ')}
    >
      {markers.map(({ row, point, radius, ghost, dormant, conflict }) => (
        <circle
          key={row.id}
          cx={point.x}
          cy={point.y}
          r={radius}
          stroke={status[conflict].color}
          opacity={ghost ? 0.28 : dormant ? 0.52 : 0.76}
        />
      ))}
    </g>
  );
});

function markerRadius(radius: number, cmPerPixel: number) {
  return Math.min(18 * cmPerPixel, Math.max(9 * cmPerPixel, radius * 0.59));
}

export const Plants = memo(function Plants({
  id,
  markers,
  selected,
  labels,
  companions,
  cmPerPixel,
  onSelect,
}: {
  id: string;
  markers: Marker[];
  selected: string | null;
  labels: boolean;
  companions: boolean;
  cmPerPixel: number;
  onSelect: (id: string) => void;
}) {
  function activate(event: KeyboardEvent<SVGGElement> | MouseEvent<SVGGElement>) {
    const markerId = (event.target as Element).closest('[data-plant]')?.getAttribute('data-plant');
    if (!markerId) return;
    if ('key' in event ? event.key !== 'Enter' && event.key !== ' ' : event.detail !== 0) return;
    event.preventDefault();
    onSelect(markerId);
  }

  return (
    <g onKeyDown={activate} onClick={activate}>
      <style>{`
        [data-plant]:focus-visible { outline: none; }
        [data-plant]:focus-visible .bed-plant-token { stroke: #fff4c8; stroke-width: ${3 * cmPerPixel}; opacity: 1; }
      `}</style>
      {markers.map((marker) => {
        const { row, point, plant, radius, ghost, dormant, conflict, friend } = marker;
        const active = row.id === selected;
        const size = markerRadius(radius, cmPerPixel);
        const name = plant.commonName;
        const label = [
          name,
          ghost ? 'Inactive' : dormant ? 'Dormant' : '',
          conflict,
          ...marker.hints,
          friend && companions ? 'Companion nearby' : '',
        ]
          .filter(Boolean)
          .join(', ');
        const kind = plantKind(plant.commonName + ' ' + plant.botanicalName + ' ' + iconFor(plant));
        return (
          <g
            key={row.id}
            transform={`translate(${point.x} ${point.y})`}
            data-plant={row.id}
            tabIndex={0}
            role="button"
            aria-label={label}
            aria-pressed={active}
            style={{ cursor: 'pointer' }}
          >
            <circle r={22 * cmPerPixel} fill="transparent" />
            <circle
              className="bed-plant-token"
              r={size}
              fill={ghost ? '#3d3a32' : dormant ? '#505340' : '#263b28'}
              stroke={active ? '#fff4c8' : ghost ? '#b0a48a' : '#99b480'}
              strokeWidth={(active ? 2.5 : 1.2) * cmPerPixel}
              strokeDasharray={ghost ? [3 * cmPerPixel, 2 * cmPerPixel].join(' ') : undefined}
              pointerEvents="none"
            />
            <use
              href={`#${id}-${kind}`}
              x={-size * 0.95}
              y={-size * 0.95}
              width={size * 1.9}
              height={size * 1.9}
              opacity={ghost ? 0.42 : dormant ? 0.64 : 1}
              pointerEvents="none"
            />
            {marker.hints.length > 0 && (
              <g transform={`translate(${-size} ${-size})`} pointerEvents="none">
                <title>{marker.hints.join(' ')}</title>
                <circle r={7 * cmPerPixel} fill="#ffdc94" />
                <text
                  textAnchor="middle"
                  y={3.5 * cmPerPixel}
                  fill="#382509"
                  fontWeight="700"
                  fontSize={10 * cmPerPixel}
                >
                  ?
                </text>
              </g>
            )}
            {labels && (active || markers.length < 60 || radius / cmPerPixel >= 24) && (
              <text
                y={size + 9 * cmPerPixel}
                textAnchor="middle"
                fontSize={9 * cmPerPixel}
                fontWeight="650"
                fill={ghost || dormant ? '#e1d7c4' : '#fff3d8'}
                stroke="#241a15"
                strokeWidth={2.5 * cmPerPixel}
                paintOrder="stroke"
                pointerEvents="none"
                aria-hidden="true"
              >
                {name.length > 23 ? `${name.slice(0, 22)}…` : name}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

export const Badges = memo(function Badges({
  markers,
  selected,
  cmPerPixel,
  w,
}: {
  markers: Marker[];
  selected: string | null;
  cmPerPixel: number;
  w: number;
}) {
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      textAnchor="middle"
      dominantBaseline="central"
      fontWeight="850"
      stroke="#2c241b"
      paintOrder="stroke"
      strokeWidth={4 * cmPerPixel}
      fontSize={10 * cmPerPixel}
      strokeLinejoin="round"
    >
      {markers.map(({ row, point, radius, ghost, dormant, conflict }) => {
        const size = markerRadius(radius, cmPerPixel);
        const active = row.id === selected;
        const phase = ghost ? 'Inactive' : dormant ? 'Dormant' : '';
        const alignLeft = active && point.x > w / 2;
        return (
          <text
            key={row.id}
            x={point.x + (alignLeft ? -1 : 1) * size * 0.84}
            y={point.y - size * 0.82}
            fill={status[conflict].color}
            opacity={ghost && !active ? 0.75 : 1}
            textAnchor={active ? (alignLeft ? 'end' : 'start') : 'middle'}
          >
            {active
              ? [status[conflict].symbol, conflict, phase].filter(Boolean).join(' ')
              : phase === 'Dormant' && conflict === 'Good'
                ? '❄'
                : status[conflict].symbol}
          </text>
        );
      })}
    </g>
  );
});
