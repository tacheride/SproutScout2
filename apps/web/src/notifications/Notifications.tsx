import { useEffect, useState, type FormEvent } from 'react';
import { readLocal, type Settings } from '../weather/local.js';
import { display } from '../weather/weatherDisplay.js';
import { Bell } from 'lucide-react';
import { useHousehold, useSyncState } from '@sproutscout/local-db';
import './notifications.css';

type Preferences = {
  morning: boolean;
  morningTime: string;
  frost: boolean;
  thresholdF: number;
  location: { latitude: number; longitude: number } | null;
};

type PushSettings = {
  publicKey: string;
  weatherEnabled: boolean;
  preferences: Preferences;
  endpoints: string[];
};

class PushRequestError extends Error {}

async function request(path: 'settings' | 'subscribe', method = 'GET', body?: unknown) {
  const response = await fetch('/api/push/' + path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) throw new PushRequestError('Sign in again to manage notifications.');
  if (response.status === 404 || response.status === 503)
    throw new PushRequestError('Background notifications are unavailable on this server.');
  if (response.status === 409)
    throw new PushRequestError('This browser already has a subscription for another account.');
  if (!response.ok) throw new PushRequestError('Could not update notifications. Try again.');
  return response;
}

async function getSettings(preferences?: Preferences): Promise<PushSettings> {
  const response = await request('settings', preferences ? 'PUT' : 'GET', preferences);
  const settings = (await response.json().catch(() => null)) as PushSettings | null;
  if (!settings?.publicKey || !settings.preferences || !Array.isArray(settings.endpoints))
    throw new PushRequestError('Background notifications are unavailable on this server.');
  return settings;
}

function supportMessage() {
  if (!window.isSecureContext)
    return 'Open SproutScout over HTTPS to receive notifications on this device.';
  const appleMobile =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (appleMobile && !standalone)
    return 'On iPhone or iPad, open the Share menu in Safari, choose Add to Home Screen, then open SproutScout from its icon to enable notifications.';
  if (!navigator.serviceWorker || typeof Notification === 'undefined')
    return 'This browser does not support background notifications.';
  return '';
}

type NotificationProps = { timezone: string; gardenId: string };
export default function Notifications({ timezone, gardenId }: NotificationProps) {
  const sync = useSyncState();
  const household = useHousehold();
  return (
    <section className="garden-form" id="notifications" aria-labelledby="notifications-heading">
      <h2 className="row" id="notifications-heading">
        <Bell aria-hidden="true" />
        Notifications
      </h2>
      {sync?.enabled && household ? (
        <NotificationSettings gardenId={gardenId} key={household.userId} timezone={timezone} />
      ) : (
        <p>Sign in to device sync to set up morning digests and frost alerts.</p>
      )}
    </section>
  );
}

