import { and, eq, isNull, lte } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { z } from 'zod';
import type { ServerConfig } from './config.js';
import { gardens, weatherCache, type schema } from './schema.js';

const cacheDurationMs = 3 * 60 * 60 * 1_000;
const requestTimeoutMs = 5_000;
// Include enough hours for a 48-hour forecast even near the end of the cache window.
const forecastHours = 52;

const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
type Coordinates = z.infer<typeof coordinatesSchema>;

const temperatureSchema = z.number().nullable();
const providerSchema = z.object({
  hourly_units: z.object({ temperature_2m: z.literal('°C') }),
  hourly: z.object({
    time: z.array(z.int().min(0).max(253_402_300_799)).min(1).max(forecastHours),
    temperature_2m: z.array(temperatureSchema).min(1).max(forecastHours),
  }),
});
const cachePayloadSchema = coordinatesSchema.extend({
  hours: z.array(z.object({ time: z.iso.datetime(), temperatureC: temperatureSchema })).min(1),
});

export type GardenForecast = Pick<z.infer<typeof cachePayloadSchema>, 'hours'> & {
  fetchedAt: string;
};

interface WeatherOptions {
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

async function fetchOpenMeteo(coordinates: Coordinates, options: WeatherOptions) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    hourly: 'temperature_2m',
    temperature_unit: 'celsius',
    timeformat: 'unixtime',
    forecast_hours: String(forecastHours),
  }).toString();

  try {
    const response = await (options.fetch ?? fetch)(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs ?? requestTimeoutMs),
    });
    if (!response.ok) return null;

    const parsed = providerSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    const { time, temperature_2m: temperatures } = parsed.data.hourly;
    if (time.length !== temperatures.length || temperatures.every((value) => value === null)) {
      return null;
    }
    const first = time[0]!;
    if (!time.every((timestamp, index) => timestamp === first + index * 3_600)) return null;

    return time.map((timestamp, index) => ({
      time: new Date(timestamp * 1_000).toISOString(),
      temperatureC: temperatures[index]!,
    }));
  } catch {
    return null;
  }
}

// A null result means forecast data is currently unavailable for this garden.
export async function getGardenForecast(
  database: BetterSQLite3Database<typeof schema>,
  config: Pick<ServerConfig, 'WEATHER_ENABLED'>,
  gardenId: string,
  options: WeatherOptions = {},
): Promise<GardenForecast | null> {
  if (!config.WEATHER_ENABLED) return null;

  const locationQuery = database
    .select({ latitude: gardens.latitude, longitude: gardens.longitude })
    .from(gardens)
    .where(and(eq(gardens.id, gardenId), isNull(gardens.deletedAt)));
  const coordinates = coordinatesSchema.safeParse(locationQuery.get());
  if (!coordinates.success) return null;

  const now = (options.now ?? Date.now)();
  const startedAt = new Date(now).toISOString();
  const previous = database
    .select()
    .from(weatherCache)
    .where(eq(weatherCache.gardenId, gardenId))
    .get();
  if (previous && previous.expiresAt > startedAt) {
    const payload = cachePayloadSchema.safeParse(previous.payload);
    if (
      payload.success &&
      payload.data.latitude === coordinates.data.latitude &&
      payload.data.longitude === coordinates.data.longitude
    ) {
      return { fetchedAt: previous.fetchedAt, hours: payload.data.hours };
    }
    return null;
  }

  // Reserve the window before I/O so overlapping workers and failed attempts share the same limit.
  const attempt = {
    payload: {},
    fetchedAt: startedAt,
    expiresAt: new Date(now + cacheDurationMs).toISOString(),
  };
  const claimed = database
    .insert(weatherCache)
    .values({ gardenId, ...attempt })
    .onConflictDoUpdate({
      target: weatherCache.gardenId,
      set: attempt,
      setWhere: lte(weatherCache.expiresAt, startedAt),
    })
    .returning({ gardenId: weatherCache.gardenId })
    .get();
  if (!claimed) return null;

  const hours = await fetchOpenMeteo(coordinates.data, options);
  if (!hours) return null;
  const location = locationQuery.get();
  if (
    location?.latitude !== coordinates.data.latitude ||
    location?.longitude !== coordinates.data.longitude
  ) {
    return null;
  }
  const saved = database
    .update(weatherCache)
    .set({ payload: { ...coordinates.data, hours } })
    .where(and(eq(weatherCache.gardenId, gardenId), eq(weatherCache.fetchedAt, startedAt)))
    .run();
  return saved.changes === 1 ? { fetchedAt: startedAt, hours } : null;
}
