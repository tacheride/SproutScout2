import { useEffect, useMemo, useState } from 'react';
import {
  calendarToday,
  shiftCalendarDay,
  evaluateFrost,
  frostCrops,
  frostRiskNames,
  forecastLows,
  type NightLow,
} from '@sproutscout/core';
import { useHouseholdOverrides, usePlantings, useAreas } from '@sproutscout/local-db';
import type { Garden, Plant } from '@sproutscout/shared';
import { prepareCatalog } from '../catalog-client.js';
import { ensureTasks, readLocal, type Settings, type Forecast } from './local.js';

const threeHours = 10800000;
export function useOutlook(garden: Garden, prefs: Settings, cacheKey: string) {
  const [now, setNow] = useState(Date.now);
  const [forecast, setForecast] = useState(() => readLocal<Forecast>(cacheKey));
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const [taskError, setTaskError] = useState(false);
  const [catalog, setCatalog] = useState<Plant[]>();
  const [failed, setFailed] = useState(false);
  const rows = usePlantings(garden.id);
  const areas = useAreas(garden.id);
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
  const plantings = useMemo(
    () => frostCrops(garden.id, areas ?? [], rows ?? [], catalog ?? [], overrides),
    [garden.id, areas, rows, catalog, overrides],
  );
  const warnings = evaluateFrost({ forecast: lows, plantings, thresholdC: prefs.thresholdC });
  const risks = warnings.map((w) => ({
    night: w.night,
    names: frostRiskNames(w.risks),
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
  return {
    now,
    forecast,
    error,
    offline,
    taskError,
    catalog,
    failed,
    live,
    today,
    lows,
    warnings,
    risks,
    temperatures,
    stale,
  };
}
