import { GrowingPlan } from './garden/GrowingPlan.js';
import { newPlan, growingSteps } from './garden/growing.js';
import { useGardenDate } from './garden/Timeline.js';
import type { Schedule } from './garden/dates.js';
import type { Garden } from '@sproutscout/shared';
declare module '@tanstack/react-router' {
  interface HistoryState {
    growingPlan?: Schedule;
  }
}
import { createPlantSearchIndex } from './plantSearch.js';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ChevronRight, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Chip, EmptyState } from '@sproutscout/ui';
import {
  careFieldNames,
  useHouseholdOverrides,
  useSyncedRows,
  type CareField,
} from '@sproutscout/local-db';
import { Attribution, ZoneContext } from './libraryContext.js';
import {
  resolvePlants,
  missingPlacement,
  categoryLabel,
  fitsUsdaZone,
  formatSpacing,
  loadCatalogIndex,
  loadCatalogPlant,
  type CatalogIndex,
  type CatalogPlant,
} from './catalog-client.js';

import { CareEditor, fieldLabel } from './CareEditor.js';
import { PlantArt } from './PlantArt.js';
import {
  formatGerminationDays,
  formatGerminationTemperature,
  formatPlantingDepth,
  seedingMethodLabel,
} from './seedDetails.js';
import './library.css';

const lightOptions = ['full', 'part_sun', 'part_shade', 'shade'];

function sunLabel(sun: string) {
  return sun === 'full' ? 'Full sun' : categoryLabel(sun);
}

function useLibraryFilters() {
  return useSearch({ from: '/plants' });
}

type LibraryFilters = ReturnType<typeof useLibraryFilters>;
type FilterUpdate = { [Key in keyof LibraryFilters]?: LibraryFilters[Key] | undefined };

function ZonePicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (zone: string) => void;
  label: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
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

