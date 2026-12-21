import { randomBytes } from 'node:crypto';
import { buildCalendarItems } from '@sproutscout/core/calendar';
import { buildICalendar } from '@sproutscout/core/ical';
import { areaSchema, gardenSchema, plantingSchema, taskSchema } from '@sproutscout/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Hono } from 'hono';
import type { z } from 'zod';
import type { addOwnerAuth, Database } from './owner-auth.js';
import { households, syncRows, users } from './schema.js';

const feedPath = (token: string) => `/api/ics/${token}.ics`;

function householdCalendar(database: Database, householdId: string) {
  const rows = database
    .select({ table: syncRows.table, data: syncRows.data })
    .from(syncRows)
    .where(
      and(
        eq(syncRows.householdId, householdId),
        inArray(syncRows.table, ['gardens', 'areas', 'plantings', 'tasks']),
      ),
    )
    .orderBy(asc(syncRows.rowId))
    .all();

  function activeRows<T extends { deletedAt: string | null }>(table: string, schema: z.ZodType<T>) {
    return rows.flatMap((row) => {
      if (row.table !== table || row.data.deletedAt) return [];
      const parsed = schema.safeParse(row.data);
      return parsed.success ? [parsed.data] : [];
    });
  }

  const gardens = activeRows('gardens', gardenSchema);
  const areas = activeRows('areas', areaSchema);
  const plantings = activeRows('plantings', plantingSchema);
  const tasks = activeRows('tasks', taskSchema);
  return buildICalendar(
    gardens.flatMap((garden) => {
      const areaIds = new Set(areas.filter((area) => area.gardenId === garden.id).map((a) => a.id));
      return buildCalendarItems({
        garden,
        plantings: plantings.filter((planting) => areaIds.has(planting.areaId)),
        tasks: tasks.filter((task) => !task.areaId || areaIds.has(task.areaId)),
      });
    }),
  );
}

export function addCalendarFeed(
  app: Hono,
  database: Database,
  authenticate: ReturnType<typeof addOwnerAuth>,
) {
  app.get('/api/calendar/feed', (context) => {
    const account = authenticate(context);
    if (!account) return context.json({ error: 'Sign in required.' }, 401);
    const user = database
      .select({ token: users.calendarToken })
      .from(users)
      .where(eq(users.id, account.userId))
      .get();
    return user
      ? context.json({ path: feedPath(user.token) })
      : context.json({ error: 'Sign in required.' }, 401);
  });

  app.post('/api/calendar/rotate', (context) => {
    const account = authenticate(context);
    if (!account) return context.json({ error: 'Sign in required.' }, 401);
    const token = randomBytes(32).toString('base64url');
    database
      .update(users)
      .set({ calendarToken: token, updatedAt: new Date().toISOString() })
      .where(eq(users.id, account.userId))
      .run();
    return context.json({ path: feedPath(token) });
  });

  app.get('/api/ics/:filename', (context) => {
    context.header('Cache-Control', 'no-store');
    context.header('Referrer-Policy', 'no-referrer');
    const match = /^([A-Za-z\d_-]{43})\.ics$/.exec(context.req.param('filename'));
    if (!match) return context.notFound();
    const holder = database
      .select({ householdId: users.householdId })
      .from(users)
      .innerJoin(households, eq(households.id, users.householdId))
      .where(
        and(
          eq(users.calendarToken, match[1]!),
          isNull(users.deletedAt),
          isNull(households.deletedAt),
        ),
      )
      .get();
    if (!holder) return context.notFound();
    context.header('Content-Type', 'text/calendar; charset=utf-8');
    return context.body(householdCalendar(database, holder.householdId));
  });
}
