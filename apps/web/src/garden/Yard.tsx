import { hasPlans } from './blockGeometry.js';
import { useGardenDate } from './Timeline.js';
import {
  dimensions,
  openSpot,
  resized,
  landscape,
  nextName,
  presets,
  type Preset,
} from './landscape.js';
import { PlantArt } from '../PlantArt.js';
import { Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import {
  Plus,
  Minus,
  Trees,
  Footprints,
  House,
  Flower2 as Pot,
  Sun,
  ArrowRight,
  SlidersHorizontal,
  Check,
  RotateCw,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { Area, Garden } from '@sproutscout/shared';
import { newId, useAreas, usePlantings, type AreaDraft } from '@sproutscout/local-db';
import { AreaForm } from './AreaForm.js';
import { HistoryTools, change } from './history.js';
import { Arrows, describe } from './AreaControls.js';
import { YardMap } from './YardMap.js';
import { YardToday } from './YardToday.js';
import { useYardCrops } from './useYardCrops.js';

export function Yard({ garden, metric }: { garden: Garden; metric: boolean }) {
  const rows = useAreas(garden.id);
  const date = useGardenDate(garden);
  const plants = usePlantings(garden.id);
  const areas = rows?.filter((a) => a.gardenId === garden.id && !a.deletedAt) ?? [];
  const [selected, setSelected] = useState(
    () => sessionStorage.getItem('yard-area-' + garden.id) ?? '',
  );
  const [editing, setEditing] = useState(false);
  const { catalog, crops } = useYardCrops(rows, plants, date);
  const [adding, add] = useState(false);
  const [failedAdd, failAdd] = useState(false);
  useEffect(() => {
    if (selected) sessionStorage.setItem('yard-area-' + garden.id, selected);
  }, [selected, garden.id]);
  const [form, setForm] = useState<'add' | 'edit' | null>(null);
  const [wholeYard, setWholeYard] = useState(false);
  const active = areas.find((a) => a.id === selected) ?? areas[0];
  const selectedCrops = active ? (crops.get(active.id) ?? []) : [];
  if (!rows) return <p>Loading areas…</p>;
  const save = async (patch: AreaDraft) => {
    const id = form === 'edit' && active ? active.id : newId();
    const fields: Partial<Area> = { ...patch };
    if (form === 'edit') {
      if (active && hasPlans(active)) {
        if (
          patch.shape !== active.shape ||
          patch.kind !== active.kind ||
          Math.abs(dimensions(active).w - dimensions(patch).w) > 0.01 ||
          Math.abs(dimensions(active).h - dimensions(patch).h) > 0.01
        )
          throw new RangeError(
            'Clear assigned Garden Blocks before resizing or changing this growing area.',
          );
      } else if (active?.blocks) fields.blocks = null;
      delete fields.rotationDeg;
      delete fields.xCm;
      delete fields.yCm;
    }
    await change(form === 'edit' ? 'Area updated' : 'Area added', [
      {
        table: 'areas',
        id,
        patch: {
          ...fields,
          gardenId: garden.id,
          ...(form === 'add' ? openSpot(areas, patch) : {}),
        },
      },
    ]);
    setSelected(id);
    setForm(null);
  };
  async function quickAdd(kind: Preset) {
    if (adding) return;
    add(true);
    failAdd(false);
    try {
      await save(landscape(kind, areas));
      setEditing(true);
      if (kind !== 'pot') setWholeYard(true);
    } catch {
      failAdd(true);
    } finally {
      add(false);
    }
  }
  if (form)
    return (
      <section className="studio setup">
        <h1>{form === 'edit' ? 'Edit area' : 'Add to yard'}</h1>
        {form === 'add' && (
          <section className="quick-landscape">
            <h2>Place on map</h2>
            <div>
              {(
                [
                  ['tree', Trees],
                  ['path', Footprints],
                  ['structure', House],
                  ['pot', Pot],
                ] as const
              ).map(([kind, Icon]) => (
                <button
                  key={kind}
                  disabled={adding}
                  onClick={() => void quickAdd(kind)}
                  aria-label={'Place ' + kind}
                >
                  <Icon />
                  {presets[kind].name}
                </button>
              ))}
            </div>
            <small>Move or resize after placing.</small>
            {failedAdd && <p role="alert">Could not place this object. Try again.</p>}
            <h2>Custom area</h2>
          </section>
        )}
        <AreaForm
          allowBedStyle
          defaultName={(kind) => nextName(kind, areas)}
          {...(form === 'edit' && active ? { initial: active } : {})}
          metric={metric}
          save={save}
          back={() => setForm(null)}
        />
      </section>
    );
  function edit(area: Area, patch: Partial<Area>, label = 'Area moved') {
    void change(label, [{ table: 'areas', id: area.id, patch }]);
  }
  const growing = areas.filter((a) => a.kind === 'bed' || a.kind === 'pot');
  const resizeArea = (factor: number) => {
    if (!active) return;
    const { w, h } = dimensions(active);
    edit(active, resized(active, w * factor, h * factor), 'Object resized');
  };
  return (
    <section className="studio yard" data-editing={editing}>
      <div className="bar">
        <div>
          <h1>{garden.name}</h1>
          <small>
            {garden.hardinessZone ? 'Zone ' + garden.hardinessZone + ' · ' : ''}
            {areas.length} {areas.length === 1 ? 'area' : 'areas'}
          </small>
        </div>
        <button className="add-area" onClick={() => setForm('add')}>
          <Plus />
          Add area
        </button>
      </div>
      <div className="yard-workspace">
        {areas.length === 0 ? (
          <p>Add your first bed, pot, tree or path to start mapping.</p>
        ) : (
          <YardMap
            {...{
              areas,
              growing,
              editing,
              active,
              setSelected,
              crops,
              wholeYard,
              setWholeYard,
              edit,
            }}
          />
        )}
        <div className="yard-side">
          {active && (
            <div className="garden-form area-summary">
              <div className="bar">
                <select
                  aria-label="Selected area"
                  value={active.id}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    if (!growing.some((a) => a.id === e.target.value)) setWholeYard(true);
                  }}
                >
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  className="icon"
                  aria-label="Edit layout"
                  aria-expanded={editing}
                  onClick={() => {
                    setEditing(!editing);
                    if (editing) setWholeYard(false);
                    else if (!growing.includes(active)) setWholeYard(true);
                  }}
                >
                  {editing ? <Check /> : <SlidersHorizontal />}
                </button>
              </div>
              <small>
                {active.sun === 'full' && <Sun size={15} aria-hidden="true" />}{' '}
                {describe(active, metric)}
                {editing ? ' · ' + active.rotationDeg + '°' : ''}
              </small>
              {selectedCrops.length > 0 && (
                <div className="yard-crops" aria-label="Plantings in selected area">
                  {[...new Set(selectedCrops.map((c) => c.name))].map((name) => {
                    const group = selectedCrops.filter((c) => c.name === name);
                    const count = group.reduce((n, c) => n + (c.ghost ? 0 : c.quantity), 0);
                    return (
                      <span key={name}>
                        <PlantArt plant={name + ' ' + group[0]?.botanical} size={25} />
                        {name} × {count || group.reduce((n, c) => n + c.quantity, 0)}
                        {!count ? ' · Out of season' : ''}
                      </span>
                    );
                  })}
                </div>
              )}
              {(selectedCrops.length > 0 ||
                (active.kind !== 'structure' && active.kind !== 'path')) && (
                <Link className="primary" to="/garden/area/$id" params={{ id: active.id }}>
                  {active.kind === 'bed' ? 'Open bed' : 'Open area'}
                  <ArrowRight />
                </Link>
              )}
              {editing && (
                <div className="layout-tools">
                  {hasPlans(active) && (
                    <small>
                      Clear plans in Garden Blocks before resizing or removing this area.
                    </small>
                  )}
                  {active.kind !== 'bed' && !hasPlans(active) && (
                    <div className="row">
                      <button
                        className="icon"
                        aria-label="Shrink object"
                        onClick={() => resizeArea(0.8)}
                      >
                        <Minus />
                      </button>
                      <button
                        className="icon"
                        aria-label="Enlarge object"
                        onClick={() => resizeArea(1.25)}
                      >
                        <Plus />
                      </button>
                      <small>Object size</small>
                    </div>
                  )}
                  <small>Drag to move or use the arrows.</small>
                  <div className="row">
                    <Arrows
                      move={(dx, dy) =>
                        edit(active, { xCm: active.xCm + dx * 30.48, yCm: active.yCm + dy * 30.48 })
                      }
                    />
                    <button
                      className="icon"
                      aria-label="Rotate area"
                      onClick={() =>
                        edit(
                          active,
                          { rotationDeg: (active.rotationDeg + 15) % 360 },
                          'Area rotated',
                        )
                      }
                    >
                      <RotateCw />
                    </button>
                  </div>
                  <div className="row">
                    <button onClick={() => setForm('edit')}>
                      <Pencil />
                      Edit
                    </button>
                    <button
                      className="icon"
                      aria-label="Remove area"
                      disabled={hasPlans(active)}
                      onClick={() =>
                        edit(active, { deletedAt: new Date().toISOString() }, 'Area removed')
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <YardToday
            plantings={plants}
            metric={metric}
            garden={garden}
            areas={areas}
            catalog={catalog}
          />
          <div className="yard-history">
            <HistoryTools />
          </div>
        </div>
      </div>
    </section>
  );
}
