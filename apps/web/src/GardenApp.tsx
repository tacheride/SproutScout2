import { flushSync } from 'react-dom';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useParams,
} from '@tanstack/react-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Chip, EmptyState, IconButton } from '@sproutscout/ui';
import {
  useSyncedRows,
  careFieldNames,
  useHouseholdOverrides,
  type CareField,
} from '@sproutscout/local-db';
import {
  resolvePlants,
  missingPlacement,
  categoryLabel,
  createPlantSearchIndex,
  fitsUsdaZone,
  formatSpacing,
  loadCatalogIndex,
  prepareCatalog,
  loadCatalogPlant,
  type CatalogIndex,
  type CatalogPlant,
} from './catalog-client.js';

import { CareEditor, fieldLabel } from './CareEditor.js';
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
  { to: '/', label: 'Garden', icon: '⌂' },
  { to: '/plants', label: 'Plants', icon: '❋' },
  { to: '/plan', label: 'Plan', icon: '▦' },
  { to: '/more', label: 'More', icon: '☰' },
] as const;

const ZoneContext = createContext<{ zone: string; setZone: (value: string) => void }>({
  zone: '',
  setZone: () => undefined,
});
function ZonePicker() {
  const { zone, setZone } = useContext(ZoneContext);
  return (
    <label>
      <span>Fits my USDA zone</span>
      <select value={zone} onChange={(event) => setZone(event.currentTarget.value)}>
        <option value="">Any zone</option>
        {Array.from({ length: 13 }, (_, i) => String(i + 1)).map((item) => (
          <option key={item} value={item}>
            Zone {item}
          </option>
        ))}
      </select>
    </label>
  );
}
function Attribution() {
  return (
    <p>
      Adapted from <a href="https://plants.windrivergreens.com">Wind River Greens</a> and{' '}
      <a href="https://gardentrack.app/data/plant-database/">GardenTrack 2026.07</a> (
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). Families from{' '}
      <a href="https://hosted-datasets.gbif.org/datasets/usda.zip">USDA PLANTS</a> (CC0) and{' '}
      <a href="https://powo.science.kew.org/cite-us">Kew WCVP</a> (
      <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>).
    </p>
  );
}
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
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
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
    <div className="garden-app-shell">
      <header className="app-header">
        <Link to="/" className="app-brand" aria-label="SproutScout home">
          <span className="app-brand-mark" aria-hidden="true">
            ✳
          </span>
          <span>
            <strong>SproutScout</strong>
            <small>My garden</small>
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
        <Outlet />
      </div>
      <nav className="app-bottom-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: item.to === '/' }}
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

function GardenPage() {
  return (
    <section className="app-screen" aria-labelledby="garden-title">
      <p className="app-eyebrow">YOUR GARDEN · EARLY SUMMER</p>
      <div className="screen-heading">
        <div>
          <h1 id="garden-title">A good day to grow.</h1>
          <p>Here’s what’s happening in your garden.</p>
        </div>
        <span className="weather-pill">
          ☀ <span>Sunny</span>
        </span>
      </div>

      <Card className="garden-overview">
        <div className="overview-topline">
          <div>
            <span className="soft-label">BACKYARD</span>
            <h2>Home garden</h2>
          </div>
          <Chip tone="success">Growing well</Chip>
        </div>
        <div
          className="garden-illustration"
          role="img"
          aria-label="Garden map showing two raised beds and a stone path"
        >
          <span className="sun-tag">☀ 6+ hours of sun</span>
          <div className="garden-path" aria-hidden="true" />
          <div className="mini-bed mini-bed-one">
            <strong>Raised bed 1</strong>
            <span>🍅 · 🌿 · 🍅</span>
          </div>
          <div className="mini-bed mini-bed-two">
            <strong>Raised bed 2</strong>
            <span>🥬 · 🥕 · 🌱</span>
          </div>
          <span className="garden-tree" aria-hidden="true">
            🌳
          </span>
        </div>
        <div className="overview-stats">
          <div>
            <strong>2</strong>
            <span>garden beds</span>
          </div>
          <div>
            <strong>18</strong>
            <span>plants growing</span>
          </div>
          <div>
            <strong>4</strong>
            <span>tasks this week</span>
          </div>
        </div>
      </Card>

      <div className="section-heading-row">
        <h2>Quick actions</h2>
        <span>Make it yours</span>
      </div>
      <div className="quick-actions">
        <Link to="/plants" className="quick-action">
          <span className="quick-action-icon">＋</span>
          <strong>Add a plant</strong>
          <small>Find your next favorite</small>
        </Link>
        <Link to="/plan" className="quick-action">
          <span className="quick-action-icon">✓</span>
          <strong>Plan your week</strong>
          <small>Stay ahead of garden care</small>
        </Link>
      </div>

      <div className="section-heading-row">
        <h2>Up next</h2>
        <Link to="/plan" className="text-link">
          See all
        </Link>
      </div>
      <Card className="task-preview">
        <span className="task-date">
          <strong>18</strong>
          <small>JUN</small>
        </span>
        <div className="task-copy">
          <strong>Water the raised beds</strong>
          <small>Morning · Home garden</small>
        </div>
        <span className="task-check" aria-hidden="true">
          ○
        </span>
      </Card>
      <Card className="task-preview">
        <span className="task-date task-date--gold">
          <strong>20</strong>
          <small>JUN</small>
        </span>
        <div className="task-copy">
          <strong>Check Sungold tomatoes</strong>
          <small>Harvest watch · Raised bed 1</small>
        </div>
        <span className="task-check" aria-hidden="true">
          ○
        </span>
      </Card>
      <p className="gentle-note">
        <span aria-hidden="true">✿</span> A little care goes a long way.
      </p>
    </section>
  );
}

