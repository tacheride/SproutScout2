import { GrowingPlan } from './garden/GrowingPlan.js';
import { newPlan, growingSteps } from './garden/growing.js';
import { useGardenDate } from './garden/Timeline.js';
import type { Schedule } from './garden/dates.js';
import type { Garden } from '@sproutscout/shared';
import { flushSync } from 'react-dom';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { ChevronRight, Plus } from 'lucide-react';
import { useContext, useEffect, useMemo, useState } from 'react';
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
  loadCatalogPlant,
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
import { ZonePicker, BedChooser } from './LibraryControls.js';
import './library.css';

declare module '@tanstack/react-router' {
  interface HistoryState {
    growingPlan?: Schedule;
  }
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
