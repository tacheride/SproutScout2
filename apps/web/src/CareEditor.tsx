import { useState } from 'react';
import {
  careFields,
  careFieldNames,
  savePlantOverride,
  removePlantOverride,
  type CareField,
  type PlantOverride,
} from '@sproutscout/local-db';
import { Button, Card } from '@sproutscout/ui';
import { categoryLabel } from './catalog-client.js';

const measures = ['spacingCm', 'rowSpacingCm', 'plantHeightCm'];
const numbers = [
  ...measures,
  'daysToMaturity',
  'sowIndoorWeeksBeforeFrost',
  'sowDirectDaysRelativeLastFrost',
  'transplantDaysAfterLastFrost',
];
const flags = ['containerFriendly', 'frostTolerant'];
const options: Partial<Record<CareField, string[]>> = {
  sun: careFields.shape.sun.options,
  lifeCycle: careFields.shape.lifeCycle.options,
  waterNeeds: careFields.shape.waterNeeds.options,
  frostTolerant: ['Yes', 'No'],
  containerFriendly: ['Yes', 'No'],
};
export function fieldLabel(key: string) {
  return categoryLabel(key.replace(/([a-z])([A-Z])/gu, '$1_$2').replace(/_Cm$/u, ' (in)'));
}
export function CareEditor({
  slug,
  field,
  onField,
  rows,
}: {
  slug: string;
  field: CareField;
  onField: (field: CareField) => void;
  rows: PlantOverride[];
}) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const choices = options[field];
  const numeric = numbers.includes(field);
  async function save() {
    const raw = numeric
      ? Number(value) * (measures.includes(field) ? 2.54 : 1)
      : flags.includes(field)
        ? value === 'Yes'
        : value;
    const parsed = careFields.shape[field].safeParse(raw);
    if (!value.trim() || !parsed.success) {
      setError(
        field.startsWith('usda')
          ? 'Enter a zone from 1 to 13, such as 7a.'
          : numeric
            ? 'Enter a valid number for this field.'
            : 'Choose a valid value.',
      );
      return;
    }
    setSaving(true);
    try {
      await savePlantOverride(slug, field, parsed.data);
      setValue('');
      setError('');
    } catch {
      setError('Could not save your change. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card id="care-editor">
      <h2>Your care override</h2>
      <label>
        Field
        <select
          disabled={saving}
          value={field}
          onChange={(event) => onField(careFields.keyof().parse(event.currentTarget.value))}
        >
          {careFieldNames.map((key) => (
            <option key={key} value={key}>
              {fieldLabel(key)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {measures.includes(field) ? 'Your value (inches)' : 'Your value'}
        {choices ? (
          <select
            disabled={saving}
            value={value}
            onChange={(event) => setValue(event.currentTarget.value)}
          >
            <option value="">Choose a value</option>
            {choices.map((item) => (
              <option key={item} value={item}>
                {categoryLabel(item)}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={numeric ? 'number' : 'text'}
            step={numeric ? 'any' : undefined}
            disabled={saving}
            value={value}
            onChange={(event) => setValue(event.currentTarget.value)}
          />
        )}
      </label>
      {error && <p role="alert">{error}</p>}
      <Button disabled={!value.trim() || saving} onClick={() => void save()}>
        Save as yours
      </Button>
      {rows.map((row) => (
        <p key={row.id}>
          <Button
            onClick={() =>
              void removePlantOverride(row.id).catch(() =>
                setError('Could not remove this change.'),
              )
            }
          >
            Remove {fieldLabel(row.field)}
          </Button>
        </p>
      ))}
    </Card>
  );
}
