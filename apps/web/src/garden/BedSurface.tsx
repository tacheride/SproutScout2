import { memo } from 'react';
import type { Area } from '@sproutscout/shared';
import type { Point } from '@sproutscout/core';
import { sunlight } from './AreaForm.js';
import { shapeOf, type Marker } from './scene.js';
import { dimensions } from './landscape.js';

export const coordinates = (points: readonly Point[]) =>
  points.map(({ x, y }) => `${x},${y}`).join(' ');

export const Surface = memo(function Surface({ area, id }: { area: Area; id: string }) {
  const { w, h } = dimensions(area);
  const shape = shapeOf(area);
  const ground = area.kind === 'bed' && area.bedType === 'ground';
  const frame = ground ? 0 : Math.min(5, Math.min(w, h) / 9);
  const material = {
    bed: ['#d29a63', '#8a5035', ground ? '#60432d' : '#483023'],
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

export const Grid = memo(function Grid({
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

export const Overlays = memo(function Overlays({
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