function NotificationSettings({ timezone, gardenId }: NotificationProps) {
  const [settings, setSettings] = useState<PushSettings>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [support, setSupport] = useState(supportMessage);

  useEffect(() => {
    let active = true;
    void getSettings()
      .then((result) => {
        if (active) setSettings(result);
      })
      .catch((error: unknown) => {
        if (active)
          setError(
            error instanceof PushRequestError
              ? error.message
              : 'Could not load notification settings. Check your connection and sign-in.',
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    if (support) return;
    let active = true;
    const readPermission = () => setPermission(Notification.permission);
    readPermission();
    window.addEventListener('focus', readPermission);
    void navigator.serviceWorker.ready
      .then((ready) => {
        if (!active) return;
        if (ready.pushManager) setRegistration(ready);
        else setSupport('This browser does not support background notifications.');
      })
      .catch(() => {
        if (active) setSupport('Could not prepare notifications. Reload to try again.');
      });
    return () => {
      active = false;
      window.removeEventListener('focus', readPermission);
    };
  }, [support]);

  async function perform(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (error) {
      setError(error instanceof PushRequestError ? error.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function enableDevice() {
    if (!settings || !registration) return;
    void perform(async () => {
      const nextPermission =
        Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission === 'denied') return;
      if (nextPermission !== 'granted') {
        setMessage(
          'Permission was dismissed. Tap Enable notifications on this device to try again.',
        );
        return;
      }
      const applicationServerKey = Uint8Array.from(
        atob(settings.publicKey.replace(/-/g, '+').replace(/_/g, '/')),
        (character) => character.charCodeAt(0),
      );
      const manager = registration.pushManager;
      let subscription = await manager.getSubscription();
      const previousKey = subscription?.options.applicationServerKey;
      if (
        previousKey &&
        new Uint8Array(previousKey).toString() !== applicationServerKey.toString()
      ) {
        await subscription?.unsubscribe();
        subscription = null;
      }
      subscription ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey });
      await request('subscribe', 'POST', subscription.toJSON());
      setSettings({ ...settings, endpoints: [subscription.endpoint] });
      setMessage('Notifications enabled on this device.');
    }, 'Could not enable notifications on this device. Try again.');
  }

  function disableDevice() {
    const endpoint = settings?.endpoints[0];
    if (!settings || !endpoint) return;
    void perform(async () => {
      await request('subscribe', 'DELETE', { endpoint });
      setSettings({ ...settings, endpoints: [] });
      setMessage('Notifications disabled on this device.');
      await registration?.pushManager
        .getSubscription()
        .then((subscription) => subscription?.unsubscribe())
        .catch(() => undefined);
    }, 'Could not disable notifications. Try again.');
  }

  if (!settings)
    return (
      <>
        {busy && <p role="status">Loading notification settings…</p>}
        {error && <p role="alert">{error}</p>}
        {!busy && (
          <button
            type="button"
            onClick={() => {
              setError('');
              setBusy(true);
              setReload(reload + 1);
            }}
          >
            Retry notification settings
          </button>
        )}
      </>
    );

  const enabled = settings.endpoints.length > 0;
  return (
    <>
      <p>
        Preferences apply to your account. Enable notifications on each device where you want to
        receive them through its browser push service.
      </p>
      {settings.weatherEnabled === false && (
        <p>Live weather is disabled on this server. Background frost alerts are paused.</p>
      )}
      <PreferenceForm
        gardenId={gardenId}
        key={JSON.stringify(settings.preferences)}
        preferences={settings.preferences}
        timezone={timezone}
        busy={busy}
        save={(preferences) =>
          void perform(async () => {
            setSettings(await getSettings(preferences));
            setMessage('Notification preferences saved.');
          }, 'Could not save notification preferences. Try again.')
        }
      />
      {support && <p>{support}</p>}
      {!support && permission === 'denied' && (
        <p>
          Notifications are blocked. Allow them in your browser or device settings, then return
          here.
        </p>
      )}
      {!support && !registration && <p role="status">Preparing this device for notifications…</p>}
      {enabled && (
        <button type="button" onClick={disableDevice} disabled={busy}>
          Disable notifications on this device
        </button>
      )}
      {!enabled && registration && permission !== 'denied' && (
        <button type="button" onClick={enableDevice} disabled={busy}>
          Enable notifications on this device
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function PreferenceForm({
  gardenId,
  preferences,
  timezone,
  busy,
  save,
}: {
  preferences: Preferences;
  gardenId: string;
  timezone: string;
  busy: boolean;
  save: (preferences: Preferences) => void;
}) {
  const [morning, setMorning] = useState(preferences.morning);
  const [frost, setFrost] = useState(preferences.frost);
  const [copyMessage, setCopyMessage] = useState('');
  function copyWeather(form: HTMLFormElement) {
    const prefs = readLocal<Settings>('sproutscout.weather.' + gardenId);
    if (prefs?.source !== 'live' || !prefs.location || !Number.isFinite(prefs.thresholdC)) {
      setCopyMessage('Save a live forecast location in Weather & frost first.');
      return;
    }
    const fields = {
      latitude: prefs.location.latitude,
      longitude: prefs.location.longitude,
      thresholdF: display(prefs.thresholdC, false),
    };
    for (const [name, value] of Object.entries(fields)) {
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement) field.value = String(value);
    }
    setCopyMessage('Copied from this device. Review the values before saving.');
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCopyMessage('');
    const form = new FormData(event.currentTarget);
    const coordinate = (name: string) => Number(Number(form.get(name)).toFixed(2));
    save({
      morning,
      morningTime: morning ? String(form.get('morningTime')) : preferences.morningTime,
      frost,
      thresholdF: frost ? Number(form.get('thresholdF')) : preferences.thresholdF,
      location: frost
        ? { latitude: coordinate('latitude'), longitude: coordinate('longitude') }
        : null,
    });
  }
  return (
    <form className="notification-form" onSubmit={submit}>
      <label className="notification-check">
        <input
          type="checkbox"
          checked={morning}
          disabled={busy}
          onChange={(event) => setMorning(event.target.checked)}
        />
        Morning digest when tasks are due
      </label>
      {morning && (
        <label>
          Morning time
          <small>{timezone}</small>
          <input
            name="morningTime"
            type="time"
            required
            disabled={busy}
            defaultValue={preferences.morningTime}
          />
        </label>
      )}
      <label className="notification-check">
        <input
          type="checkbox"
          checked={frost}
          disabled={busy}
          onChange={(event) => {
            setCopyMessage('');
            setFrost(event.target.checked);
          }}
        />
        Background frost alerts
      </label>
      {frost && (
        <>
          <small>
            Saving shares these coordinates with your SproutScout server and Open-Meteo so the
            server can check for frost while the app is closed. This is separate from the weather
            settings on this device. Coordinates are rounded to two decimals. A nearby town is fine.
          </small>
          <button
            type="button"
            disabled={busy}
            onClick={(event) => copyWeather(event.currentTarget.form!)}
          >
            Copy weather location and threshold
          </button>
          {copyMessage && <small role="status">{copyMessage}</small>}
          <div className="pair">
            <label>
              Latitude
              <input
                name="latitude"
                type="number"
                required
                disabled={busy}
                min={-90}
                max={90}
                step="any"
                defaultValue={preferences.location?.latitude}
              />
            </label>
            <label>
              Longitude
              <input
                name="longitude"
                type="number"
                required
                disabled={busy}
                min={-180}
                max={180}
                step="any"
                defaultValue={preferences.location?.longitude}
              />
            </label>
          </div>
          <label>
            Frost threshold (°F)
            <input
              name="thresholdF"
              type="number"
              required
              disabled={busy}
              min={-40}
              max={65}
              step="any"
              defaultValue={preferences.thresholdF}
            />
          </label>
        </>
      )}
      <button type="submit" className="primary" disabled={busy}>
        Save notification preferences
      </button>
    </form>
  );
}
