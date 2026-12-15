import { createPlantSearchIndex } from './plantSearch.js';
import { flushSync } from 'react-dom';
import { Link, useParams } from '@tanstack/react-router';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Chip, EmptyState } from '@sproutscout/ui';
import { careFieldNames, useHouseholdOverrides, type CareField } from '@sproutscout/local-db';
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
export function PlantsPage() {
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

export function PlantDetailPage() {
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
