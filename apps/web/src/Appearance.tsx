import { useState } from 'react';
import { db, type Profile } from '@sproutscout/local-db';

export function DisplayFields({
  prefs,
  setPrefs,
}: {
  prefs: Profile;
  setPrefs: (next: Profile) => void;
}) {
  return (
    <>
      {' '}
      <label>
        Display units
        <select
          value={prefs.units}
          onChange={(e) =>
            setPrefs({
              ...prefs,
              units: e.target.value === 'metric' ? 'metric' : 'imperial',
            })
          }
        >
          <option value="imperial">Feet and inches</option>
          <option value="metric">Centimeters</option>
        </select>
      </label>
      <label>
        Theme
        <select
          value={prefs.theme}
          onChange={(e) =>
            setPrefs({ ...prefs, theme: e.target.value === 'light' ? 'light' : 'dark' })
          }
        >
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </label>
    </>
  );
}

export function Appearance({ profile }: { profile: Profile }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(next: Profile) {
    setBusy(true);
    try {
      await db.transaction('rw', db.device_state, async () => {
        const row = await db.device_state.get('profile');
        if (!row) throw Error();
        await db.device_state.put({
          key: 'profile',
          value: JSON.stringify({ ...JSON.parse(row.value), theme: next.theme, units: next.units }),
        });
      });
      setMessage('Appearance saved on this device.');
    } catch {
      setMessage('Could not save appearance. Check browser storage.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="garden-form" id="appearance">
      <h2>Appearance</h2>
      <fieldset disabled={busy} className="appearance-fields">
        <DisplayFields prefs={profile} setPrefs={(next) => void change(next)} />
      </fieldset>
      <small role="status">{message || 'Changes apply to this browser.'}</small>
    </section>
  );
}
