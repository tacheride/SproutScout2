import { calendarToday } from './calendar.js';
import type { IsoDate, Task } from '@sproutscout/shared';

const dayMs = 24 * 60 * 60 * 1000;
const horizonDays = 30;
const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export type Recurrence =
  | { frequency: 'DAILY'; interval: number }
  | { frequency: 'WEEKLY'; days: readonly number[] }
  | { frequency: 'MONTHLY' };

export function parseRecurrence(rule: string): Recurrence | null {
  const parts = rule
    .trim()
    .replace(/^RRULE:/, '')
    .split(';');
  const fields = new Map(
    parts.map((part) => {
      const [key, ...values] = part.split('=');
      return [key, values.join('=')];
    }),
  );
  if (fields.size !== parts.length) return null;

  switch (fields.get('FREQ')) {
    case 'DAILY': {
      const rawInterval = fields.get('INTERVAL') ?? '1';
      const interval = Number(rawInterval);
      return fields.size === (fields.has('INTERVAL') ? 2 : 1) &&
        /^[1-9][0-9]*$/.test(rawInterval) &&
        Number.isSafeInteger(interval)
        ? { frequency: 'DAILY', interval }
        : null;
    }
    case 'WEEKLY': {
      if (fields.size !== 2) return null;
      const days = fields
        .get('BYDAY')
        ?.split(',')
        .map((day) => weekdays.indexOf(day));
      return days && days.every((day) => day !== -1) ? { frequency: 'WEEKLY', days } : null;
    }
    case 'MONTHLY':
      return fields.size === 1 ? { frequency: 'MONTHLY' } : null;
    default:
      return null;
  }
}

/** Return occurrences between from and through, inclusive, beginning no earlier than start. */
export function expandRecurrence(
  rule: string,
  start: IsoDate,
  from: IsoDate,
  through: IsoDate,
): IsoDate[] {
  const recurrence = parseRecurrence(rule);
  if (!recurrence) return [];
  const startMs = Date.parse(start);
  const startDayOfMonth = new Date(startMs).getUTCDate();
  const endMs = Date.parse(through);
  const dates: IsoDate[] = [];

  for (let ms = Math.max(Date.parse(from), startMs); ms <= endMs; ms += dayMs) {
    const date = new Date(ms);
    const matches =
      recurrence.frequency === 'DAILY'
        ? ((ms - startMs) / dayMs) % recurrence.interval === 0
        : recurrence.frequency === 'WEEKLY'
          ? recurrence.days.includes(date.getUTCDay())
          : date.getUTCDate() === startDayOfMonth;
    if (matches) dates.push(date.toISOString().slice(0, 10) as IsoDate);
  }
  return dates;
}

export function datedTaskId(templateId: string, date: IsoDate): Task['id'] {
  return recordHash(`sproutscout:recurring:${templateId}:${date}`);
}

export function stableRecordId(key: string): Task['id'] {
  return recordHash('sproutscout:record:' + key);
}

function recordHash(input: string): Task['id'] {
  // FNV-1a 128 over domain-separated ASCII, encoded in the same base32 alphabet as ULIDs.
  // A deterministic ID lets offline clients and the server materialize the same occurrence.
  let hash = 0x6c62272e07bb014262b821756295c58dn;
  for (const character of input) {
    hash ^= BigInt(character.charCodeAt(0));
    hash = BigInt.asUintN(128, hash * 0x1000000000000000000013bn);
  }
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let encoded = '';
  for (let index = 0; index < 26; index += 1) {
    encoded = alphabet.charAt(Number(hash & 31n)) + encoded;
    hash >>= 5n;
  }
  return encoded as Task['id'];
}

type RecurringTaskTemplate = {
  id: string;
  source: string;
  recurrence: string | null;
  dueDate: string;
  deletedAt: string | null;
  gardenId: string;
  plantingId: string | null;
  areaId: string | null;
  type: string;
  title: string;
  notes: string | null;
  assigneeUserId: string | null;
};

export function recurringTaskInstances<Template extends RecurringTaskTemplate>(
  template: Template,
  timezone: string,
  now: Date,
) {
  const today = calendarToday(timezone, now) as IsoDate;
  const lastDay = new Date(Date.parse(today) + (horizonDays - 1) * dayMs);
  const through = lastDay.toISOString().slice(0, 10) as IsoDate;
  return instancesBetween(template, today, through);
}

function instancesBetween<Template extends RecurringTaskTemplate>(
  template: Template,
  from: IsoDate,
  through: IsoDate,
) {
  const { id, source, recurrence, dueDate: start, deletedAt, ...details } = template;
  if (source !== 'manual' || recurrence === null || deletedAt !== null) return [];
  return expandRecurrence(recurrence, start as IsoDate, from, through).map((dueDate) => ({
    gardenId: details.gardenId,
    plantingId: details.plantingId,
    areaId: details.areaId,
    type: details.type,
    title: details.title,
    notes: details.notes,
    assigneeUserId: details.assigneeUserId,
    id: datedTaskId(id, dueDate),
    dueDate,
    deletedAt: null,
    completedAt: null,
    completedByUserId: null,
    snoozedUntil: null,
    source: 'recurring' as const,
    ruleKey: null,
    userEdited: false,
    recurrence: null,
  }));
}

// A digest can run before the next materialization. An existing occurrence,
// including a tombstone or moved task, always wins over a projected one.
export function withMissingOccurrences(
  tasks: readonly Task[],
  knownIds: ReadonlySet<string>,
  day: IsoDate,
): Task[] {
  return tasks.flatMap((task): Task[] => {
    if (!task.recurrence) return [task];
    if (task.completedAt) return [];
    return instancesBetween(task, day, day)
      .filter((instance) => !knownIds.has(instance.id))
      .map((instance) => ({ ...instance, createdAt: task.createdAt, updatedAt: task.updatedAt }));
  });
}
