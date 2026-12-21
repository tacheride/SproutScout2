import { blockArt, extent, memberships } from './blockGeometry.js';
import { memo, useId, useMemo } from 'react';
import type { Area } from '@sproutscout/shared';
import type { Point } from '@sproutscout/core';
import { PlantSymbols, plantKind } from '../PlantArt.js';
import { iconFor, type Layers, type Marker } from './scene.js';
import { dimensions } from './landscape.js';
import { Surface, Grid, Overlays } from './BedSurface.js';
import { Plants, Spacing, Badges } from './PlantLayers.js';
import { Placement } from './PlacementLayer.js';

export interface CanvasProps {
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
  const members = useMemo(() => memberships(area), [area]);
  const visible = useMemo(
    () => markers.filter((m) => !m.ghost || (layers.ghost && !members.has(m.row.id))),
    [markers, layers.ghost, members],
  );
  return (
    <>
      <defs>
        <PlantSymbols id={id} compact={visible.length >= 60 && cmPerPixel > 1.5} />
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
      {area.blocks && area.shape === 'rect' && (
        <g pointerEvents="none" clipPath={'url(#' + id + '-clip)'}>
          {area.blocks.widths.slice(1).map((_, index) => {
            const { horizontal, end } = extent(area, index);
            return (
              <path
                key={index}
                d={horizontal ? 'M' + end + ' 0V' + h : 'M0 ' + end + 'H' + w}
                stroke="#f1dbba"
                strokeWidth={2 * cmPerPixel}
                strokeDasharray="5 3"
              />
            );
          })}
          {visible.map((m) => {
            const member = members.get(m.row.id);
            if (!member) return null;
            const kind = plantKind(
              m.plant.commonName + ' ' + m.plant.botanicalName + ' ' + iconFor(m.plant),
            );
            return (
              <g key={m.row.id}>
                {blockArt(area, member.index, m.row.quantity).map(({ x, y, size }, i) =>
                  Math.hypot(x - m.point.x, y - m.point.y) < size / 2 ? null : (
                    <use
                      key={i}
                      href={'#' + id + '-' + kind}
                      x={x - size / 2}
                      y={y - size / 2}
                      width={size}
                      height={size}
                      opacity=".85"
                    />
                  ),
                )}
              </g>
            );
          })}
        </g>
      )}
      {layers.spacing && <Spacing markers={visible} cmPerPixel={cmPerPixel} />}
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
