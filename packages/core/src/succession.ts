import { isoDateSchema, type IsoDate, type Garden } from '@sproutscout/shared';
import { bounds, type AreaShape, type Point, type RegionPattern } from './geometry.js';
import { shiftCalendarDay } from './calendar.js';
import { overlaps } from './occupancy.js';
import {
  relationBetween,
  checkPlacement,
  type Facts,
  type Neighbor,
  type RelationIndex,
} from './placement.js';

type Frost = Pick<Garden, 'lastSpringFrost' | 'firstFallFrost'>;
export interface SuccessionInput extends Frost {
  plant: Facts & { frostTolerant: boolean | null; harvestWindowDays?: number };
  area: AreaShape;
  firstStart: string;
  intervalDays: number;
  rounds: number;
  pattern: RegionPattern;
  others: Neighbor[];
  relations: RelationIndex;
}
export interface Round {
  number: number;
  start: IsoDate;
  harvest: IsoDate;
  end: IsoDate;
  point: Point | null;
  flags: string[];
  reason: string | null;
}

function frostRisk(
  start: string,
  end: string,
  { lastSpringFrost: spring, firstFallFrost: fall }: Frost,
) {
  const year = Number(start.slice(0, 4));
  // A southern growing season can span New Year.
  const wraps = spring && fall && spring > fall;
  const base = wraps && start.slice(5) <= fall ? year - 1 : year;
  if (spring && start < base + '-' + spring) return 'Before last spring frost';
  if (fall && end > base + Number(!!wraps) + '-' + fall) return 'Past first fall frost';
  return null;
}

export function proposeSuccession(input: SuccessionInput): Round[] {
  const { plant, area, firstStart, intervalDays, rounds, pattern, relations } = input;
  if (
    !isoDateSchema.safeParse(firstStart).success ||
    !Number.isInteger(intervalDays) ||
    intervalDays < 1 ||
    !Number.isInteger(rounds) ||
    rounds < 1 ||
    rounds > 12
  )
    throw RangeError('Choose a valid start, positive interval and 1 to 12 rounds.');
  const { spacingCm, daysToMaturity, harvestWindowDays } = plant;
  if (!spacingCm || spacingCm < 0 || !daysToMaturity || daysToMaturity < 0)
    throw RangeError('Add spacing and days to maturity in plant care first.');
  if (harvestWindowDays != null && (!Number.isInteger(harvestWindowDays) || harvestWindowDays < 0))
    throw RangeError('Invalid harvest window.');
  const box = bounds(area),
    r = spacingCm / 2,
    step = 7.5;
  const candidates =
    Math.ceil((box.maxX - box.minX) / step) * Math.ceil((box.maxY - box.minY) / step);
  if (
    !Number.isFinite(candidates) ||
    candidates > 110000 ||
    candidates * (area.type === 'polygon' ? area.points.length : 1) > 2000000
  )
    throw RangeError('Choose a smaller area for succession planning.');
  const others = [...input.others];
  const result: Round[] = [];
  for (let i = 0; i < rounds; i++) {
    const start = shiftCalendarDay(firstStart, i * intervalDays);
    const harvest = shiftCalendarDay(start, Math.round(daysToMaturity));
    const end = shiftCalendarDay(harvest, harvestWindowDays ?? 14);
    if (!isoDateSchema.safeParse(end).success) throw RangeError('Choose earlier dates.');
    const flags: string[] = [];
    if (harvestWindowDays == null) flags.push('Assumed 14-day harvest');
    if (
      plant.frostTolerant === null ||
      (!plant.frostTolerant && (!input.lastSpringFrost || !input.firstFallFrost))
    )
      flags.push('Frost unverified');
    const round: Round = {
      number: i + 1,
      start: isoDateSchema.parse(start),
      harvest: isoDateSchema.parse(harvest),
      end: isoDateSchema.parse(end),
      point: null,
      flags,
      reason: plant.frostTolerant === false ? frostRisk(start, end, input) : null,
    };
    result.push(round);
    if (round.reason) continue;
    let score = -1,
      rotation = false,
      unknown = false;
    const reasons = new Set<string>();
    // Stop at the first point matching every possible companion.
    const possible = others.filter(
      (n) =>
        overlaps({ start, end }, n.interval) &&
        relationBetween(plant, n.plant, relations)?.relation === 'companion',
    ).length;
    scan: for (let y = box.minY + r, row = 0; y <= box.maxY - r; y += step, row++) {
      const offset = pattern === 'staggered' && row % 2 ? step / 2 : 0;
      for (let x = box.minX + r + offset; x <= box.maxX - r; x += step) {
        const point = { x, y };
        const report = checkPlacement({
          area,
          plant,
          positionCm: point,
          interval: { start, end },
          others,
          relations,
        });
        if (report.outOfBounds) continue;
        if (report.spacingOverlaps.length) reasons.add('Spacing conflict');
        if (report.antagonists.length) reasons.add('Antagonist nearby');
        if (!report.valid || report.companions.length <= score) continue;
        score = report.companions.length;
        round.point = point;
        rotation = !!report.rotationWarnings.length;
        unknown = !!report.missingData.length;
        if (score === possible) break scan;
      }
    }
    if (!round.point) {
      round.reason = [...reasons].join(' / ') || 'No space inside the bed';
      continue;
    }
    if (rotation) flags.push('Rotation warning');
    if (unknown) flags.push('Incomplete neighbor data');
    others.push({
      id: 'round-' + round.number,
      plant,
      point: round.point,
      interval: { start, end },
    });
  }
  return result;
}
