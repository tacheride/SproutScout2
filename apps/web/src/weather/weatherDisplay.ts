import { cToF } from '@sproutscout/core';
import type { Garden } from '@sproutscout/shared';

export type WeatherProps = {
  garden: Garden;
  metric: boolean;
  settings?: boolean;
  summary?: boolean;
};
export const display = (c: number, metric: boolean) => Number((metric ? c : cToF(c)).toFixed(1));
export const temperature = (c: number, metric: boolean) =>
  display(c, metric) + (metric ? ' °C' : ' °F');
export const dayLabel = (day: string) =>
  new Date(day).toLocaleDateString('en', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
