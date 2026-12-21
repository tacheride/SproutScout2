import { Link } from '@tanstack/react-router';
import { CloudSun, Snowflake } from 'lucide-react';
import { type Settings } from './local.js';
import { dayLabel, temperature, type WeatherProps } from './weatherDisplay.js';
import { useOutlook } from './useOutlook.js';

export function Outlook({
  garden,
  metric,
  settings,
  summary,
  prefs,
  cacheKey,
}: WeatherProps & { prefs: Settings; cacheKey: string }) {
  const {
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
  } = useOutlook(garden, prefs, cacheKey);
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
