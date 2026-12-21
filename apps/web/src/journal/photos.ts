import { binding, db, type Binding } from '@sproutscout/local-db';
import { ulidSchema } from '@sproutscout/shared';

export async function fetchPhoto(session: Binding, id: string, small = false) {
  const response = await fetch(
    '/api/photos/' + ulidSchema.parse(id) + (small ? '?size=thumbnail' : ''),
    {
      headers: { 'X-Sprout-Household': session.householdId },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok || response.headers.get('content-type') !== 'image/jpeg')
    throw Error('Could not download a journal photo. Check your connection and sign in again.');
  const jpeg = await response.arrayBuffer();
  const bytes = new Uint8Array(jpeg);
  const fullBytes = Number(response.headers.get('X-Sprout-Photo-Bytes'));
  if (
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes[2] !== 255 ||
    bytes.at(-2) !== 255 ||
    bytes.at(-1) !== 217 ||
    !Number.isSafeInteger(fullBytes) ||
    fullBytes <= 0 ||
    (!small && fullBytes !== jpeg.byteLength)
  )
    throw Error('Incomplete journal photo. Check that the server is up to date.');
  return { jpeg, fullBytes };
}

export async function fullPhoto(id: string, retain: boolean) {
  const local = await db.localPhotos.get(id);
  if (local) return local;
  const session = await binding();
  if (!session || !(await db.photoPreviews.get(id)))
    throw Error('Sign in to garden sync to download full photos.');
  const { jpeg } = await fetchPhoto(session, id);
  await db.transaction('rw', [db.device_state, db.localPhotos, db.photoPreviews], async () => {
    if ((await binding())?.token !== session.token || !(await db.photoPreviews.get(id)))
      throw Error('The garden changed. Try again.');
    if (retain) await db.localPhotos.put(jpeg, id);
  });
  return jpeg;
}

export async function missingPhotos() {
  const [previews, full] = await Promise.all([
    db.photoPreviews.toCollection().primaryKeys(),
    db.localPhotos.toCollection().primaryKeys(),
  ]);
  const saved = new Set(full);
  return previews.filter((id) => !saved.has(id));
}