function PlantsPage() {
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sun, setSun] = useState('all');
  const { zone } = useContext(ZoneContext);
  const [placeableOnly, setPlaceableOnly] = useState(false);

  useEffect(() => {
    let active = true;
    loadCatalogIndex()
      .then((result) => {
        if (active) setCatalog(result);
      })
      .catch(() => {
        if (active)
          setLoadError('The plant library could not load. Check your connection and try again.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(searchText), 120);
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  const categories = useMemo(
    () => [...new Set((catalog?.plants ?? []).map((plant) => plant.category))].sort(),
    [catalog],
  );
  const overrides = useHouseholdOverrides();
  const search = useMemo(
    () => createPlantSearchIndex(resolvePlants(catalog?.plants ?? [], overrides)),
    [catalog, overrides],
  );
  const filteredPlants = useMemo(() => {
    const searchStartedAt = performance.now();
    let results = search(debouncedSearch);
    performance.measure('sproutscout.catalog.search', {
      start: searchStartedAt,
      end: performance.now(),
    });
    if (category !== 'all') results = results.filter((plant) => plant.category === category);
    if (sun !== 'all') results = results.filter((plant) => plant.sun === sun);
    if (zone) results = results.filter((plant) => fitsUsdaZone(plant, Number(zone)));
    if (placeableOnly) {
      results = results.filter((plant) => missingPlacement(plant).length === 0);
    }
    return results;
  }, [catalog, category, debouncedSearch, placeableOnly, search, sun, zone]);

  return (
    <section className="app-screen" aria-labelledby="plants-title">
      <p className="app-eyebrow">THE PLANT LIBRARY</p>
      <div className="screen-heading">
        <div>
          <h1 id="plants-title">Find your next plant</h1>
          <p>Search varieties and compare growing details.</p>
        </div>
      </div>
      <label className="catalog-search-label" htmlFor="plant-search">
        Search plants
      </label>
      <div className="catalog-search-box">
        <span aria-hidden="true">⌕</span>
        <input
          id="plant-search"
          type="search"
          value={searchText}
          onChange={(event) => setSearchText(event.currentTarget.value)}
          placeholder="Tomato, basil, Solanum…"
          autoComplete="off"
        />
        {searchText && (
          <button type="button" onClick={() => setSearchText('')} aria-label="Clear search">
            ×
          </button>
        )}
      </div>
      <div className="catalog-filter-grid">
        <label>
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {categoryLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Sun</span>
          <select value={sun} onChange={(event) => setSun(event.currentTarget.value)}>
            <option value="all">Any light</option>
            <option value="full">Full sun</option>
            <option value="part_sun">Part sun</option>
            <option value="part_shade">Part shade</option>
            <option value="shade">Shade</option>
          </select>
        </label>
        <ZonePicker />
        <button
          type="button"
          className={`catalog-toggle ${placeableOnly ? 'is-selected' : ''}`}
          aria-pressed={placeableOnly}
          onClick={() => setPlaceableOnly((value) => !value)}
        >
          <span aria-hidden="true">{placeableOnly ? '✓' : '○'}</span> Placeable now
        </button>
      </div>

      <div className="catalog-results-heading" role="status" aria-live="polite">
        <strong>
          {catalog ? `${filteredPlants.length.toLocaleString()} plants` : 'Loading plant library…'}
        </strong>
        {catalog && <small>Catalog {catalog.version}</small>}
      </div>
      {loadError && (
        <EmptyState
          title="Plant library unavailable"
          description={loadError}
          action={<Button onClick={() => window.location.reload()}>Try again</Button>}
        />
      )}
      {catalog && filteredPlants.length === 0 && (
        <EmptyState
          title="No plants match"
          description="Try another search or clear one of the filters."
        />
      )}
      {catalog && filteredPlants.length > 0 && <VirtualPlantList plants={filteredPlants} />}
    </section>
  );
}

function VirtualPlantList({ plants }: { plants: CatalogPlant[] }) {
  const { zone } = useContext(ZoneContext);
  const rowHeight = 84;
  const overscan = 8;
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);
  const viewportRef = useRef<HTMLDivElement>(null);
  const viewport = useMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(
      plants.length,
      Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan,
    );
    return { start, end };
  }, [plants.length, scrollTop, viewportHeight]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    element.scrollTop = 0;
    setScrollTop(0);
    setViewportHeight(element.clientHeight);
    const updateHeight = () => setViewportHeight(element.clientHeight);
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [plants]);

  return (
    <div
      ref={viewportRef}
      className="catalog-scroll-window"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      aria-label="Plant search results"
      role="region"
      tabIndex={0}
    >
      <div style={{ height: viewport.start * rowHeight }} aria-hidden="true" />
      {plants.slice(viewport.start, viewport.end).map((plant) => (
        <Link
          to="/plants/$slug"
          params={{ slug: plant.slug }}
          className="catalog-plant-row"
          key={plant.slug}
        >
          <span className="plant-emoji" aria-hidden="true">
            {plantIcon(plant.category)}
          </span>
          <div className="plant-row-copy">
            <strong>
              <span className="plant-row-name">{plant.commonName}</span>
              {Boolean(plant.yours) && <span className="catalog-plant-kind">Yours</span>}
              <span className="catalog-lifecycle">
                {plant.lifeCycle === 'unknown'
                  ? ' · Not listed'
                  : ` · ${categoryLabel(plant.lifeCycle)}`}
              </span>
            </strong>
            <small>
              {formatSpacing(plant.spacingCm)} ·{' '}
              {plant.daysToMaturity === null ? 'Maturity —' : `${plant.daysToMaturity} days`} ·{' '}
              {zone
                ? fitsUsdaZone(plant, Number(zone))
                  ? 'Fits zone ' + zone
                  : 'Fit not listed'
                : plant.usdaZoneMin && plant.usdaZoneMax
                  ? `Zones ${plant.usdaZoneMin}–${plant.usdaZoneMax}`
                  : 'Zone —'}
            </small>
          </div>
        </Link>
      ))}
      <div
        style={{ height: Math.max(0, (plants.length - viewport.end) * rowHeight) }}
        aria-hidden="true"
      />
    </div>
  );
}

function PlantDetailPage() {
  const { slug } = useParams({ from: '/plants/$slug' });
  return <PlantDetails key={slug} slug={slug} />;
}
function PlantDetails({ slug }: { slug: string }) {
  const { zone } = useContext(ZoneContext);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof loadCatalogPlant>> | null>(null);
  const [error, setError] = useState(false);
  const [field, setField] = useState<CareField>('spacingCm');
  const overrides = useHouseholdOverrides();
  const plantOverrides = useMemo(
    () => (overrides ?? []).filter((item) => item.plantId === slug && item.deletedAt === null),
    [overrides, slug],
  );
  useEffect(() => {
    let active = true;
    void loadCatalogPlant(slug)
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [slug]);
  if (error && !detail)
    return (
      <section className="app-screen">
        <EmptyState
          title="Plant details unavailable"
          description="Check your connection and download the library again."
          action={
            <Link to="/plants" className="not-found-link">
              Back to plants
            </Link>
          }
        />
      </section>
    );
  if (!detail)
    return (
      <section className="app-screen">
        <p role="status">Loading plant details…</p>
      </section>
    );
  const plant = resolvePlants([detail.plant], plantOverrides)[0]!;
  const missing = missingPlacement(plant);
  const calendar = detail.plant.zoneCalendars[zone];
  const labels = {
    indoorSow: 'Sow indoors',
    transplant: 'Transplant',
    directSow: 'Direct sow',
    harvest: 'Harvest',
  };
  const displayValue = (key: string, base: unknown) => {
    const override = Array.isArray(plant.yours) && plant.yours.includes(key);
    const value = base;
    const qualityMap = plant.quality as Record<string, string> | undefined;
    const quality = override
      ? 'yours'
      : (qualityMap?.[key] ?? (value == null || value === '' ? 'missing' : 'source'));
    if (
      value === 'unknown' ||
      value === null ||
      value === undefined ||
      value === '' ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === 'object' && Object.keys(value).length === 0)
    ) {
      return { value: 'Not listed', quality: 'not_listed' };
    }
    if (['spacingCm', 'rowSpacingCm', 'plantHeightCm'].includes(key) && typeof value === 'number') {
      return { value: `${Number((value / 2.54).toFixed(2))} in`, quality };
    }
    return {
      value:
        typeof value === 'boolean'
          ? value
            ? 'Yes'
            : 'No'
          : ['sun', 'waterNeeds', 'lifeCycle'].includes(key)
            ? categoryLabel(String(value))
            : String(value),
      quality,
    };
  };
  return (
    <section className="app-screen plant-detail" aria-labelledby="plant-detail-title">
      <Link to="/plants" className="text-link">
        ← Plant library
      </Link>
      <p className="app-eyebrow">
        {plant.category === 'unknown'
          ? 'CATEGORY NOT LISTED'
          : categoryLabel(plant.category).toUpperCase()}
      </p>
      <h1 id="plant-detail-title">{String(plant.commonName ?? slug)}</h1>
      <p className="plant-botanical">{plant.botanicalName ?? 'Botanical name · Not listed'}</p>
      {missing.length > 0 && (
        <Card>
          <h2>Before you can place this plant</h2>
          <p>
            Missing{' '}
            {missing
              .map((key) => (key === 'spacingCm' ? 'spacing' : 'days to maturity'))
              .join(' and ')}
            .
          </p>
          <Button
            onClick={() => {
              flushSync(() => setField(missing[0]!));
              document.querySelector<HTMLInputElement>('#care-editor input')?.focus();
            }}
          >
            Add missing value
          </Button>
        </Card>
      )}
      <Card>
        <h2>Planting calendar</h2>
        <ZonePicker />
        {!zone ? (
          <p>Choose a zone to see planting windows.</p>
        ) : !calendar ? (
          <p>Not listed</p>
        ) : (
          <>
            <Chip>{categoryLabel(detail.plant.quality.zoneCalendars ?? 'source')}</Chip>
            {Object.entries(labels).map(([key, label]) => {
              const window = calendar[key as keyof typeof labels];
              return (
                <p key={key}>
                  {label} ·{' '}
                  {window?.start || window?.end
                    ? [window.start ?? 'Not listed', window.end ?? 'Not listed'].join(' – ')
                    : 'Not listed'}
                </p>
              );
            })}
          </>
        )}
      </Card>
      <div className="plant-detail-grid">
        {careFieldNames.map((key) => (
          <Card key={key} className="plant-detail-field">
            <small>{fieldLabel(key)}</small>
            <strong>{displayValue(key, plant[key]).value}</strong>
            <Chip
              tone={displayValue(key, plant[key]).quality === 'not_listed' ? 'neutral' : 'success'}
            >
              {categoryLabel(displayValue(key, plant[key]).quality)}
            </Chip>
          </Card>
        ))}
      </div>
      <Card>
        <h2>Growing relationships</h2>
        {detail.relations.length ? (
          detail.relations.map((relation, index) => (
            <p key={index}>
              {String(relation.relation)}: {relation.name}
              {relation.reason ? ` · ${String(relation.reason)}` : ''}
            </p>
          ))
        ) : (
          <p>None listed.</p>
        )}
      </Card>
      <Card>
        <h2>Sources</h2>
        {Array.isArray(plant.sources) && plant.sources.length ? (
          (plant.sources as string[]).map((source) => (
            <p key={source}>
              <a href={source} target="_blank" rel="noreferrer">
                {source}
              </a>
            </p>
          ))
        ) : (
          <p>Not listed</p>
        )}
        <Attribution />
      </Card>
      <CareEditor
        key={slug + field}
        slug={slug}
        field={field}
        onField={setField}
        rows={plantOverrides}
      />
    </section>
  );
}

function plantIcon(category: string): string {
  const icons: Record<string, string> = {
    tomato: '🍅',
    herb: '🌿',
    lettuce: '🥬',
    brassica: '🥦',
    bean: '🫘',
    pepper: '🌶️',
    allium: '🧅',
    corn: '🌽',
    cucumber: '🥒',
    squash: '🎃',
    melon: '🍈',
    eggplant: '🍆',
    'root-vegetable': '🥕',
    flower: '🌼',
    perennial: '🌱',
  };
  return icons[category] ?? '🌱';
}

function PlanPage() {
  return (
    <section className="app-screen" aria-labelledby="plan-title">
      <p className="app-eyebrow">A FEW MINUTES TODAY</p>
      <div className="screen-heading">
        <div>
          <h1 id="plan-title">Garden plan</h1>
          <p>Your next small steps.</p>
        </div>
        <IconButton label="Choose calendar date">▦</IconButton>
      </div>
      <Card className="week-card">
        <div className="week-card-header">
          <div>
            <span className="soft-label">THIS WEEK</span>
            <strong>June 16 – 22</strong>
          </div>
          <Chip tone="success">4 tasks</Chip>
        </div>
        <div className="week-strip">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => (
            <div className={index === 2 ? 'week-day is-today' : 'week-day'} key={`${day}-${index}`}>
              <span>{day}</span>
              <strong>{16 + index}</strong>
              <i aria-hidden="true">{index === 2 || index === 4 ? '•' : ''}</i>
            </div>
          ))}
        </div>
      </Card>
      <div className="section-heading-row">
        <h2>Coming up</h2>
        <span>2 of 4 complete</span>
      </div>
      <Card className="plan-task">
        <span className="plan-task-icon">◌</span>
        <div>
          <strong>Water the raised beds</strong>
          <small>Today · Home garden</small>
        </div>
        <span className="plan-task-due">Today</span>
      </Card>
      <Card className="plan-task">
        <span className="plan-task-icon plan-task-icon--gold">◌</span>
        <div>
          <strong>Check Sungold tomatoes</strong>
          <small>Friday · Harvest watch</small>
        </div>
        <span className="plan-task-due">Jun 20</span>
      </Card>
      <Card className="plan-task">
        <span className="plan-task-icon">◌</span>
        <div>
          <strong>Feed the basil</strong>
          <small>Sunday · Raised bed 1</small>
        </div>
        <span className="plan-task-due">Jun 22</span>
      </Card>
    </section>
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
      <Card className="profile-card">
        <span className="profile-avatar">M</span>
        <div>
          <strong>My garden profile</strong>
          <small>Local profile · On this device</small>
        </div>
        <span aria-hidden="true">›</span>
      </Card>
      <div className="section-heading-row">
        <h2>Garden tools</h2>
      </div>
      <Card className="more-menu">
        <MenuItem icon="⌂" title="Garden spaces" detail="Beds, pots, and growing areas" />
        <MenuItem
          icon="☼"
          title="Weather & growing zone"
          detail="Local conditions and frost dates"
        />
        <MenuItem icon="♧" title="Plant care guide" detail="Tips for a thriving garden" />
        <MenuItem icon="⚙" title="Preferences" detail="Units, reminders, and appearance" />
      </Card>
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

function MenuItem({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return (
    <button type="button" className="menu-item">
      <span className="menu-icon" aria-hidden="true">
        {icon}
      </span>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <span className="menu-arrow" aria-hidden="true">
        ›
      </span>
    </button>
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
