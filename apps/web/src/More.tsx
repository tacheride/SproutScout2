import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Settings2, ChevronRight, CloudOff, CheckCircle2, BookOpen } from 'lucide-react';
import { useProfile, useSyncedRows } from '@sproutscout/local-db';
import { prepareCatalog } from './catalog-client.js';
import Backup from './backup/Backup.js';
import Sync from './sync/Sync.js';
import Weather from './weather/Weather.js';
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
  return (
    <section className="studio more-page">
      <h1>More</h1>
      <Link to="/onboarding" className="profile-link">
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
      <Backup />
      <Sync />
      {garden && (
        <Weather key={garden.id} garden={garden} metric={profile?.units === 'metric'} settings />
      )}
      <section className="garden-form">
        <h2>On this device</h2>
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
