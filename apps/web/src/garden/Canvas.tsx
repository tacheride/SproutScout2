import { memo, useId, useMemo, type KeyboardEvent, type MouseEvent } from 'react';
import type { Area } from '@sproutscout/shared';
import type { Point } from '@sproutscout/core';
import { sunlight } from './AreaForm.js';
import { iconFor, shapeOf, type Layers, type Marker } from './scene.js';
import { dimensions } from './Yard.js';

interface CanvasProps {
  area: Area;
  markers: Marker[];
  layers: Layers;
  metric: boolean;
  scale: number;
  selected: string | null;
  reticle: { point: Point; radius: number; label: string; valid: boolean } | null;
  preview: { point: Point; valid: boolean; round?: number }[];
  region: Point[];
  onSelect: (id: string) => void;
}

const coordinates = (points: readonly Point[]) => points.map(({ x, y }) => `${x},${y}`).join(' ');

const artNames: Record<string, string> = {
  '🍅': 'tomato',
  '🌶️': 'pepper',
  '🥕': 'carrot',
  '🍓': 'berry',
  '🥬': 'greens',
  '🎃': 'squash',
  '🌼': 'flower',
  '🌿': 'herb',
};

const status = {
  Crowded: { symbol: '▲', color: '#ffe29c' },
  Antagonist: { symbol: '×', color: '#ffc0ae' },
  Outside: { symbol: '↗', color: '#ffd4ac' },
  Good: { symbol: '✓', color: '#c4edac' },
  Unknown: { symbol: '?', color: '#e3e0d5' },
};

const PlantArt = memo(function PlantArt({ id }: { id: string }) {
  return (
    <>
      <symbol id={`${id}-tomato`} viewBox="-12 -12 24 24">
        <path d="M0-4C-9-9-12 0-8 6C-4 12 3 11 8 6C13 0 9-9 0-4Z" fill="#e66b46" />
        <path d="M4-2C8-1 9 4 4 8" stroke="#a7342a" strokeWidth="2" fill="none" />
        <path d="M-6-2Q-9 1-6 5" stroke="#ffb580" strokeLinecap="round" fill="none" />
        <path d="M0-5 1-9 3-10 2-5 7-5 3-3 5 0 0-2-3 0-2-3-6-4Z" fill="#9fc968" />
      </symbol>
      <symbol id={`${id}-pepper`} viewBox="-12 -12 24 24">
        <path d="M5-7C13-5 7 8-10 10C-3 7-3 2-1-3Q1-7 5-7Z" fill="#ed6746" />
        <path d="M5-3Q5 2-1 6" stroke="#ffac6c" strokeLinecap="round" fill="none" />
        <path d="M2-6Q5-7 4-10" stroke="#9ec65f" strokeWidth="2.5" fill="none" />
      </symbol>
      <symbol id={`${id}-carrot`} viewBox="-12 -12 24 24">
        <path d="M4-5C1-7-7-1-10 10C-1 7 8 1 6-3Z" fill="#f5a54e" />
        <path d="M-4 2-2 4M0-2 2 0" stroke="#a95836" strokeLinecap="round" />
        <path d="M5-4Q3-8 6-10M5-4Q8-10 10-9M5-4 11-6" stroke="#abcb64" strokeWidth="2" />
      </symbol>
      <symbol id={`${id}-berry`} viewBox="-12 -12 24 24">
        <path d="M0-5Q-10-9-10-1C-9 5-3 11 0 10C4 9 10 3 10-1Q10-8 0-5Z" fill="#ed7770" />
        <path d="M0-6 3-10 4-8 8-7 4-5 5-3 0-4-5-3-4-6-8-7Z" fill="#a5cc73" />
        <path d="M-6 0v1m3 2v1m3 2v1m0-7v1m4 1v1m2-4v1" stroke="#ffe6b8" strokeLinecap="round" />
      </symbol>
      <symbol id={`${id}-greens`} viewBox="-12 -12 24 24">
        <path d="M0 10Q-10 8-10-2Q-9-8-4-7Q0-13 5-7Q11-7 10 1Q9 8 0 10Z" fill="#9fc85e" />
        <path d="M0 9Q-5 6-5-1Q-3-6 1-7Q6-3 5 3Q4 7 0 9Z" fill="#dbe88b" />
        <path d="M0 9 0-4M0 7Q-7 3-8-2M0 7Q6 4 8-2" stroke="#587843" fill="none" />
      </symbol>
      <symbol id={`${id}-squash`} viewBox="-12 -12 24 24">
        <path d="M0-5Q-11-7-11 2Q-11 10 0 9Q12 10 11 1Q10-7 0-5Z" fill="#ed9850" />
        <ellipse cy="2" rx="5.4" ry="7" fill="#ffc06a" />
        <path d="M0-4Q0-8 3-9" stroke="#94aa5d" strokeWidth="2.5" fill="none" />
      </symbol>
      <symbol id={`${id}-flower`} viewBox="-12 -12 24 24">
        <path
          d="M-2-4C-7-14-12-7-6-2C-16-3-13 6-5 4C-9 12-1 14 0 6C3 14 11 9 6 3C15 3 14-6 5-3C10-11 2-13-2-4Z"
          fill="#f6cf82"
        />
        <circle r="4" fill="#aa6a42" />
        <circle cx="-1" cy="-1" r="1.1" fill="#f5e2a3" />
      </symbol>
      <symbol id={`${id}-herb`} viewBox="-12 -12 24 24">
        <path d="M0 7Q-12 7-11-2Q-4-5 0 7Z" fill="#9fbd79" />
        <path d="M0 7Q0-3 10-2Q13 7 0 7Z" fill="#6cac71" />
        <path d="M0 6Q-7-1-1-11Q7-8 0 6Z" fill="#bbe38e" />
        <path d="M-7 0 0 7 7 1M0 10 0-7" stroke="#416b4e" fill="none" />
      </symbol>
    </>
  );
});