export function PlantDetailPage() {
  const { slug } = useParams({ from: '/plants/$slug' });
  return <PlantDetails key={slug} slug={slug} />;
}
function PlantDetails({ slug }: { slug: string }) {
  const filters = useSearch({ from: '/plants/$slug' });
  const { zone: defaultZone } = useContext(ZoneContext);
  const [calendarZone, setCalendarZone] = useState<string>();
  const zone =
    calendarZone ?? (filters.zone === 'all' ? defaultZone : (filters.zone ?? defaultZone));
  const [choosingBed, setChoosingBed] = useState(false);
  const garden = useSyncedRows('gardens')?.find((g) => !g.deletedAt);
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
            <Link to="/plants" search={filters} className="not-found-link">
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
  const seedFields = [
    {
      key: 'daysToGermination',
      label: 'Days to germination',
      value: plant.daysToGermination && formatGerminationDays(plant.daysToGermination),
    },
    {
      key: 'plantingDepthCm',
      label: 'Seed depth',
      value: plant.plantingDepthCm && formatPlantingDepth(plant.plantingDepthCm),
    },
    {
      key: 'germinationTemperatureC',
      label: 'Germination temperature',
      value:
        plant.germinationTemperatureC &&
        formatGerminationTemperature(plant.germinationTemperatureC),
    },
    {
      key: 'seedingMethod',
      label: 'Planting method',
      value: plant.seedingMethod && seedingMethodLabel[plant.seedingMethod],
    },
    { key: 'growthHabit', label: 'Growth habit', value: plant.growthHabit },
    { key: 'heatTolerant', label: 'Heat tolerant', value: plant.heatTolerant },
    { key: 'coldTolerant', label: 'Cold tolerant', value: plant.coldTolerant },
  ].filter(({ value }) => value !== undefined && value !== null);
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
    <section
      className="app-screen library-screen plant-detail"
      aria-labelledby="plant-detail-title"
    >
      <Link to="/plants" search={filters} className="library-control library-back">
        <span aria-hidden="true">←</span> Plant library
      </Link>
      <div className="library-plant-heading">
        <PlantArt plant={slug} size={60} />
        <div>
          {plant.category !== 'unknown' && (
            <p className="app-eyebrow">{categoryLabel(plant.category)}</p>
          )}
          <h1 id="plant-detail-title">{plant.commonName}</h1>
          {plant.botanicalName && <p className="plant-botanical">{plant.botanicalName}</p>}
        </div>
      </div>
      {garden ? (
        <LibraryPlan key={slug} plant={plant} garden={garden} />
      ) : (
        missing.length === 0 && (
          <Button
            type="button"
            className="library-plant-action"
            onClick={() => setChoosingBed(true)}
          >
            <Plus size={19} aria-hidden="true" /> Plant in a bed
          </Button>
        )
      )}
      {choosingBed && <BedChooser plant={plant} onClose={() => setChoosingBed(false)} />}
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
      <section className="library-growing-details" aria-labelledby="growing-details-title">
        <h2 id="growing-details-title">Growing details</h2>
        <div className="plant-detail-grid">
          {careFieldNames.map((key) => {
            const { value, quality } = displayValue(key, plant[key]);
            return (
              <Card key={key} className="plant-detail-field">
                <small>{fieldLabel(key)}</small>
                <strong>{value}</strong>
                <Chip tone={quality === 'not_listed' ? 'neutral' : 'success'}>
                  {categoryLabel(quality)}
                </Chip>
              </Card>
            );
          })}
          {seedFields.map(({ key, label, value: formatted }) => {
            const { value, quality } = displayValue(key, formatted);
            const sources = detail.plant.fieldSources?.[key] ?? [];
            return (
              <Card key={key} className="plant-detail-field">
                <small>{label}</small>
                <strong>{value}</strong>
                <Chip tone={quality === 'not_listed' ? 'neutral' : 'success'}>
                  {categoryLabel(quality)}
                </Chip>
                {sources.map((source, index) => {
                  const hostname = new URL(source).hostname;
                  return (
                    <small key={source} className="plant-field-source">
                      <a
                        href={source}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${label} source ${index + 1} from ${hostname}`}
                      >
                        {hostname}
                      </a>
                    </small>
                  );
                })}
              </Card>
            );
          })}
        </div>
      </section>
      <Card>
        <h2>Planting calendar</h2>
        <ZonePicker label="Planting calendar zone" value={zone} onChange={setCalendarZone} />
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

function LibraryPlan({ plant, garden }: { plant: CatalogPlant; garden: Garden }) {
  const day = useGardenDate(garden);
  const [draft, setDraft] = useState<Schedule>();
  const plan = draft ?? newPlan(plant, garden, day);
  const [review, setReview] = useState(false);
  return (
    <section className="library-growing">
      <h2>Growing plan</h2>
      <p>
        {garden.hardinessZone ? 'Zone ' + garden.hardinessZone + ' · ' : ''}
        {garden.lastSpringFrost
          ? 'Last spring frost ' + garden.lastSpringFrost
          : 'Last spring frost not set'}
      </p>
      <GrowingPlan {...{ plan, plant, garden }} onChange={setDraft} />
      {plant.spacingCm ? (
        <Button
          type="button"
          className="library-plant-action"
          disabled={!!growingSteps(plan, plant, garden).error}
          onClick={() => setReview(true)}
        >
          Review planting <ChevronRight size={19} />
        </Button>
      ) : (
        <p>Add spacing in plant care to place this plant on the map.</p>
      )}
      {review && <BedChooser plant={plant} plan={plan} onClose={() => setReview(false)} />}
    </section>
  );
}
function BedChooser({
  plant,
  onClose,
  plan,
}: {
  plant: CatalogPlant;
  onClose: () => void;
  plan?: Schedule;
}) {
  const gardens = useSyncedRows('gardens');
  const areas = useSyncedRows('areas');
  const garden = gardens?.find((row) => !row.deletedAt);
  const beds = areas?.filter((area) => area.gardenId === garden?.id && !area.deletedAt) ?? [];
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="library-bed-dialog"
      aria-labelledby="library-bed-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="library-dialog-heading">
        <h2 id="library-bed-title">Choose a bed</h2>
        <button
          type="button"
          className="library-control library-add"
          aria-label="Close bed chooser"
          onClick={close}
        >
          <X aria-hidden="true" size={19} />
        </button>
      </div>
      <p>
        Plant {plant.commonName}
        {plan && ' · ' + plan.start}
      </p>
      {!gardens || !areas ? (
        <p role="status">Loading beds…</p>
      ) : beds.length ? (
        <ul className="library-bed-options">
          {beds.map((bed) => (
            <li key={bed.id}>
              <Link
                className="library-control"
                to="/garden/area/$id"
                params={{ id: bed.id }}
                search={{ plant: plant.slug }}
                state={plan ? { growingPlan: plan } : {}}
              >
                {bed.name} <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link className="library-control library-bed-setup" to={garden ? '/garden' : '/onboarding'}>
          {garden ? 'Open your garden to add a bed' : 'Set up my garden'}
        </Link>
      )}
    </dialog>
  );
}
