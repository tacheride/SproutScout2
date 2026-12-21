import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { CloudSun, Snowflake } from 'lucide-react';
import {
  calendarToday,
  shiftCalendarDay,
  cToF,
  fToC,
  evaluateFrost,
  forecastLows,
  type NightLow,
} from '@sproutscout/core';
import { useHouseholdOverrides, useSyncedRows } from '@sproutscout/local-db';
import type { Garden, Plant } from '@sproutscout/shared';
import { prepareCatalog, resolvePlants } from '../catalog-client.js';
import { ensureTasks, readLocal, type Settings, type Forecast } from './local.js';
import './weather.css';

type Props = { garden: Garden; metric: boolean; settings?: boolean; summary?: boolean };
const threeHours = 10800000;
const display = (c: number, metric: boolean) => Number((metric ? c : cToF(c)).toFixed(1));
const temperature = (c: number, metric: boolean) => display(c, metric) + (metric ? ' °C' : ' °F');
const dayLabel = (day: string) =>
  new Date(day).toLocaleDateString('en', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

export default function Weather(props: Props) {
  const { garden, metric, settings } = props;
  const key = 'sproutscout.weather.' + garden.id;
  const [prefs, setPrefs] = useState<Settings>(
    () =>
      readLocal<Settings>(key) ?? {
        source: 'off',
        thresholdC: garden.frostAlertThresholdC,
        tasks: true,
        lows: [],
      },
  );
  const [source, setSource] = useState(prefs.source);
  const [message, setMessage] = useState('');
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        const next = readLocal<Settings>(key);
        setPrefs(
          next ?? { source: 'off', thresholdC: garden.frostAlertThresholdC, tasks: true, lows: [] },
        );
        setSource(next?.source ?? 'off');
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key, garden.frostAlertThresholdC]);
  const [today, setToday] = useState(() => calendarToday(garden.timezone));
  useEffect(() => {
    if (!settings) return;
    const timer = setInterval(() => setToday(calendarToday(garden.timezone)), 60000);
    return () => clearInterval(timer);
  }, [garden.timezone, settings]);
  const active = prefs.source !== 'off' && (
    <Outlook {...props} prefs={prefs} cacheKey={key + '.forecast'} key={JSON.stringify(prefs)} />
  );
  const onToday = useLocation({
    select: (l) =>
      l.pathname === '/plan' && (l.search as Record<string, unknown>).panel === 'today',
  });
  if (props.summary)
    return (
      active || (
        <Link to="/more" hash="weather" className="today-weather">
          <CloudSun />
          <span>
            <strong>Set up weather</strong>
            <small>Enter overnight lows or connect a forecast.</small>
          </span>
        </Link>
      )
    );
  if (!settings) return onToday ? null : active;
  const nights = [today, shiftCalendarDay(today, 1)];
  const unit = metric ? '°C' : '°F';
  const parse = (value: FormDataEntryValue | null) =>
    metric ? Number(value) : Number(fToC(Number(value)).toFixed(6));
  return (
    <section className="garden-form weather-panel" id="weather">
      <h2 className="row">
        <CloudSun />
        Weather &amp; frost
      </h2>
      {active}
      <form
        key={'form-' + JSON.stringify(prefs)}
        className="weather-options"
        onChange={() => setMessage('')}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const lows = nights.flatMap((night) =>
            form.get(night) ? [{ night, lowC: parse(form.get(night)) }] : [],
          );
          const next: Settings = {
            source,
            thresholdC: source === 'off' ? prefs.thresholdC : parse(form.get('threshold')),
            tasks: source === 'off' ? prefs.tasks : form.has('tasks'),
            lows,
          };
          if (source === 'live')
            next.location = {
              latitude: Number(Number(form.get('latitude')).toFixed(2)),
              longitude: Number(Number(form.get('longitude')).toFixed(2)),
            };
          if (source === 'manual' && !lows.length) {
            setMessage('Enter at least one overnight low.');
            return;
          }
          try {
            if (JSON.stringify(prefs.location) !== JSON.stringify(next.location))
              localStorage.removeItem(key + '.forecast');
            localStorage.setItem(key, JSON.stringify(next));
            setPrefs(next);
            setMessage('Weather settings saved on this device.');
          } catch {
            setMessage('Could not save settings. Check browser storage.');
          }
        }}
      >
        <label>
          Forecast source
          <select value={source} onChange={(e) => setSource(e.target.value as Settings['source'])}>
            <option value="off">Off</option>
            <option value="manual">Enter overnight lows</option>
            <option value="live">Open-Meteo forecast</option>
          </select>
        </label>
        {source === 'off' ? (
          <p>
            Choose manual lows for offline warnings, or enable a live forecast. Existing tasks stay
            in Plan.
          </p>
        ) : (
          <>
            {source === 'manual' ? (
              <>
                <p>
                  Enter the expected low for either night. No location or internet connection
                  needed.
                </p>
                <div className="pair">
                  {nights.map((night, i) => {
                    const low = prefs.lows.find((l) => l.night === night);
                    return (
                      <label key={night}>
                        {i ? 'Tomorrow' : 'Tonight'} ({unit})<small>{dayLabel(night)}</small>
                        <input
                          name={night}
                          type="number"
                          step="any"
                          defaultValue={low ? display(low.lowC, metric) : ''}
                        />
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p>
                  Saving sends coordinates rounded to two decimals through your local server to{' '}
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>{' '}
                  for a 48-hour temperature and rain forecast. Garden records stay here.
                </p>
                <div className="pair">
                  {(['latitude', 'longitude'] as const).map((field) => {
                    const limit = field === 'latitude' ? 90 : 180;
                    return (
                      <label key={field}>
                        {field === 'latitude' ? 'Latitude' : 'Longitude'}
                        <input
                          name={field}
                          required
                          type="number"
                          min={-limit}
                          max={limit}
                          step="any"
                          defaultValue={prefs.location?.[field]}
                        />
                      </label>
                    );
                  })}
                </div>
                <small>Use negative numbers for west or south. A nearby town is fine.</small>
              </>
            )}
            <label>
              Warn at or below ({unit})
              <input
                name="threshold"
                type="number"
                required
                step="any"
                defaultValue={display(prefs.thresholdC, metric)}
              />
            </label>
            <label className="weather-check">
              <input name="tasks" type="checkbox" defaultChecked={prefs.tasks} />
              Add a Plan task for each night with at-risk crops
            </label>
            <small>
              Warnings appear while SproutScout is open. Check local conditions before taking
              action.
            </small>
          </>
        )}
        <button className="primary">Save weather settings</button>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}

function Outlook({
  garden,
  metric,
  settings,
  summary,
  prefs,
  cacheKey,
}: Props & { prefs: Settings; cacheKey: string }) {
  const [now, setNow] = useState(Date.now);
  const [forecast, setForecast] = useState(() => readLocal<Forecast>(cacheKey));
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const [taskError, setTaskError] = useState(false);
  const [catalog, setCatalog] = useState<Plant[]>();
  const [failed, setFailed] = useState(false);
  const rows = useSyncedRows('plantings');
  const areas = useSyncedRows('areas');
  const overrides = useHouseholdOverrides();
  const live = prefs.source === 'live';
  const fresh = !!forecast && Date.parse(forecast.fetchedAt) + threeHours > now;
  useEffect(() => {
    const update = () => {
      setNow(Date.now());
      setOffline(!navigator.onLine);
    };
    const timer = setInterval(update, 60000);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', update);
    void prepareCatalog()
      .then((c) => setCatalog(c.plants))
      .catch(() => setFailed(true));
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => {
    if (!live || fresh || offline || !prefs.location) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/weather/forecast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prefs.location),
          signal: controller.signal,
        });
        if (response.status === 403) {
          setError('Live forecasts are disabled on this server.');
          return;
        }
        if (!response.ok) throw Error();
        const result: Forecast = await response.json();
        if (!Array.isArray(result.hours) || !Number.isFinite(Date.parse(result.fetchedAt)))
          throw Error();
        if (controller.signal.aborted) return;
        setForecast(result);
        setError('');
        localStorage.setItem(cacheKey, JSON.stringify(result));
      } catch {
        if (!controller.signal.aborted)
          setError('Forecast unavailable. Check your connection or enter lows manually.');
      }
    }
    void refresh();
    const retry = setInterval(() => void refresh(), threeHours);
    return () => {
      controller.abort();
      clearInterval(retry);
    };
  }, [live, fresh, offline, prefs.location, cacheKey]);
  const current = new Date(now);
  const today = calendarToday(garden.timezone, current);
  const hour = Number(
    current.toLocaleString('en-GB', {
      hour: '2-digit',
      hourCycle: 'h23',
      timeZone: garden.timezone,
    }),
  );
  const earliest = hour < 12 ? shiftCalendarDay(today, -1) : today;
  const lows: NightLow[] = live
    ? forecastLows(forecast?.hours ?? [], garden.timezone, now)
    : prefs.lows.filter((l) => l.night >= earliest);
  const names = new Map(
    areas?.filter((a) => !a.deletedAt && a.gardenId === garden.id).map((a) => [a.id, a.name]),
  );
  const plants = useMemo(
    () => new Map(resolvePlants(catalog ?? [], overrides).map((p) => [p.slug, p])),
    [catalog, overrides],
  );
  const plantings = (rows ?? []).flatMap((p) => {
    const plant = plants.get(p.plantId);
    if (!plant || !names.has(p.areaId)) return [];
    return [
      {
        ...p,
        name: (p.label || plant.commonName) + ' · ' + names.get(p.areaId),
        perennial: plant.lifeCycle === 'perennial',
        category: plant.category,
        frostTolerant: typeof plant.frostTolerant === 'boolean' ? plant.frostTolerant : null,
      },
    ];
  });
  const warnings = evaluateFrost({ forecast: lows, plantings, thresholdC: prefs.thresholdC });
  const risks = warnings.map((w) => ({
    night: w.night,
    names: [...new Set(w.risks.map((r) => r.name + (r.assumed ? ' (assumed)' : '')))],
  }));
  const taskKey = JSON.stringify(risks.filter((r) => r.names.length));
  useEffect(() => {
    if (!prefs.tasks || !overrides || (live && !fresh) || taskKey === '[]') return;
    void ensureTasks(garden, JSON.parse(taskKey))
      .then(() => setTaskError(false))
      .catch(() => setTaskError(true));
  }, [garden, prefs.tasks, overrides, live, fresh, taskKey]);
  const temperatures = live
    ? (forecast?.hours.flatMap((h) => {
        const delta = Date.parse(h.time) - now;
        return delta >= 0 && delta < 48 * 3600000 && h.temperatureC !== null
          ? [h.temperatureC]
          : [];
      }) ?? [])
    : [];
  const stale = live && forecast && !fresh;
  if (summary) {
    const start = Math.floor(now / 3600000) * 3600000;
    const hours = new Map(forecast?.hours.map((h) => [Date.parse(h.time), h]));
    const temp = live ? hours.get(start)?.temperatureC : null;
    // Each rain value covers the hour ending at its timestamp.
    const rain = Array.from({ length: 24 }, (_, i) => hours.get(start + (i + 1) * 3600000)?.rainMm);
    const total =
      live && rain.every((v) => v !== undefined) ? rain.reduce((sum, v) => sum + v, 0) : null;
    const low = lows.find((l) => l.night === today);
    const warning = warnings[0];
    return (
      <Link to="/more" hash="weather" className="today-weather">
        {warning ? <Snowflake /> : <CloudSun />}
        <span>
          <strong>
            {live ? 'Open-Meteo forecast' : 'Manual forecast'}
            {stale ? ' · Saved, out of date' : live && offline ? ' · Offline' : ''}
          </strong>
          {temp != null && <span>This hour {temperature(temp, metric)}</span>}
          {low && <span>Tonight’s low {temperature(low.lowC, metric)}</span>}
          {total != null && (
            <span>
              Rain · 24 h · {metric ? total.toFixed(1) + ' mm' : (total / 25.4).toFixed(2) + ' in'}
            </span>
          )}
          {warning && (
            <strong>
              Frost risk · {warning.night < today ? 'This morning' : dayLabel(warning.night)} ·{' '}
              {temperature(warning.lowC, metric)}
            </strong>
          )}
          {!live && !low && !warning && (
            <small>
              {lows.length
                ? dayLabel(lows[0]!.night) + ' · ' + temperature(lows[0]!.lowC, metric)
                : 'Enter new overnight lows'}
            </small>
          )}
          {live && (
            <small>
              {error ||
                (!forecast
                  ? offline
                    ? 'Unavailable offline'
                    : 'Loading forecast…'
                  : temp == null && !low
                    ? 'No current readings'
                    : '')}
            </small>
          )}
          {taskError && <small>Could not save frost task.</small>}
        </span>
      </Link>
    );
  }
  if (!settings) {
    if (!warnings.length) return null;
    const first = warnings[0]!;
    return (
      <Link to="/more" hash="weather" className="frost-banner">
        <Snowflake size={18} />
        <span>
          {stale ? 'Saved forecast · ' : ''}Frost risk ·{' '}
          {first.night < today ? 'This morning' : dayLabel(first.night)} ·{' '}
          {temperature(first.lowC, metric)}
          {warnings.length > 1 ? ' + more' : ''}
        </span>
      </Link>
    );
  }
  return (
    <div className="weather-outlook">
      {live && (
        <small>
          Open-Meteo ·{' '}
          {forecast
            ? 'Updated ' +
              new Date(forecast.fetchedAt).toLocaleString('en', {
                timeZone: garden.timezone,
                dateStyle: 'short',
                timeStyle: 'short',
              })
            : 'Next 48 hours'}
        </small>
      )}
      {temperatures.length > 0 && (
        <div>
          <p className="eyebrow">Next 48 hours</p>
          <div className="bar">
            <strong>Low {temperature(Math.min(...temperatures), metric)}</strong>
            <strong>High {temperature(Math.max(...temperatures), metric)}</strong>
          </div>
          {temperatures.length < 48 && (
            <small>Partial forecast · {temperatures.length} hourly readings available</small>
          )}
        </div>
      )}
      {live && (offline || error || stale) && (
        <p>
          {offline ? 'Offline. ' : error}{' '}
          {stale ? 'Saved forecast is out of date. Check current conditions.' : ''}
        </p>
      )}
      {!lows.length ? (
        <p>
          {live
            ? offline || error || forecast
              ? 'No upcoming temperatures available.'
              : 'Checking forecast…'
            : 'Enter new lows for the next two nights.'}
        </p>
      ) : (
        <>
          <p className="eyebrow">
            {live ? 'Overnight lows · noon to noon' : 'Entered overnight lows'}
          </p>
          {lows.map(({ night, lowC }) => {
            const warning = risks.find((r) => r.night === night);
            return (
              <div className="weather-night" key={night}>
                <div className="bar">
                  <strong>{night < today ? 'This morning' : dayLabel(night)}</strong>
                  <strong>{temperature(lowC, metric)}</strong>
                </div>
                {warning && (
                  <>
                    <p className="row">
                      <Snowflake />
                      Frost risk
                    </p>
                    {warning.names.length ? (
                      <ul>
                        {warning.names.map((name) => (
                          <li key={name}>{name}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>
                        {failed
                          ? 'Plant library unavailable. Check tender crops.'
                          : !catalog
                            ? 'Checking crops…'
                            : 'No known sensitive crops matched. Check other plants too.'}
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })}
          {!warnings.length && <p>Available lows are above your warning threshold.</p>}
          {warnings.some((w) => w.risks.some((r) => r.assumed)) && (
            <small>Assumed risk means a warm-season crop has unknown frost tolerance.</small>
          )}
          {taskError && <p role="alert">Could not save frost tasks.</p>}
          {prefs.tasks && risks.some((r) => r.names.length > 0) && (
            <Link to="/plan">View Plan</Link>
          )}
        </>
      )}
    </div>
  );
}
