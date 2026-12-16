import { lazy } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useProfile, useSyncedRows } from '@sproutscout/local-db';
const Setup = lazy(() => import('./Setup.js'));
const Yard = lazy(() => import('./Yard.js').then((m) => ({ default: m.Yard })));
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
      <small>Saved on this device</small>
    </section>
  );
}
