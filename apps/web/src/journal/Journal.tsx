import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { BookOpen, ChartColumn, Pencil, Plus, Scale, X } from 'lucide-react';
import { aggregateYield, calendarToday, formatWeight, type YieldGroup } from '@sproutscout/core';
import {
  newId,
  useProfile,
  useSyncedRows,
  useSyncEnabled,
  useAreas,
  usePlantings,
  useJournalRows,
  useJournalYears,
} from '@sproutscout/local-db';
import {
  isoDateSchema,
  type Area,
  type JournalEntry,
  type Planting,
  type Ulid,
} from '@sproutscout/shared';
import { prepareCatalog } from '../catalog-client.js';
import { change, HistoryTools } from '../garden/history.js';
import {
  Photo,
  PhotoPicker,
  preparePhotos,
  readWeight,
  WeightFields,
  type Photos,
} from './HarvestFields.js';
import '../plan/task-list.css';

type Links = { area: Ulid | null; planting: Ulid | null };
type Choices = { areas: Area[]; plantings: Planting[]; names: Map<string, string> };
function plantingName(p: Planting, names: Choices['names']) {
  return p.label || names.get(p.plantId) || p.plantId;
}
function LocationFields({
  choices: { areas, plantings, names },
  value,
  update,
  filter = false,
}: {
  choices: Choices;
  value: Links;
  update: (v: Links) => void;
  filter?: boolean;
}) {
  return (
    <div className="pair">
      <label>
        Area
        <select
          value={value.area ?? ''}
          onChange={(e) =>
            update({ area: areas.find((a) => a.id === e.target.value)?.id ?? null, planting: null })
          }
        >
          <option value="">{filter ? 'All areas' : 'Whole garden'}</option>
          {areas
            .filter((a) => filter || !a.deletedAt || a.id === value.area)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.deletedAt ? ' (removed)' : ''}
              </option>
            ))}
        </select>
      </label>
      <label>
        Planting
        <select
          value={value.planting ?? ''}
          onChange={(e) => {
            const p = plantings.find((p) => p.id === e.target.value);
            update({ area: p?.areaId ?? value.area, planting: p?.id ?? null });
          }}
        >
          <option value="">{filter ? 'All plantings' : 'None'}</option>
          {plantings
            .filter(
              (p) =>
                (!value.area || value.area === p.areaId) &&
                (filter ||
                  p.id === value.planting ||
                  (!p.deletedAt && !areas.find((a) => a.id === p.areaId)?.deletedAt)),
            )
            .map((p) => (
              <option key={p.id} value={p.id}>
                {plantingName(p, names)} · {areas.find((a) => a.id === p.areaId)?.name} ·{' '}
                {p.transplantDate ?? p.sowDate ?? p.sowIndoorDate} {p.deletedAt ? '(removed)' : ''}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

export function Editor({
  quick,
  entry,
  initial,
  choices,
  metric,
  close,
  gardenId,
  today,
}: {
  quick?: 'Watered' | 'Harvest' | 'Note';
  entry: JournalEntry | null;
  initial: Links;
  choices: Choices;
  metric: boolean;
  close: () => void;
  gardenId: Ulid;
  today: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [links, setLinks] = useState(
    entry ? { area: entry.areaId, planting: entry.plantingId } : initial,
  );
  const [photos, setPhotos] = useState<Photos>(new Map());
  const [kept, setKept] = useState(entry?.photoIds ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function save(data: FormData) {
    const text = String(data.get('note') ?? '').trim();
    const harvestWeightG = readWeight(data, 'weight', metric, entry?.harvestWeightG);
    const photoIds = [...kept, ...photos.keys()];
    if (!text && harvestWeightG === null && !photoIds.length) {
      setError('Add a note, a photo or a harvest weight.');
      return;
    }
    setBusy(true);
    try {
      const date = isoDateSchema.parse(data.get('date'));
      await change(entry ? 'Entry updated' : 'Entry added', [
        {
          table: 'journal_entries',
          id: entry?.id ?? newId(),
          localPhotos: await preparePhotos(photos),
          patch: {
            gardenId,
            date,
            text,
            harvestWeightG,
            ...(entry?.conflictingWeightsG?.length ? { conflictingWeightsG: null } : {}),
            photoIds,
            areaId: links.area,
            plantingId: links.planting,
            deletedAt: null,
          },
        },
      ]);
      close();
    } catch {
      setBusy(false);
      setError(
        'Could not save this entry. Check the date, photo format and available device storage.',
      );
    }
  }
  const title = entry
    ? 'Edit entry'
    : quick === 'Watered'
      ? 'Log watering'
      : quick === 'Harvest'
        ? 'Record harvest'
        : 'New entry';
  return (
    <dialog
      className="plan-task-sheet"
      aria-label={title}
      ref={dialog}
      onClose={close}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      <div className="bar">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close entry" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(new FormData(e.currentTarget));
        }}
      >
        <label>
          Date
          <input required name="date" type="date" defaultValue={entry?.date ?? today} />
        </label>
        <LocationFields choices={choices} value={links} update={setLinks} />
        <label>
          Note
          <textarea
            name="note"
            rows={3}
            defaultValue={entry?.text ?? (quick === 'Note' ? '' : quick)}
            placeholder="What did you notice in the garden?"
          />
        </label>
        {entry?.conflictingWeightsG?.length ? (
          <p role="alert">
            Two devices reported different weights. Check the harvest and save the correct weight to
            resolve this. Reports include{' '}
            {entry.conflictingWeightsG.map((g) => weight(g, metric)).join(' and ')}.
          </p>
        ) : null}
        <WeightFields metric={metric} grams={entry?.harvestWeightG ?? null} name="weight" />
        <div className="row">
          {kept.map((id) => (
            <div key={id}>
              <Photo id={id} />
              <button type="button" onClick={() => setKept(kept.filter((k) => k !== id))}>
                Remove
              </button>
            </div>
          ))}
        </div>
        <PhotoPicker photos={photos} update={setPhotos} />
        {error && <p role="alert">{error}</p>}
        <div className="row">
          {entry && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!window.confirm('Delete this entry and its photos?')) return;
                setBusy(true);
                void change('Entry deleted', [
                  {
                    table: 'journal_entries',
                    id: entry.id,
                    patch: { deletedAt: new Date().toISOString() },
                  },
                ])
                  .then(close)
                  .catch(() => {
                    setBusy(false);
                    setError('Could not delete this entry.');
                  });
              }}
            >
              Delete entry
            </button>
          )}
          <button className="primary" disabled={busy}>
            Save entry
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function weight(grams: number, metric: boolean) {
  return metric
    ? grams.toLocaleString('en', { maximumFractionDigits: 2 }) + ' g'
    : formatWeight(grams);
}
function Totals({
  entries,
  choices,
  metric,
}: {
  entries: JournalEntry[];
  choices: Choices;
  metric: boolean;
}) {
  const [group, setGroup] = useState<YieldGroup>('plant');
  const totals = Array.from(aggregateYield(entries, choices.plantings, group)).sort(
    (a, b) => b[1] - a[1],
  );
  const max = totals[0]?.[1] || 1;
  function label(id: string | null) {
    if (!id) return group === 'plant' ? 'No linked plant' : 'No linked area';
    if (group === 'area') return choices.areas.find((a) => a.id === id)?.name ?? 'Removed area';
    return group === 'plant' ? (choices.names.get(id) ?? id) : id;
  }
  return (
    <section className="garden-form">
      <h2>Harvest totals</h2>
      <div className="row">
        {(['plant', 'area', 'year'] as const).map((g) => (
          <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
            By {g}
          </button>
        ))}
      </div>
      {totals.length ? (
        <table>
          <caption>
            Total harvested ·{' '}
            {weight(
              totals.reduce((sum, [, g]) => sum + g, 0),
              metric,
            )}
          </caption>
          <thead>
            <tr>
              <th scope="col">Grouped by {group}</th>
              <th scope="col">Weight</th>
            </tr>
          </thead>
          <tbody>
            {totals.map(([id, g]) => (
              <tr key={id ?? ''}>
                <th scope="row">
                  {label(id)}
                  <svg aria-hidden="true" width="100%" height="7">
                    <rect
                      width={(100 * g) / max + '%'}
                      height="7"
                      rx="3"
                      fill="var(--shell-green)"
                    />
                  </svg>
                </th>
                <td>{weight(g, metric)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>Add a harvest weight to see totals here.</p>
      )}
    </section>
  );
}

const all: Links = { area: null, planting: null };
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
export default function Journal() {
  const gardens = useSyncedRows('gardens');
  const garden = gardens?.find((g) => !g.deletedAt);
  const areas = useAreas(garden?.id);
  const plantings = usePlantings(garden?.id, undefined, true);
  const synced = useSyncEnabled();
  const years = useJournalYears(garden?.id);
  const [year, setYear] = useState('');
  const [limit, setLimit] = useState(50);
  const profile = useProfile();
  const metric = profile?.units !== 'imperial';
  const [names, setNames] = useState(new Map<string, string>());
  const [filter, setFilter] = useState(all);
  const [stats, setStats] = useState(false);
  const rows = useJournalRows(garden?.id, {
    ...filter,
    year,
    limit: stats ? undefined : limit + 1,
  });
  const more = !stats && rows && rows.length > limit;
  const [editor, setEditor] = useState<JournalEntry | null | undefined>();
  useEffect(() => {
    void prepareCatalog()
      .then((c) => setNames(new Map(c.plants.map((p) => [p.slug, p.commonName]))))
      .catch(() => {
        /* Slugs work offline without the catalog. */
      });
  }, []);
  if (!gardens || !rows || !areas || !plantings || profile === undefined)
    return <p role="status">Loading journal…</p>;
  if (!garden)
    return (
      <section className="studio setup">
        <h1>Garden journal</h1>
        <Link className="primary" to="/onboarding">
          Set up my garden
        </Link>
      </section>
    );
  const gardenAreas = areas.filter((a) => a.gardenId === garden.id);
  const choices = {
    areas: gardenAreas,
    plantings: plantings.filter((p) => gardenAreas.some((a) => a.id === p.areaId)),
    names,
  };
  const entries = more ? rows.slice(0, limit) : rows;
  return (
    <section className="studio journal">
      <div className="bar">
        <div>
          <p className="eyebrow">{garden.name}</p>
          <h1>Garden journal</h1>
        </div>
        <button className="primary" onClick={() => setEditor(null)}>
          <Plus />
          New entry
        </button>
      </div>
      <p className="muted">
        {synced
          ? 'Tap a photo to open it full size. Manage offline photos in More under Garden backup.'
          : 'Entries stay in this browser. Previously synced photos may need a connection to open full size.'}
      </p>
      <div className="row">
        <button aria-pressed={!stats} onClick={() => setStats(false)}>
          <BookOpen />
          Timeline
        </button>
        <button aria-pressed={stats} onClick={() => setStats(true)}>
          <ChartColumn />
          Harvests
        </button>
      </div>
      <LocationFields
        choices={choices}
        value={filter}
        update={(next) => {
          setFilter(next);
          setLimit(50);
        }}
        filter
      />
      {(year || (years?.length ?? 0) > 1) && (
        <label>
          Journal year
          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setLimit(50);
            }}
          >
            <option value="">All years</option>
            {years?.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
      )}
      <div className="bar">
        <small>
          {more ? 'Showing ' : ''}
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </small>
        <HistoryTools />
      </div>
      {stats ? (
        <Totals choices={choices} entries={entries} metric={metric} />
      ) : entries.length ? (
        entries.map((entry) => {
          const planting = choices.plantings.find((p) => p.id === entry.plantingId);
          const area = gardenAreas.find((a) => a.id === entry.areaId);
          return (
            <article key={entry.id} className="garden-form">
              <div className="bar">
                <div>
                  <time className="eyebrow" dateTime={entry.date}>
                    {dateFormat.format(new Date(entry.date))}
                  </time>
                  <h2>
                    {[planting && plantingName(planting, names), area?.name]
                      .filter(Boolean)
                      .join(' · ') || 'Whole garden'}
                  </h2>
                </div>
                <button aria-label="Edit entry" className="icon" onClick={() => setEditor(entry)}>
                  <Pencil />
                </button>
              </div>
              {entry.conflictingWeightsG?.length ? (
                <p role="alert">
                  Check harvest weight. Devices reported{' '}
                  {entry.conflictingWeightsG.map((g) => weight(g, metric)).join(' and ')}. Edit this
                  entry to confirm the weight counted in totals.
                </p>
              ) : null}
              {entry.harvestWeightG !== null && (
                <strong className="row">
                  <Scale /> {weight(entry.harvestWeightG, metric)}
                </strong>
              )}
              {entry.text && <p className="journal-note">{entry.text}</p>}
              {!!entry.photoIds.length && (
                <div className="row">
                  {entry.photoIds.map((id) => (
                    <Photo key={id} id={id} />
                  ))}
                </div>
              )}
            </article>
          );
        })
      ) : (
        <div className="garden-form">
          {filter.area || filter.planting || year ? (
            <>
              <h2>No matching entries</h2>
              <button
                onClick={() => {
                  setFilter(all);
                  setYear('');
                }}
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <h2>Start your garden journal</h2>
              <p>
                Use New entry to record a first sprout, a photo or today’s harvest. Completed
                harvest tasks appear here too.
              </p>
            </>
          )}
        </div>
      )}
      {more && (
        <button type="button" onClick={() => setLimit((n) => n + 50)}>
          Show older entries
        </button>
      )}
      {editor !== undefined && (
        <Editor
          entry={editor}
          initial={filter}
          choices={choices}
          metric={metric}
          gardenId={garden.id}
          today={calendarToday(garden.timezone)}
          close={() => {
            setEditor(undefined);
            setYear('');
            setLimit(50);
            setFilter(all);
            setStats(false);
          }}
        />
      )}
    </section>
  );
}
