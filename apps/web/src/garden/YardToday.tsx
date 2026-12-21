import { completionEdits, HarvestSheet } from '../plan/Completion.js';
import { PlantArt } from '../PlantArt.js';
import { type CatalogPlant } from '../catalog-client.js';
import { calendarToday, scheduledTasks } from '@sproutscout/core';
import { Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import { ChevronRight, Circle } from 'lucide-react';
import type { Area, Garden, Task } from '@sproutscout/shared';
import { useHousehold, usePlantings, useGardenTasks } from '@sproutscout/local-db';
import { change } from './history.js';

export function YardToday({
  plantings,
  metric,
  garden,
  areas,
  catalog,
}: {
  garden: Garden;
  areas: Area[];
  metric: boolean;
  catalog: Map<string, CatalogPlant>;
  plantings: ReturnType<typeof usePlantings>;
}) {
  const household = useHousehold();
  const [today, refresh] = useState(() => calendarToday(garden.timezone));
  const tasks = useGardenTasks(garden.id, today, household?.userId);
  useEffect(() => {
    const timer = setInterval(() => refresh(calendarToday(garden.timezone)), 60000);
    return () => clearInterval(timer);
  }, [garden.timezone]);
  const [harvest, setHarvest] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function finish(task: Task, weights?: Map<string, number>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const edits = completionEdits(
        [task],
        today,
        (t) => t.areaId ?? plantings?.find((row) => row.id === t.plantingId)?.areaId ?? null,
        household?.userId ?? null,
        weights,
      );
      await change('Task completed', edits);
      setHarvest(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const due =
    tasks &&
    scheduledTasks(
      tasks.filter(
        (t) => t.gardenId === garden.id && (!t.areaId || areas.some((a) => a.id === t.areaId)),
      ),
      garden.timezone,
      today,
      household?.userId,
    ).filter(({ status }) => status === 'overdue' || status === 'today');
  const byPlanting = new Map(plantings?.map((row) => [row.id, row]));
  const groups = new Map<string, { task: Task; date: string; count: number }>();
  for (const { task, date } of due ?? []) {
    const row = task.plantingId && byPlanting.get(task.plantingId);
    const key = row
      ? JSON.stringify([row.areaId, row.plantId, task.type, task.title, date])
      : task.id;
    const group = groups.get(key);
    if (group) group.count++;
    else if (groups.size < 3) groups.set(key, { task, date, count: 1 });
  }
  return (
    <section className="yard-today">
      <div className="bar">
        <h2>Today</h2>
        <Link to="/plan">
          All tasks <ChevronRight />
        </Link>
      </div>
      {harvest && (
        <HarvestSheet
          tasks={[harvest]}
          metric={metric}
          busy={busy}
          error={failed ? 'Could not complete harvest. Please retry.' : ''}
          close={() => setHarvest(null)}
          save={(weights) => void finish(harvest, weights)}
        />
      )}
      {!due ? (
        <small>Loading tasks…</small>
      ) : due.length === 0 ? (
        <small>You're caught up for today.</small>
      ) : (
        Array.from(groups.values()).map(({ task: t, date, count }) => {
          const row = t.plantingId ? byPlanting.get(t.plantingId) : undefined;
          const area = areas.find((a) => a.id === (row?.areaId ?? t.areaId));
          const plant = row && catalog.get(row.plantId);
          return (
            <div className="today-item" key={t.id}>
              <button
                aria-label={
                  count > 1
                    ? `Complete one of ${count} tasks for ${t.title}`
                    : 'Complete ' + t.title
                }
                disabled={busy}
                className="icon"
                onClick={() => {
                  setFailed(false);
                  if (t.type === 'harvest') setHarvest(t);
                  else void finish(t);
                }}
              >
                <Circle />
              </button>
              <Link className="yard-task" to="/plan" search={{ task: t.id }}>
                <span>
                  {t.title}
                  <small>
                    {[
                      count > 1 && `${count} left`,
                      date < today ? 'Due ' + date : 'Today',
                      area?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {plant ? (
                  <PlantArt plant={plant.commonName + ' ' + plant.botanicalName} />
                ) : (
                  <ChevronRight />
                )}
              </Link>
            </div>
          );
        })
      )}
    </section>
  );
}
