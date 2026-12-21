import type { useHousehold } from '@sproutscout/local-db';
import type { Ulid } from '@sproutscout/shared';

export type TaskHousehold = ReturnType<typeof useHousehold>;
type Members = NonNullable<TaskHousehold>['members'];

export function AssigneeField({
  members,
  value,
  onChange,
  disabled,
}: {
  members: Members;
  value?: Ulid | null;
  onChange?: (id: Ulid | null) => void;
  disabled?: boolean;
}) {
  return (
    <label>
      Assignee
      <select
        name="assignee"
        value={value === undefined ? undefined : (value ?? '')}
        disabled={disabled}
        onChange={
          onChange
            ? (event) => onChange(members.find(({ id }) => id === event.target.value)?.id ?? null)
            : undefined
        }
      >
        <option value="">Unassigned</option>
        {value && !members.some(({ id }) => id === value) && (
          <option value={value} disabled>
            Unavailable member
          </option>
        )}
        {members.map(({ id, displayName }) => (
          <option key={id} value={id}>
            {displayName}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TaskAvatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase();
  return (
    <span className="plan-task-avatar" aria-hidden="true">
      {initials}
    </span>
  );
}

export function CompletionTime({ time, timezone }: { time: string; timezone: string }) {
  const date = new Date(time);
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en', { ...options, timeZone: timezone });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    formatter = new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' });
  }
  return <time dateTime={time}>{formatter.format(date)}</time>;
}
