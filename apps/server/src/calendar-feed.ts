import { randomBytes } from 'node:crypto';
import { buildCalendarItems } from '@sproutscout/core/calendar';
import { buildICalendar } from '@sproutscout/core/ical';
import { readGardens } from './garden-records.js';
import { and, eq, isNull } from 'drizzle-orm';
import type { Hono } from 'hono';
import type { addOwnerAuth } from './owner-auth.js';
import type { Database } from './database.js';
import { households, users } from './schema.js';

const feedPath = (token: string) => `/api/ics/${token}.ics`;

function householdCalendar(database: Database, householdId: string) {
  return buildICalendar(
    readGardens(database, householdId, 'calendar').flatMap(({ garden, plantings, tasks }) =>
      buildCalendarItems({ garden, plantings, tasks }),
    ),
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
