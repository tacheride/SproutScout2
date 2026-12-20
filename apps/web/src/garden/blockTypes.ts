import type { Area, Garden } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import type { Schedule } from './dates.js';

export type BlockTemplate = {
  id: string;
  name: string;
  minWidthCm: number;
  note: string;
  crops: string[];
};
export type BlockRound = { plant: CatalogPlant; plan: Schedule; harvest: string; end: string };
export type Sequence = { rounds: BlockRound[]; errors: string[]; warnings: string[] };
export type PreviewRound = BlockRound & {
  quantity: number;
  tasks: { title: string; date: string }[];
};
export type BlockPreview = {
  template: BlockTemplate;
  shift: number;
  rounds: PreviewRound[];
  errors: string[];
  warnings: string[];
};
export interface BlockViewProps {
  initialIndex?: number;
  area: Area;
  metric: boolean;
  garden: Garden;
  year: number;
  onYear: (year: number) => void;
  widths: number[];
  layouts: number[][];
  lengthCm: number;
  depthCm: number;
  assigned: (BlockPreview | null)[];
  choices: (index: number, shift: number) => BlockPreview[];
  onLayout: (widths: number[]) => Promise<boolean>;
  onApply: (index: number, preview: BlockPreview | null) => Promise<boolean>;
  locked: boolean;
  busy: boolean;
  error: string;
}
