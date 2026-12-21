import type { Database } from './database.js';
import { and, eq, gt, isNull, like, lt } from 'drizzle-orm';
import type { Logger } from 'pino';
import { calendarToday, scheduledTasks } from '@sproutscout/core/calendar';
import { withMissingOccurrences } from '@sproutscout/core/recurrence';
import {
  evaluateFrost,
  forecastLows,
  frostRiskNames,
  frostTask,
  frostCrops,
  type CatalogCrop,
} from '@sproutscout/core/frost';
import { isoDateSchema, type Garden } from '@sproutscout/shared';
import { memberId } from './owner-auth.js';
import { insertScheduledTasks } from './garden-operations.js';
import { readGardens, type GardenRecords } from './garden-records.js';
import { readPreferences, sendPush } from './push.js';
import { households, pushSubscriptions, sessions, settings, users } from './schema.js';
import type { localForecastService } from './weather.js';

export type { CatalogCrop };
type Services = {
  forecast: ReturnType<typeof localForecastService>;
  catalog: () => Promise<CatalogCrop[]>;
  notify: (householdId: string) => void;
  logger: Logger;
  send?: typeof sendPush;
};
type Subscription = typeof pushSubscriptions.$inferSelect;
type Payload = { title: string; body: string; tag: string };

function dueToday({ garden, tasks, knownTaskIds }: GardenRecords, user: string, day: string) {
  const today = isoDateSchema.parse(day);
  return scheduledTasks(
    withMissingOccurrences(tasks, knownTaskIds, today),
    garden.timezone,
    today,
    user,
  )
    .filter(({ status }) => status === 'today')
    .map(({ task }) => task.title);
}

function protect(
  db: Database,
  garden: Garden,
  userId: string,
  night: string,
  names: string[],
  now: Date,
) {
  const timestamp = now.toISOString();
  const patch = {
    ...frostTask(garden.id, night, names),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return insertScheduledTasks(db, garden.householdId, userId, now, [patch]) > 0;
}

export async function runNotifications(db: Database, services: Services, now = new Date()) {
  const stamp = now.toISOString();
  const subscriptions = db
    .select({ subscription: pushSubscriptions, householdId: users.householdId })
    .from(pushSubscriptions)
    .innerJoin(
      sessions,
      and(eq(sessions.id, pushSubscriptions.id), eq(sessions.userId, pushSubscriptions.userId)),
    )
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(households, eq(households.id, users.householdId))
    .where(
      and(gt(sessions.expiresAt, stamp), isNull(users.deletedAt), isNull(households.deletedAt)),
    )
    .all();
  if (!subscriptions.length) return;
  const groups = new Map<string, { householdId: string; devices: Subscription[] }>();
  for (const { subscription, householdId } of subscriptions) {
    const group = groups.get(subscription.userId) ?? { householdId, devices: [] };
    group.devices.push(subscription);
    groups.set(subscription.userId, group);
  }
  const cache = new Map<string, GardenRecords[]>();
  const deliveries: Promise<void>[] = [];
  function deliver(userId: string, devices: Subscription[], payload: Payload) {
    // Claim before network I/O. A timeout may mean the service already accepted the push.
    const claimed = db
      .insert(settings)
      .values({ key: 'push:sent:' + userId + ':' + payload.tag, value: true, updatedAt: stamp })
      .onConflictDoNothing()
      .run();
    if (!claimed.changes) return;
    for (const device of devices)
      deliveries.push(
        (services.send ?? sendPush)(db, device, payload).catch(() => {
          services.logger.warn('Push delivery failed');
        }),
      );
  }
  for (const [userId, { householdId, devices }] of groups) {
    const prefs = readPreferences(db, userId);
    if (!prefs.morning && !prefs.frost) continue;
    const rows = cache.get(householdId) ?? readGardens(db, householdId, 'gardens');
    cache.set(householdId, rows);
    const digest = new Map<string, string[]>();
    let morning: GardenRecords[] | undefined;
    for (const { garden } of rows) {
      try {
        const day = calendarToday(garden.timezone, now);
        const time = now.toLocaleTimeString('en-GB', {
          timeZone: garden.timezone,
          hourCycle: 'h23',
          hour: '2-digit',
          minute: '2-digit',
        });
        if (prefs.morning && time === prefs.morningTime) {
          morning ??= readGardens(db, householdId, 'digest');
          const records = morning.find((r) => r.garden.id === garden.id);
          if (records) {
            const titles = dueToday(records, memberId(userId), day);
            digest.set(day, [...(digest.get(day) ?? []), ...titles]);
          }
        }
        if (!prefs.frost || !prefs.location) continue;
        const forecast = await services.forecast(prefs.location);
        if (!forecast || Date.parse(forecast.fetchedAt) + 10800000 <= now.getTime()) continue;
        const lows = forecastLows(
          forecast.hours.map(({ time, temperatureC }) => ({ time, temperatureC })),
          garden.timezone,
          now.getTime(),
        );
        const thresholdC = ((prefs.thresholdF - 32) * 5) / 9;
        if (!lows.some((low) => low.lowC <= thresholdC)) continue;
        const catalog = await services.catalog();
        // Recheck the garden and crops after waiting for external data.
        const records = readGardens(db, householdId, 'frost').find(
          (r) => r.garden.id === garden.id,
        );
        if (!records || records.garden.timezone !== garden.timezone) continue;
        const plants = frostCrops(
          garden.id,
          records.areas,
          records.plantings,
          catalog,
          records.overrides,
        );
        if (JSON.stringify(readPreferences(db, userId)) !== JSON.stringify(prefs)) continue;
        for (const { night, lowC, risks } of evaluateFrost({
          forecast: lows,
          plantings: plants,
          thresholdC,
        })) {
          const names = frostRiskNames(risks);
          if (names.length && protect(db, garden, userId, night, names, now))
            services.notify(householdId);
          deliver(userId, devices, {
            tag: 'frost:' + garden.id + ':' + night,
            title: 'Frost risk · ' + Math.round((lowC * 9) / 5 + 32) + ' °F',
            body:
              (night < day ? 'This morning' : 'Night of ' + night) +
              ' · ' +
              (names.length
                ? names.slice(0, 3).join(', ').slice(0, 160)
                : 'Check local conditions before nightfall.'),
          });
        }
      } catch {
        services.logger.warn('Garden notification check failed');
      }
    }
    if (readPreferences(db, userId).morning) {
      for (const [day, titles] of digest) {
        if (titles.length)
          deliver(userId, devices, {
            tag: 'morning:' + day,
            title:
              titles.length +
              (titles.length === 1 ? ' garden task due today' : ' garden tasks due today'),
            body: titles.slice(0, 3).join(' · ').slice(0, 160) + (titles.length > 3 ? ' …' : ''),
          });
      }
    }
  }
  await Promise.all(deliveries);
  db.delete(settings)
    .where(
      and(
        like(settings.key, 'push:sent:%'),
        lt(settings.updatedAt, new Date(now.getTime() - 7 * 86400000).toISOString()),
      ),
    )
    .run();
}

export function startNotificationSchedule(run: () => Promise<void>, logger: Logger) {
  let active: Promise<void> | undefined;
  let timer: NodeJS.Timeout;
  function tick() {
    timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    timer.unref();
    if (!active)
      active = run()
        .catch(() => {
          logger.warn('Notification scheduler failed');
        })
        .finally(() => {
          active = undefined;
        });
  }
  tick();
  return () => {
    clearTimeout(timer);
    return active;
  };
}