const Surface = memo(function Surface({ area, id }: { area: Area; id: string }) {
  const { w, h } = dimensions(area);
  const shape = shapeOf(area);
  const frame = Math.min(5, Math.min(w, h) / 9);
  const material = {
    bed: ['#d29a63', '#8a5035', '#483023'],
    pot: ['#dc9a7e', '#925848', '#483023'],
    path: ['#8d9a83', '#536557', '#4e5447'],
    structure: ['#d3a582', '#8b5d43', '#514439'],
    tree: ['#9fba7b', '#5e794d', '#354933'],
  }[area.kind];
  const [edgeLight, edgeDark, soil] = material;
  const outline = `#${id}-outline`;
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        {shape.type === 'rect' && <rect id={`${id}-outline`} width={w} height={h} rx={frame / 3} />}
        {shape.type === 'circle' && <circle id={`${id}-outline`} cx={w / 2} cy={h / 2} r={w / 2} />}
        {shape.type === 'polygon' && (
          <polygon id={`${id}-outline`} points={coordinates(shape.points)} />
        )}
        <clipPath id={`${id}-clip`}>
          <use href={outline} />
        </clipPath>
        <linearGradient id={`${id}-edge`} x1="0%" x2="75%" y1="0%" y2="100%">
          <stop stopColor={edgeLight} />
          <stop offset="1" stopColor={edgeDark} />
        </linearGradient>
        <pattern id={`${id}-grain`} width="51" height="48" patternUnits="userSpaceOnUse">
          <path
            d="M0 7Q25 9 51 7m-51 25q25-4 51 0M11 12q10-3 19 0M3 39q14 1 31-2"
            stroke="#3e2419"
            strokeOpacity=".26"
            strokeWidth=".6"
            fill="none"
          />
          <path
            d="M0 9Q25 11 51 9m-51 25q25-4 51 0M8 24q12-3 22-1"
            stroke="#fff1c4"
            strokeOpacity=".28"
            strokeWidth=".55"
            fill="none"
          />
        </pattern>
        <pattern id={`${id}-soil`} width="26" height="22" patternUnits="userSpaceOnUse">
          <rect width="26" height="22" fill={soil} />
          <path
            d="M2 6l2-1m12 1 2 1m-8 8 2-1m10 4 1-1M4 20h.1M21 10h.2"
            stroke="#c09771"
            strokeOpacity=".32"
            strokeWidth=".8"
            strokeLinecap="round"
          />
          <path
            d="M8 3l2 .8m14-2-2 .9M1 12l2 1m12 6 2 1m1-9h.5"
            stroke="#141d15"
            strokeOpacity=".54"
            strokeWidth="1"
            strokeLinecap="round"
          />
        </pattern>
        <linearGradient id={`${id}-soil-light`} x2="1" y2="1">
          <stop stopColor="#ffe2a6" stopOpacity=".13" />
          <stop offset="1" stopColor="#1d1009" stopOpacity=".18" />
        </linearGradient>
      </defs>
      <g strokeLinejoin="round">
        <use
          href={outline}
          y={frame * 1.3}
          fill="#14271d"
          stroke="#14271d"
          strokeWidth={frame * 2.5}
          opacity=".52"
        />
        <use
          href={outline}
          y={frame * 0.6}
          fill={edgeDark}
          stroke={edgeDark}
          strokeWidth={frame * 2.25}
        />
        <use href={outline} fill="none" stroke="#312418" strokeWidth={frame * 2.2} />
        <use href={outline} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={frame * 1.95} />
        {(area.kind === 'bed' || area.kind === 'structure') && (
          <use href={outline} fill="none" stroke={`url(#${id}-grain)`} strokeWidth={frame * 1.95} />
        )}
        <use href={outline} fill={`url(#${id}-soil)`} />
        <use
          href={outline}
          fill={`url(#${id}-soil-light)`}
          stroke="#30231a"
          strokeWidth={frame * 0.35}
        />
      </g>
    </g>
  );
});

