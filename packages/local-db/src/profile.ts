import { useLiveQuery } from 'dexie-react-hooks';
import { ulid } from 'ulid';
import { ulidSchema, type Area, type Garden } from '@sproutscout/shared';
import { db } from './database.js';
import { getLocalHouseholdId, mutate } from './mutate.js';

export const newId = () => ulidSchema.parse(ulid());
export type Profile = { name: string; units: 'imperial' | 'metric'; theme: 'dark' | 'light' };
export type AreaDraft = Omit<Area, 'gardenId' | 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export function useProfile() {
  return useLiveQuery(async () => {
    const row = await db.device_state.get('profile');
    return row ? (JSON.parse(row.value) as Profile) : null;
  }, []);
}
export async function saveProfile(
  profile: Profile,
  settings: Pick<
    Garden,
    'name' | 'timezone' | 'hardinessZone' | 'lastSpringFrost' | 'firstFallFrost'
  >,
  area?: AreaDraft,
) {
  await db.transaction('rw', [db.device_state, db.gardens, db.areas, db.outbox], async () => {
    const householdId = ulidSchema.parse(await getLocalHouseholdId());
    const existing = await db.gardens
      .where('householdId')
      .equals(householdId)
      .filter((g) => !g.deletedAt)
      .first();
    await db.device_state.put({ key: 'profile', value: JSON.stringify(profile) });
    const garden = await mutate('gardens', existing?.id ?? newId(), {
      ...(!existing ? { latitude: null, longitude: null, frostAlertThresholdC: 1 } : {}),
      ...settings,
      householdId,
    });
    if (area && !existing) await mutate('areas', newId(), { ...area, gardenId: garden.id });
  });
}
