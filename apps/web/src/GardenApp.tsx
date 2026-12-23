import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { BookOpen, House, Leaf, ListChecks, Menu } from 'lucide-react';

import { EmptyState } from '@sproutscout/ui';
import { useProfile, useSyncedRows, useSyncEnabled } from '@sproutscout/local-db';
import { prepareCatalog } from './catalog-client.js';
import { ZoneContext } from './libraryContext.js';

const PlantsPage = lazy(() => import('./Library.js').then((m) => ({ default: m.PlantsPage })));
const PlantDetailPage = lazy(() =>
  import('./PlantDetail.js').then((m) => ({ default: m.PlantDetailPage })),
);
const Timeline = lazy(() => import('./garden/Timeline.js').then((m) => ({ default: m.Timeline })));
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
function librarySearch(input: Record<string, unknown>): {
  q?: string;
  category?: string;
  sun?: string;
  zone?: string;
  placeable?: boolean;
} {
  return {
    ...Object.fromEntries(
      ['q', 'category', 'sun', 'zone'].flatMap((k) =>
        typeof input[k] === 'string' || typeof input[k] === 'number' ? [[k, String(input[k])]] : [],
      ),
    ),
    ...(input.placeable === true ? { placeable: true } : {}),
  };
}
const plantsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plants',
  validateSearch: librarySearch,
  component: PlantsPage,
});
const plantDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plants/$slug',
  validateSearch: librarySearch,
  component: PlantDetailPage,
});
const planRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/plan',
  component: PlanPage,
});
const SyncRunner = lazy(() => import('./sync/Sync.js').then((m) => ({ default: m.SyncRunner })));
const Weather = lazy(() => import('./weather/Weather.js'));
const MorePage = lazy(() => import('./More.js'));
const moreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/more',
  component: MorePage,
});

const routeTree = rootRoute.addChildren([
  gardenRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/garden/area/$id',
    validateSearch: (input: Record<string, unknown>): { plant?: string; planting?: string } => ({
      ...(typeof input.plant === 'string' ? { plant: input.plant } : {}),
      ...(typeof input.planting === 'string' ? { planting: input.planting } : {}),
    }),
    component: GardenPage,
  }),
  createRoute({ getParentRoute: () => rootRoute, path: '/garden', component: GardenPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/onboarding', component: GardenPage }),
  plantsRoute,
  plantDetailRoute,
  planRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/journal',
    component: lazy(() => import('./journal/Journal.js')),
  }),
  moreRoute,
]);
const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const navigation = [
  { to: '/garden', label: 'Garden', icon: House },
  { to: '/plants', label: 'Plants', icon: Leaf },
  { to: '/plan', label: 'Plan', icon: ListChecks },
  { to: '/journal', label: 'Journal', icon: BookOpen },
  { to: '/more', label: 'More', icon: Menu },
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
  const syncEnabled = useSyncEnabled();
  const profile = useProfile();
  const garden = useSyncedRows('gardens')?.find((g) => !g.deletedAt);
  const path = useLocation({ select: (l) => l.pathname });
  const isGarden = path === '/' || path === '/garden' || path.startsWith('/garden/');
  useEffect(() => {
    const title = isGarden
      ? 'Garden'
      : path === '/onboarding'
        ? 'Garden setup'
        : path.startsWith('/plants/')
          ? 'Plant details'
          : navigation.find((n) => n.to === path)?.label;
    document.title = (title ? title + ' · ' : '') + 'SproutScout';
  }, [path, isGarden]);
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
        <Link to="/" className="app-brand" aria-label="Sprout Scout home">
          <img width="42" height="42" src="/icons/sprout-192.png" alt="" />
          <strong>Sprout Scout</strong>
        </Link>
        {garden && isGarden ? (
          <Suspense fallback={null}>
            <Timeline key={path} garden={garden} />
          </Suspense>
        ) : (
          profile && <span className="header-profile">{profile.name}</span>
        )}
      </header>
      {!online && (
        <p className="offline-banner" role="status">
          <span aria-hidden="true">●</span> Offline · Using data on this device
        </p>
      )}
      <main className="app-content">
        {syncEnabled && (
          <Suspense fallback={null}>
            <SyncRunner />
          </Suspense>
        )}
        {garden && path !== '/more' && path !== '/onboarding' && (
          <Suspense fallback={null}>
            <Weather key={garden.id} garden={garden} metric={profile?.units === 'metric'} />
          </Suspense>
        )}
        {planError && <p role="alert">Could not refresh recurring tasks. Reload to retry.</p>}
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
      <nav className="app-bottom-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: false }}
            className="app-nav-item"
            activeProps={{ className: 'is-active', 'aria-current': 'page' }}
            {...(path === '/' && item.to === '/garden' ? { 'aria-current': 'page' as const } : {})}
          >
            <span className="app-nav-icon" aria-hidden="true">
              <item.icon size={22} />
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
