import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Card, EmptyState, IconButton } from '@sproutscout/ui';
import { useProfile, useSyncedRows } from '@sproutscout/local-db';
import { prepareCatalog } from './catalog-client.js';
import { Attribution, ZoneContext } from './libraryContext.js';
const PlantsPage = lazy(() => import('./Library.js').then((m) => ({ default: m.PlantsPage })));
const PlantDetailPage = lazy(() =>
  import('./Library.js').then((m) => ({ default: m.PlantDetailPage })),
);
const GardenScreen = lazy(() => import('./garden/GardenScreen.js'));
function GardenPage() {
  return (
    <Suspense fallback={<p role="status">Loading garden…</p>}>
      <GardenScreen />
    </Suspense>
  );
}
const rootRoute = createRootRoute({
  component: AppLayout,
  notFoundComponent: NotFoundPage,
});

const gardenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: GardenPage,
});
const plantsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plants',
  component: PlantsPage,
});
const plantDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plants/$slug',
  component: PlantDetailPage,
});
const planRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plan',
  component: PlanPage,
});
const moreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/more',
  component: MorePage,
});

const routeTree = rootRoute.addChildren([
  gardenRoute,
  createRoute({ getParentRoute: () => rootRoute, path: '/garden/area/$id', component: GardenPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/garden', component: GardenPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/onboarding', component: GardenPage }),
  plantsRoute,
  plantDetailRoute,
  planRoute,
  moreRoute,
]);
const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const navigation = [
  { to: '/garden', label: 'Garden', icon: '⌂' },
  { to: '/plants', label: 'Plants', icon: '❋' },
  { to: '/plan', label: 'Plan', icon: '▦' },
  { to: '/more', label: 'More', icon: '☰' },
] as const;

export function GardenApp() {
  const gardens = useSyncedRows('gardens');
  const [selection, setZone] = useState<string>();
  const gardenZone = gardens
    ?.find((garden) => !garden.deletedAt)
    ?.hardinessZone?.match(/^([1-9]|1[0-3])[ab]?$/iu)?.[1];
  const zone = selection ?? gardenZone ?? '';
  return (
    <ZoneContext.Provider value={{ zone, setZone }}>
      <RouterProvider router={router} />
    </ZoneContext.Provider>
  );
}

function AppLayout() {
  const profile = useProfile();
  const [planError, setPlanError] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    void import('./plan/startup.js').then((m) => m.startPlan()).catch(() => setPlanError(true));
    void prepareCatalog().catch(() => {
      /* The library displays a retry action. */
    });
    const updateNetworkStatus = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
    };
  }, []);

  return (
    <div className="garden-app-shell" data-theme={profile?.theme ?? 'dark'}>
      <header className="app-header">
        <Link to="/" className="app-brand" aria-label="SproutScout home">
          <span className="app-brand-mark" aria-hidden="true">
            ✳
          </span>
          <span>
            <strong>SproutScout</strong>
            <small>{profile?.name ?? 'My garden'}</small>
          </span>
        </Link>
        <IconButton label="Garden conditions" className="weather-button">
          ☀
        </IconButton>
      </header>
      {!online && (
        <p className="offline-banner" role="status">
          <span aria-hidden="true">●</span> Offline · Your garden is still here
        </p>
      )}
      <div className="app-content">
        {planError && <p role="alert">Could not refresh recurring tasks. Reload to retry.</p>}
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Outlet />
        </Suspense>
      </div>
      <nav className="app-bottom-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: false }}
            className="app-nav-item"
            activeProps={{ className: 'is-active', 'aria-current': 'page' }}
          >
            <span className="app-nav-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

const Plan = lazy(() => import('./plan/Plan.js'));
function PlanPage() {
  return (
    <Suspense fallback={<p role="status">Loading plan…</p>}>
      <Plan />
    </Suspense>
  );
}

function MorePage() {
  return (
    <section className="app-screen" aria-labelledby="more-title">
      <p className="app-eyebrow">YOUR GARDEN, YOUR WAY</p>
      <div className="screen-heading">
        <div>
          <h1 id="more-title">More</h1>
          <p>Settings and helpful things.</p>
        </div>
      </div>
      <Card>
        <h2>About the plant library</h2>
        <Attribution />
      </Card>
      <Link className="garden-settings-link" to="/onboarding">
        Profile &amp; garden settings →
      </Link>
      <Card className="offline-info">
        <span aria-hidden="true">◉</span>
        <div>
          <strong>Works in your garden, even offline</strong>
          <p>Your plans stay available on this device when you lose your connection.</p>
        </div>
      </Card>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="app-screen">
      <EmptyState
        title="We couldn’t find that garden spot"
        description="Head back to your garden and keep growing."
        action={
          <Link className="not-found-link" to="/">
            Back to garden
          </Link>
        }
      />
    </section>
  );
}
