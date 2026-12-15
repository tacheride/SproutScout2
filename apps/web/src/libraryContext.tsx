import { createContext } from 'react';
export const ZoneContext = createContext<{ zone: string; setZone: (value: string) => void }>({
  zone: '',
  setZone: () => undefined,
});
export function Attribution() {
  return (
    <p>
      Adapted from <a href="https://plants.windrivergreens.com">Wind River Greens</a> and{' '}
      <a href="https://gardentrack.app/data/plant-database/">GardenTrack 2026.07</a> (
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). Families from{' '}
      <a href="https://hosted-datasets.gbif.org/datasets/usda.zip">USDA PLANTS</a> (CC0) and{' '}
      <a href="https://powo.science.kew.org/cite-us">Kew WCVP</a> (
      <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>).
    </p>
  );
}
