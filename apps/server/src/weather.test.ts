// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { createLogger } from './logger.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { gardens } from './schema.js';
import { getGardenForecast, localForecastService } from './weather.js';

const checkedAt = '2026-12-15T12:10:00.000Z';
const firstHour = Date.parse('2026-12-15T12:00:00Z') / 1_000;
const validResponse = {
  hourly_units: { temperature_2m: '°C', rain: 'mm', showers: 'mm' },
  hourly: {
    time: [firstHour, firstHour + 3_600],
    temperature_2m: [null, -2.5],
    rain: [null, 1],
    showers: [0, 0.5],
  },
};
const expectedForecast = {
  fetchedAt: checkedAt,
  hours: [
    { time: '2026-12-15T12:00:00.000Z', temperatureC: null },
    { time: '2026-12-15T13:00:00.000Z', temperatureC: -2.5, rainMm: 1.5 },
  ],
};

describe('garden weather', () => {
  let directory: string;
  let connection: ReturnType<typeof openDatabase>;
  let config: ReturnType<typeof loadConfig>;
  let now: number;
  const clock = () => now;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'sproutscout-weather-'));
    config = loadConfig({ DATA_DIR: directory });
    connection = openDatabase(config);
    now = Date.parse(checkedAt);

    const garden = {
      householdId: 'household',
      name: 'Garden',
      timezone: 'America/Chicago',
      createdAt: checkedAt,
      updatedAt: checkedAt,
      frostAlertThresholdC: 1,
      latitude: 0,
      longitude: -89.5,
    };
    connection.database
      .insert(gardens)
      .values([
        { ...garden, id: 'first' },
        { ...garden, id: 'second' },
        { ...garden, id: 'missing-location', latitude: null },
        { ...garden, id: 'deleted', deletedAt: checkedAt },
      ])
      .run();
  });

  afterEach(() => {
    connection.client.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('normalizes a Celsius forecast and reuses it across database connections until expiry', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => Response.json(validResponse));
    const options = { fetch: mockFetch, now: clock };

    await expect(getGardenForecast(connection.database, config, 'first', options)).resolves.toEqual(
      expectedForecast,
    );
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBeInstanceOf(URL);
    expect(String(url)).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(Object.fromEntries((url as URL).searchParams)).toEqual({
      latitude: '0',
      longitude: '-89.5',
      hourly: 'temperature_2m,rain,showers',
      temperature_unit: 'celsius',
      timeformat: 'unixtime',
      forecast_hours: '52',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    connection.client.close();
    connection = openDatabase(config);
    now += 3 * 60 * 60 * 1_000 - 1;
    await expect(getGardenForecast(connection.database, config, 'first', options)).resolves.toEqual(
      expectedForecast,
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await getGardenForecast(connection.database, config, 'second', options);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    now += 1;
    await getGardenForecast(connection.database, config, 'first', options);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('reserves the refresh window before sending the request', async () => {
    const response = Promise.withResolvers<Response>();
    const mockFetch = vi.fn<typeof fetch>(() => response.promise);
    const options = { fetch: mockFetch, now: clock };
    const pending = getGardenForecast(connection.database, config, 'first', options);
    await expect(
      getGardenForecast(connection.database, config, 'first', options),
    ).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    response.resolve(Response.json(validResponse));
    await expect(pending).resolves.toEqual(expectedForecast);
  });

  it('discards a forecast when the garden moves during the request', async () => {
    const response = Promise.withResolvers<Response>();
    const mockFetch = vi.fn<typeof fetch>(() => response.promise);
    const options = { fetch: mockFetch, now: clock };
    const pending = getGardenForecast(connection.database, config, 'first', options);

    connection.database
      .update(gardens)
      .set({ longitude: -90 })
      .where(eq(gardens.id, 'first'))
      .run();
    response.resolve(Response.json(validResponse));
    await expect(pending).resolves.toBeNull();
    await expect(
      getGardenForecast(connection.database, config, 'first', options),
    ).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('does not use the old forecast after the garden moves or when weather is disabled', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => Response.json(validResponse));
    const options = { fetch: mockFetch, now: clock };
    await getGardenForecast(connection.database, config, 'first', options);

    const disabled = loadConfig({ WEATHER_ENABLED: 'false' });
    await expect(
      getGardenForecast(connection.database, disabled, 'first', options),
    ).resolves.toBeNull();
    await expect(
      getGardenForecast(connection.database, disabled, 'second', options),
    ).resolves.toBeNull();
    connection.database.update(gardens).set({ latitude: 30 }).where(eq(gardens.id, 'first')).run();
    await expect(
      getGardenForecast(connection.database, config, 'first', options),
    ).resolves.toBeNull();
    for (const id of ['missing-location', 'deleted', 'missing']) {
      await expect(getGardenForecast(connection.database, config, id, options)).resolves.toBeNull();
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['malformed JSON', () => Promise.resolve(new Response('{'))],
    [
      'mismatched arrays',
      () =>
        Promise.resolve(
          Response.json({
            ...validResponse,
            hourly: { ...validResponse.hourly, temperature_2m: [-2.5] },
          }),
        ),
    ],
    ['server failure', () => Promise.resolve(new Response(null, { status: 503 }))],
    ['network failure', () => Promise.reject(new TypeError('network unavailable'))],
    [
      'timeout reading the response body',
      (_input: unknown, init?: RequestInit) =>
        Promise.resolve(
          new Response(
            new ReadableStream({
              start(controller) {
                init?.signal?.addEventListener('abort', () =>
                  controller.error(init.signal?.reason),
                );
              },
            }),
          ),
        ),
    ],
  ] satisfies Array<[string, typeof fetch]>)('recovers after %s', async (_name, request) => {
    const mockFetch = vi.fn<typeof fetch>(request);
    const options = { fetch: mockFetch, now: clock, timeoutMs: 20 };

    await expect(
      getGardenForecast(connection.database, config, 'first', options),
    ).resolves.toBeNull();
    await expect(
      getGardenForecast(connection.database, config, 'first', options),
    ).resolves.toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    now += 3 * 60 * 60 * 1_000;
    mockFetch.mockResolvedValueOnce(Response.json(validResponse));
    await expect(getGardenForecast(connection.database, config, 'first', options)).resolves.toEqual(
      { ...expectedForecast, fetchedAt: new Date(now).toISOString() },
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

it('shares rounded forecast requests without a server garden and respects the weather switch', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(validResponse));
  const options = { fetch, now: () => Date.parse(checkedAt) };
  const data = { latitude: 0.001, longitude: -89.501 };
  expect(await localForecastService({ WEATHER_ENABLED: false }, options)(data)).toBeNull();
  const request = localForecastService({ WEATHER_ENABLED: true }, options);
  expect(await request({ ...data, latitude: 91 })).toBeNull();
  expect(await request({ ...data, garden: 'private' })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  const results = await Promise.all([request(data), request({ ...data, latitude: 0 })]);
  expect(results).toEqual([expectedForecast, expectedForecast]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0]![0])).toContain('latitude=0&longitude=-89.5&');
});

it('serves local forecasts as uncached JSON and blocks requests when disabled', async () => {
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  const logger = createLogger(config);
  const fetch = vi.fn(async () => Response.json(validResponse));
  vi.stubGlobal('fetch', fetch);
  try {
    const request = () =>
      new Request('http://localhost/api/weather/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: 0, longitude: -89.5 }),
      });
    const disabled = createApp({ ...config, WEATHER_ENABLED: false }, logger);
    expect((await disabled.request(request())).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    const app = createApp(config, logger);
    const result = await app.request(request());
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(await result.json()).toMatchObject({ hours: expectedForecast.hours });
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
