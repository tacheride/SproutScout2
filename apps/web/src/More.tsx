import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Settings2, ChevronRight, CloudOff, CheckCircle2, BookOpen } from 'lucide-react';
import { useProfile, useSyncedRows } from '@sproutscout/local-db';
import { prepareCatalog } from './catalog-client.js';
import Backup from './backup/Backup.js';
import Sync from './sync/Sync.js';
import Notifications from './notifications/Notifications.js';
import Weather from './weather/Weather.js';
import { Appearance } from './Appearance.js';
import './more.css';
import { Attribution } from './libraryContext.js';
export default function More() {
  const profile = useProfile(),
    garden = useSyncedRows('gardens')?.find((g) => !g.deletedAt);
  const [version, setVersion] = useState<string>();
  const [controlled, setControlled] = useState(!!navigator.serviceWorker?.controller);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setControlled(!!navigator.serviceWorker?.controller);
    navigator.serviceWorker?.addEventListener('controllerchange', sync);
    void prepareCatalog()
      .then((data) => setVersion(data.version))
      .catch(() => setFailed(true));
    return () => navigator.serviceWorker?.removeEventListener('controllerchange', sync);
  }, []);
  const ready = controlled && version;
  // A late profile read must not remount the unit-specific form during an edit.
  const weatherGarden = profile === undefined ? undefined : garden;
  return (
    <section className="studio more-page">
      <h1>More</h1>
      <nav aria-label="Settings sections" className="settings-links">
        <a href="#my-garden">My garden</a>
        {weatherGarden && <a href="#weather">Weather &amp; alerts</a>}
        <a href="#sync">Household</a>
        <a href="#storage">Data &amp; storage</a>
        {profile && <a href="#appearance">Appearance</a>}
        <a href="#about">About</a>
      </nav>
      <Link to="/onboarding" id="my-garden" className="profile-link">
        <Settings2 />
        <span>
          Profile &amp; garden settings
          <small>
            {[
              profile?.name,
              garden?.name,
              garden?.hardinessZone ? 'Zone ' + garden.hardinessZone : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </span>
        <ChevronRight />
      </Link>
      <Sync />
      {weatherGarden && (
        <Weather
          key={weatherGarden.id + profile?.units}
          garden={weatherGarden}
          metric={profile?.units === 'metric'}
          settings
        />
      )}
      {garden && <Notifications gardenId={garden.id} timezone={garden.timezone} />}
      <div id="storage">
        <Backup />
      </div>
      {profile && <Appearance profile={profile} />}
      <section id="about" className="garden-form">
        <h2>About this device</h2>
        <div className="row">
          {ready ? <CheckCircle2 /> : <CloudOff />}
          <strong>{ready ? 'Ready offline' : 'Offline setup incomplete'}</strong>
        </div>
        <p>
          {ready
            ? 'Your garden and plant library can reopen without a connection.'
            : !window.isSecureContext
              ? 'Use HTTPS to enable offline access on your network.'
              : !navigator.serviceWorker
                ? 'This browser does not support offline installation.'
                : failed
                  ? 'Reconnect and reload to finish downloading the plant library.'
                  : 'Waiting for the app and plant library to finish downloading.'}
        </p>
        <small>
          Garden data is saved in this browser for this address. Changing addresses or clearing site
          data can leave your garden behind.
        </small>
      </section>
      <section className="garden-form">
        <div className="row">
          <BookOpen />
          <h2>Plant library</h2>
        </div>
        <Attribution />
        {version && <small>Catalog {version}</small>}
      </section>
    </section>
  );
}
