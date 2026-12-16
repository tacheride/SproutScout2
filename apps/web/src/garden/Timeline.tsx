import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Snowflake,
} from 'lucide-react';
import { isoDateSchema, type Garden } from '@sproutscout/shared';
import { create } from 'zustand';
import './timeline.css';

const useTimeline = create<{ date: string | null }>(() => ({ date: null }));
const dayMs = 86_400_000;
const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const dateLabel = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function gardenToday(timezone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((value) => value.type === type)!.value;
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}

export function setGardenDate(iso: string) {
  if (isoDateSchema.safeParse(iso).success) useTimeline.setState({ date: iso });
}

export function useGardenDate(garden: Garden): string {
  const date = useTimeline((state) => state.date);
  return date ?? gardenToday(garden.timezone);
}

export function Timeline({ garden }: { garden: Garden }) {
  const date = useGardenDate(garden);
  const [expanded, expand] = useState(false);
  const [playing, setPlaying] = useState(false);
  const yearText = date.slice(0, 4);
  const year = Number(yearText);
  const start = Date.parse(`${yearText}-01-01`);
  const lastDay = (Date.parse(`${yearText}-12-31`) - start) / dayMs;
  const day = (Date.parse(date) - start) / dayMs;
  const position = (iso: string) => `${((Date.parse(iso) - start) / dayMs / lastDay) * 100}%`;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = Math.min(day + 3, lastDay);
      setGardenDate(new Date(start + next * dayMs).toISOString().slice(0, 10));
      if (next === lastDay) setPlaying(false);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [playing, start, day, lastDay]);

  function changeYear(nextYear: number) {
    const nextDate = `${String(nextYear).padStart(4, '0')}${date.slice(4)}`;
    setPlaying(false);
    setGardenDate(
      isoDateSchema.safeParse(nextDate).success ? nextDate : `${nextDate.slice(0, 8)}28`,
    );
  }

  function togglePlayback() {
    if (!playing && day === lastDay) setGardenDate(`${yearText}-01-01`);
    setPlaying(!playing);
  }

  return (
    <>
      <div className="date-picker">
        <button
          className="date-trigger"
          aria-label={'Garden timeline, ' + dateLabel.format(Date.parse(date)) + ' ' + yearText}
          aria-expanded={expanded}
          aria-controls="garden-scrubber"
          onClick={() => {
            expand(!expanded);
            setPlaying(false);
          }}
        >
          <CalendarDays size={18} />
          {dateLabel.format(Date.parse(date))}
          {yearText !== gardenToday(garden.timezone).slice(0, 4) ? ' ' + yearText : ''}
          <ChevronDown size={16} />
        </button>
      </div>
      <section
        hidden={!expanded}
        id="garden-scrubber"
        className="garden-timeline"
        aria-label="Garden timeline"
      >
        <div className="timeline-controls">
          <button
            type="button"
            className="timeline-play"
            aria-label={playing ? 'Pause timeline' : 'Play timeline'}
            onClick={togglePlayback}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <time dateTime={date}>{dateLabel.format(Date.parse(date))}</time>
          <div className="timeline-year" role="group" aria-label="Timeline year">
            <button
              type="button"
              aria-label="Previous year"
              disabled={year <= 1}
              onClick={() => changeYear(year - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span>{yearText}</span>
            <button
              type="button"
              aria-label="Next year"
              disabled={year >= 9999}
              onClick={() => changeYear(year + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <button
            type="button"
            className="timeline-today"
            onClick={() => {
              setPlaying(false);
              setGardenDate(gardenToday(garden.timezone));
            }}
          >
            Today
          </button>
        </div>
        <div className="timeline-track">
          <input
            type="range"
            aria-label="Garden date"
            aria-valuetext={date}
            min={0}
            max={lastDay}
            value={day}
            onChange={(event) => {
              setPlaying(false);
              setGardenDate(
                new Date(start + event.currentTarget.valueAsNumber * dayMs)
                  .toISOString()
                  .slice(0, 10),
              );
            }}
          />
          <div className="timeline-markers">
            {[
              [garden.lastSpringFrost, 'Last spring frost'],
              [garden.firstFallFrost, 'First fall frost'],
            ].map(([monthDay, name]) => {
              const iso = `${yearText}-${monthDay}`;
              if (!isoDateSchema.safeParse(iso).success) return null;
              const label = `${name}: ${dateLabel.format(Date.parse(iso))}`;
              return (
                <span
                  key={name}
                  role="img"
                  aria-label={label}
                  title={label}
                  style={{ left: position(iso) }}
                >
                  <Snowflake size={12} aria-hidden="true" />
                </span>
              );
            })}
          </div>
          <div className="timeline-months" aria-hidden="true">
            {monthNames.map((month, index) => (
              <span
                key={month}
                style={{ left: position(`${yearText}-${String(index + 1).padStart(2, '0')}-01`) }}
              >
                {month}
              </span>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
