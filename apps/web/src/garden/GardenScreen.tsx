import { Timeline } from './Timeline.js';
import { Yard } from './Yard.js';
import { lazy, useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Sprout, MapPin, Check } from 'lucide-react';
import { monthDaySchema, type Garden } from '@sproutscout/shared';
import {
  saveProfile,
  useProfile,
  useSyncedRows,
  type Profile,
  type AreaDraft,
} from '@sproutscout/local-db';
import { AreaForm } from './AreaForm.js';

const Designer = lazy(() => import('./Designer.js'));
export default function GardenScreen() {
  const profile = useProfile(),
    gardens = useSyncedRows('gardens');
  const path = useLocation({ select: (l) => l.pathname });
  if (profile === undefined || !gardens) return <p role="status">Loading garden…</p>;
  const garden = gardens.find((g) => !g.deletedAt);
  if (path === '/onboarding') return <Setup profile={profile} garden={garden} />;
  if (garden && profile)
    return (
      <>
        {path.startsWith('/garden/area/') ? (
          <Designer
            key={path}
            id={path.split('/').at(-1)!}
            garden={garden}
            metric={profile.units === 'metric'}
          />
        ) : (
          <Yard garden={garden} metric={profile.units === 'metric'} />
        )}
        <Timeline garden={garden} />
      </>
    );
  return (
    <section className="studio welcome">
      <div className="welcome-art" aria-hidden="true">
        <div className="beds">
          <span>🌿</span>
          <span>🍅</span>
          <span>🌱</span>
          <span>🌼</span>
          <span>🌱</span>
          <span>🌿</span>
        </div>
      </div>
      <p className="eyebrow">Your first garden</p>
      <h1>A good day to grow.</h1>
      <p>Map your space, choose what to grow and see how your beds change through the seasons.</p>
      <Link className="primary" to="/onboarding">
        Set up my garden <ArrowRight size={18} />
      </Link>
      <small>Saved on this device · Works offline</small>
    </section>
  );
}
function Setup({ profile, garden }: { profile: Profile | null; garden: Garden | undefined }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [prefs, setPrefs] = useState<Profile>(
    profile ?? { name: '', units: 'imperial', theme: 'dark' },
  );
  const [info, setInfo] = useState({
    name: garden?.name ?? '',
    timezone: garden?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    hardinessZone: garden?.hardinessZone ?? '',
    lastSpringFrost: garden?.lastSpringFrost ?? '',
    firstFallFrost: garden?.firstFallFrost ?? '',
  });
  const input = (key: keyof typeof info, label: string, placeholder: string, required = false) => (
    <label>
      {label}
      <input
        required={required}
        placeholder={placeholder}
        value={info[key]}
        onChange={(e) => setInfo({ ...info, [key]: e.target.value })}
      />
    </label>
  );
  const save = async (area?: AreaDraft) => {
    await saveProfile(
      { ...prefs, name: prefs.name.trim() },
      {
        name: info.name.trim(),
        timezone: info.timezone.trim(),
        hardinessZone: info.hardinessZone.trim().toLowerCase() || null,
        lastSpringFrost: monthDaySchema.nullable().parse(info.lastSpringFrost || null),
        firstFallFrost: monthDaySchema.nullable().parse(info.firstFallFrost || null),
      },
      area,
    );
    await navigate({ to: '/garden' });
  };
  return (
    <section className="studio setup">
      <p className="eyebrow">
        {garden ? 'Garden settings' : 'Getting started'} · {step + 1} of {garden ? 2 : 3}
      </p>
      <h1>{['Your profile', 'Where you grow', 'Your first area'][step]}</h1>
      {step === 2 ? (
        <AreaForm
          metric={prefs.units === 'metric'}
          back={() => setStep(1)}
          save={save}
          submit="Create garden"
        />
      ) : (
        <form
          className="garden-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            if (!step) {
              if (!prefs.name.trim()) return setError('Enter a display name.');
              setStep(1);
              return;
            }
            if (!info.name.trim()) return setError('Enter a garden name.');
            try {
              new Intl.DateTimeFormat('en', { timeZone: info.timezone.trim() });
            } catch {
              return setError('Use a timezone such as America/Chicago.');
            }
            if (
              info.hardinessZone.trim() &&
              !/^(?:[1-9]|1[0-3])[ab]?$/iu.test(info.hardinessZone.trim())
            )
              return setError('Enter a USDA zone from 1 to 13, optionally followed by a or b.');
            if (
              [info.lastSpringFrost, info.firstFallFrost].some(
                (d) => d && !monthDaySchema.safeParse(d).success,
              )
            )
              return setError('Use MM-DD for frost dates, for example 04-15.');
            if (!garden) {
              setStep(2);
              return;
            }
            try {
              await save();
            } catch {
              setError('Could not save settings. Please try again.');
            }
          }}
        >
          {step === 0 ? (
            <>
              <Sprout size={34} />
              <label>
                Display name
                <input
                  required
                  value={prefs.name}
                  onChange={(e) => setPrefs({ ...prefs, name: e.target.value })}
                  placeholder="Your name"
                />
              </label>
              <small>Your local profile stays on this device.</small>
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
          ) : (
            <>
              <MapPin size={28} />
              {input('name', 'Garden name', 'My backyard', true)}
              {input('timezone', 'Timezone', 'America/Chicago', true)}
              <small>Use the timezone where the garden is located.</small>
              {input('hardinessZone', 'USDA zone', 'For example, 7a')}
              <div className="pair">
                {input('lastSpringFrost', 'Last spring frost', 'MM-DD')}
                {input('firstFallFrost', 'First fall frost', 'MM-DD')}
              </div>
              <small>
                Enter month and day as MM-DD. Leave unknown dates or zones blank. You can add them
                later.
              </small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row">
            {step ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(0);
                }}
              >
                Back
              </button>
            ) : (
              <Link to="/garden">Cancel</Link>
            )}
            <button className="primary">
              {garden && step ? 'Save settings' : 'Continue'}
              {garden && step ? <Check /> : <ArrowRight />}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
