import type { Area, Planting } from '@sproutscout/shared';
import type { AreaShape, Point } from '@sproutscout/core';
import type { CatalogPlant } from '../catalog-client.js';
export interface Marker {
  row: Planting;
  plant: CatalogPlant;
  point: Point;
  radius: number;
  ghost: boolean;
  dormant: boolean;
  conflict: 'Crowded' | 'Antagonist' | 'Outside' | 'Good' | 'Unknown';
  friend: boolean;
  hints: string[];
}
export function shapeOf(a: Area): AreaShape {
  if (a.shape === 'circle') return { type: 'circle', diameterCm: a.diameterCm! };
  if (a.shape === 'polygon') return { type: 'polygon', points: a.pointsCm! };
  return { type: 'rect', widthCm: a.widthCm!, heightCm: a.heightCm! };
}
export function iconFor(plant: CatalogPlant) {
  const name = (plant.commonName + ' ' + plant.botanicalName).toLowerCase();
  if (/tomato|lycopersicum/.test(name)) return '🍅';
  if (/pepper|capsicum/.test(name)) return '🌶️';
  if (/carrot/.test(name)) return '🥕';
  if (/berry/.test(name)) return '🍓';
  if (/lettuce|spinach|kale/.test(name)) return '🥬';
  if (/squash|pumpkin/.test(name)) return '🎃';
  return plant.category === 'flower' ? '🌼' : '🌿';
}
export const defaultLayers = {
  labels: true,
  spacing: true,
  ghost: true,
  sun: false,
  companions: false,
};
export type Layers = typeof defaultLayers;
