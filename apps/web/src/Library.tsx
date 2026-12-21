import { createPlantSearchIndex } from './plantSearch.js';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState } from '@sproutscout/ui';
import { useHouseholdOverrides } from '@sproutscout/local-db';
import { ZoneContext } from './libraryContext.js';
import {
  resolvePlants,
  missingPlacement,
  categoryLabel,
  fitsUsdaZone,
  formatSpacing,
  loadCatalogIndex,
  type CatalogIndex,
  type CatalogPlant,
} from './catalog-client.js';
import { PlantArt } from './PlantArt.js';
import './library.css';
import { ZonePicker, BedChooser } from './LibraryControls.js';

const lightOptions = ['full', 'part_sun', 'part_shade', 'shade'];

function sunLabel(sun: string) {
  return sun === 'full' ? 'Full sun' : categoryLabel(sun);
}

function useLibraryFilters() {
  return useSearch({ from: '/plants' });
}

type LibraryFilters = ReturnType<typeof useLibraryFilters>;
type FilterUpdate = { [Key in keyof LibraryFilters]?: LibraryFilters[Key] | undefined };

export function PlantsPage() {
  const filters = useLibraryFilters();
  const navigate = useNavigate({ from: '/plants' });
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [planting, setPlanting] = useState<CatalogPlant | null>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const { zone: defaultZone } = useContext(ZoneContext);
  const searchText = filters.q ?? '';
  const [debouncedSearch, setDebouncedSearch] = useState(searchText);
  const category = filters.category;
  const sun = filters.sun;
  const zone = filters.zone === 'all' ? '' : (filters.zone ?? defaultZone);
  const placeableOnly = filters.placeable ?? false;

  function updateFilters(update: FilterUpdate) {
    void navigate({
      to: '/plants',
      search: (previous: LibraryFilters) =>
        Object.fromEntries(
          Object.entries({ ...previous, ...update }).filter(([, value]) => value !== undefined),
        ),
      replace: true,
      resetScroll: false,
    });
  }

  const activeFilters = [
    ...(zone
      ? [{ id: 'zone', label: `Zone ${zone}`, remove: () => updateFilters({ zone: 'all' }) }]
      : []),
    ...(category
      ? [
          {
            id: 'category',
            label: categoryLabel(category),
            remove: () => updateFilters({ category: undefined }),
          },
        ]
      : []),
    ...(sun
      ? [{ id: 'sun', label: sunLabel(sun), remove: () => updateFilters({ sun: undefined }) }]
      : []),
    ...(placeableOnly
      ? [
          {
            id: 'placeable',
            label: 'Has spacing and maturity',
            remove: () => updateFilters({ placeable: undefined }),
          },
        ]
      : []),
  ];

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
    if (category) results = results.filter((plant) => plant.category === category);
    if (sun) results = results.filter((plant) => plant.sun === sun);
    if (zone) results = results.filter((plant) => fitsUsdaZone(plant, Number(zone)));
    if (placeableOnly) {
      results = results.filter((plant) => missingPlacement(plant).length === 0);
    }
    return results;
  }, [category, debouncedSearch, placeableOnly, search, sun, zone]);

  return (
    <section className="app-screen library-screen" aria-labelledby="plants-title">
      <div className="screen-heading library-heading">
        <h1 id="plants-title">Plant library</h1>
      </div>
      <div className="library-search-tools">
        <div className="catalog-search-box">
          <Search aria-hidden="true" size={19} />
          <input
            ref={searchInput}
            type="search"
            aria-label="Search plants"
            value={searchText}
            onChange={(event) => updateFilters({ q: event.currentTarget.value || undefined })}
            placeholder="Search plants"
            autoComplete="off"
          />
          {searchText && (
            <button
              type="button"
              className="library-clear-search"
              aria-label="Clear search"
              onClick={() => {
                updateFilters({ q: undefined });
                searchInput.current?.focus();
              }}
            >
              <X aria-hidden="true" size={17} />
            </button>
          )}
        </div>
        <button
          ref={filterButton}
          type="button"
          className="library-control"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal aria-hidden="true" size={17} /> Filters
        </button>
      </div>
      <div className="catalog-filter-grid" id="catalog-filters" hidden={!filtersOpen}>
        <label>
          <span>Category</span>
          <select
            value={category ?? ''}
            onChange={(event) =>
              updateFilters({ category: event.currentTarget.value || undefined })
            }
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {categoryLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Sun</span>
          <select
            value={sun ?? ''}
            onChange={(event) => updateFilters({ sun: event.currentTarget.value || undefined })}
          >
            <option value="">Any light</option>
            {lightOptions.map((option) => (
              <option key={option} value={option}>
                {sunLabel(option)}
              </option>
            ))}
          </select>
        </label>
        <ZonePicker
          label="Fit for my zone"
          value={zone}
          onChange={(value) => updateFilters({ zone: value || 'all' })}
        />
        <button
          type="button"
          className={`catalog-toggle ${placeableOnly ? 'is-selected' : ''}`}
          aria-pressed={placeableOnly}
          onClick={() => updateFilters({ placeable: placeableOnly ? undefined : true })}
        >
          <span aria-hidden="true">{placeableOnly ? '✓' : '○'}</span> Has spacing and maturity
        </button>
      </div>

      {activeFilters.length > 0 && (
        <div className="library-filter-chips" aria-label="Active filters" role="group">
          {activeFilters.map(({ id, label, remove }) => (
            <button
              className="library-control library-filter-chip"
              type="button"
              key={id}
              onClick={() => {
                remove();
                filterButton.current?.focus();
              }}
              aria-label={`Remove ${label} filter`}
            >
              {label} <X size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {!loadError && (
        <div className="catalog-results-heading">
          <strong role="status">
            {catalog
              ? `${filteredPlants.length.toLocaleString()} of ${catalog.count.toLocaleString()} plants`
              : 'Loading plant library…'}
          </strong>
          {activeFilters.length > 0 ? (
            <button
              className="library-control library-quiet"
              type="button"
              onClick={() => {
                updateFilters({
                  category: undefined,
                  sun: undefined,
                  zone: 'all',
                  placeable: undefined,
                });
                filterButton.current?.focus();
              }}
            >
              Show all
            </button>
          ) : (
            defaultZone && (
              <button
                className="library-control library-quiet"
                type="button"
                onClick={() => updateFilters({ zone: undefined })}
              >
                Use garden zone
              </button>
            )
          )}
        </div>
      )}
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
      {catalog && filteredPlants.length > 0 && (
        <VirtualPlantList plants={filteredPlants} filters={filters} onPlant={setPlanting} />
      )}
      {planting && <BedChooser plant={planting} onClose={() => setPlanting(null)} />}
    </section>
  );
}

function VirtualPlantList({
  plants,
  filters,
  onPlant,
}: {
  plants: CatalogPlant[];
  filters: LibraryFilters;
  onPlant: (plant: CatalogPlant) => void;
}) {
  const rowHeight = 72;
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
    const resize = new ResizeObserver(updateHeight);
    resize.observe(element);
    return () => resize.disconnect();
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
      {plants.slice(viewport.start, viewport.end).map((plant) => {
        const metadata = [
          lightOptions.includes(plant.sun) ? sunLabel(plant.sun) : null,
          plant.spacingCm !== null ? formatSpacing(plant.spacingCm) : null,
          plant.daysToMaturity !== null ? `${plant.daysToMaturity} days` : null,
        ].filter(Boolean);
        return (
          <div className="library-result" key={plant.slug}>
            <Link
              to="/plants/$slug"
              params={{ slug: plant.slug }}
              search={filters}
              className="catalog-plant-row"
            >
              <PlantArt plant={plant.slug} size={40} />
              <span className="plant-row-copy">
                <strong>
                  <span className="plant-row-name">{plant.commonName}</span>
                  {Boolean(plant.yours) && <span className="catalog-plant-kind">Yours</span>}
                </strong>
                <small>{metadata.join(' · ') || 'Growing details limited'}</small>
              </span>
            </Link>
            {missingPlacement(plant).length === 0 && (
              <button
                className="library-control library-add"
                type="button"
                aria-label={`Plant ${plant.commonName}`}
                onClick={() => onPlant(plant)}
              >
                <Plus aria-hidden="true" size={19} />
              </button>
            )}
          </div>
        );
      })}
      <div
        style={{ height: Math.max(0, (plants.length - viewport.end) * rowHeight) }}
        aria-hidden="true"
      />
    </div>
  );
}
