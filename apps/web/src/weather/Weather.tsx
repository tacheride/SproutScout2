import { useEffect, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { CloudSun } from 'lucide-react';
import { calendarToday, shiftCalendarDay, fToC } from '@sproutscout/core';
import { readLocal, type Settings } from './local.js';
import './weather.css';
import { Outlook } from './Outlook.js';
import { dayLabel, display, type WeatherProps } from './weatherDisplay.js';

export default function Weather(props: WeatherProps) {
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