const Grid = memo(function Grid({
  id,
  w,
  h,
  metric,
  cmPerPixel,
}: {
  id: string;
  w: number;
  h: number;
  metric: boolean;
  cmPerPixel: number;
}) {
  const major = metric ? 30 : 30.48;
  const minor = major / 2;
  const step = Math.max(1, Math.ceil((38 * cmPerPixel) / major)) * major;
  const textSize = Math.min(10 * cmPerPixel, Math.min(w, h) / 6);
  const ticks = (size: number) =>
    Array.from({ length: Math.floor(size / step) }, (_, i) => (i + 1) * step);
  const label = (cm: number) => (metric ? `${Math.round(cm)} cm` : `${Math.round(cm / major)}′`);
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <pattern id={`${id}-grid`} width={major} height={major} patternUnits="userSpaceOnUse">
          <path
            d={`M${minor} 0v${major}M0 ${minor}h${major}`}
            stroke="#ffebca"
            strokeOpacity=".16"
            strokeWidth=".35"
          />
          <path
            d={`M0 0h${major}M0 0v${major}`}
            stroke="#ffe3b1"
            strokeOpacity=".42"
            strokeWidth=".85"
          />
        </pattern>
      </defs>
      <rect width={w} height={h} fill={`url(#${id}-grid)`} clipPath={`url(#${id}-clip)`} />
      <g
        fill="#f7e8ce"
        stroke="#24372a"
        strokeWidth={textSize * 0.26}
        paintOrder="stroke"
        fontSize={textSize}
        fontWeight="650"
        textAnchor="middle"
      >
        {ticks(w).map((x) => (
          <text key={x} x={x} y={-textSize * 0.62}>
            {label(x)}
          </text>
        ))}
        {ticks(h).map((y) => (
          <text key={y} transform={`translate(${-textSize * 0.62} ${y}) rotate(-90)`}>
            {label(y)}
          </text>
        ))}
      </g>
    </g>
  );
});

const Overlays = memo(function Overlays({
  id,
  area,
  markers,
  sun,
  companions,
}: {
  id: string;
  area: Area;
  markers: Marker[];
  sun: boolean;
  companions: boolean;
}) {
  const { w, h } = dimensions(area);
  const sunColor = {
    full: '#ffe28e',
    part_sun: '#f7dbab',
    part_shade: '#d0d6f5',
    shade: '#a5b7e0',
    unknown: '#eee5d7',
  }[area.sun];
  return (
    <g pointerEvents="none" clipPath={`url(#${id}-clip)`}>
      {sun && (
        <g role="img" aria-label={`Sun exposure: ${sunlight[area.sun]}`}>
          <defs>
            <pattern
              id={`${id}-sun`}
              width="9"
              height="9"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(32)"
            >
              <path d="M2 0v9" stroke={sunColor} strokeOpacity=".36" strokeWidth="2" />
            </pattern>
          </defs>
          <rect width={w} height={h} fill={sunColor} opacity=".13" />
          <rect width={w} height={h} fill={`url(#${id}-sun)`} />
        </g>
      )}
      {companions && (
        <g
          aria-hidden="true"
          fill="#9bdc77"
          fillOpacity=".19"
          stroke="#d4f3a2"
          strokeOpacity=".67"
          strokeWidth=".8"
          strokeDasharray=".8 2.4"
          strokeLinecap="round"
        >
          {markers
            .filter((marker) => marker.friend && !marker.ghost)
            .map(({ row, point, radius }) => (
              <circle key={row.id} cx={point.x} cy={point.y} r={radius * 1.13} />
            ))}
        </g>
      )}
    </g>
  );
});

const Spacing = memo(function Spacing({ markers }: { markers: Marker[] }) {
  return (
    <g aria-hidden="true" pointerEvents="none" fill="none" strokeWidth="1" strokeDasharray="4 3">
      {markers.map(({ row, point, radius, ghost, dormant, conflict }) => (
        <circle
          key={row.id}
          cx={point.x}
          cy={point.y}
          r={radius}
          vectorEffect="non-scaling-stroke"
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

const Plants = memo(function Plants({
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
  onSelect: CanvasProps['onSelect'];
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
        [data-plant]:focus-visible .bed-plant-token { stroke: #fff4c8; stroke-width: 3; opacity: 1; }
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
        const kind = artNames[iconFor(plant)] ?? 'herb';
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
              strokeWidth={active ? 2.5 : 1.2}
              strokeDasharray={ghost ? '3 2' : undefined}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            <use
              href={`#${id}-${kind}`}
              x={-size * 0.76}
              y={-size * 0.76}
              width={size * 1.52}
              height={size * 1.52}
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
            {labels && (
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

const Badges = memo(function Badges({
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

const Placement = memo(function Placement({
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
            {reticle.valid ? '✓' : '×'} {reticle.label}
          </text>
        </g>
      )}
    </g>
  );
});

export const Canvas = memo(function Canvas({
  area,
  markers,
  layers,
  metric,
  scale,
  selected,
  reticle,
  preview,
  region,
  onSelect,
}: CanvasProps) {
  const id = useId();
  const { w, h } = dimensions(area);
  const cmPerPixel = scale > 0 ? 1 / scale : 1;
  const visible = useMemo(
    () => (layers.ghost ? markers : markers.filter((marker) => !marker.ghost)),
    [markers, layers.ghost],
  );
  return (
    <>
      <defs>
        <PlantArt id={id} />
      </defs>
      <Surface area={area} id={id} />
      <Grid id={id} w={w} h={h} metric={metric} cmPerPixel={cmPerPixel} />
      {(layers.sun || layers.companions) && (
        <Overlays
          id={id}
          area={area}
          markers={visible}
          sun={layers.sun}
          companions={layers.companions}
        />
      )}
      {layers.spacing && <Spacing markers={visible} />}
      <Plants
        id={id}
        markers={visible}
        selected={selected}
        labels={layers.labels}
        companions={layers.companions}
        cmPerPixel={cmPerPixel}
        onSelect={onSelect}
      />
      <Badges markers={visible} selected={selected} cmPerPixel={cmPerPixel} w={w} />
      {(reticle || preview.length > 0 || region.length > 0) && (
        <Placement reticle={reticle} preview={preview} region={region} cmPerPixel={cmPerPixel} />
      )}
    </>
  );
});
