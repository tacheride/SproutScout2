import { fullPhoto } from './photos.js';
import { useEffect, useRef, useState } from 'react';
import { db, newId } from '@sproutscout/local-db';
import { gToLbOz } from '@sproutscout/core';
import type { Ulid } from '@sproutscout/shared';
import { Camera, ImagePlus } from 'lucide-react';
import './journal.css';

export type Photos = Map<Ulid, Blob>;
// Decode before opening the IndexedDB transaction. Store only raster image bytes
// so uploaded files cannot execute active content when opened in a new tab.
export async function preparePhotos(photos: Photos, edge = 2048) {
  const result = new Map<Ulid, ArrayBuffer>();
  for (const [id, file] of photos) {
    const image = new Image();
    const src = URL.createObjectURL(file);
    try {
      image.src = src;
      await image.decode();
      const ratio = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw Error('Cannot resize photo');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Cannot encode photo'))),
          'image/jpeg',
          0.9,
        ),
      );
      result.set(id, await jpeg.arrayBuffer());
    } finally {
      URL.revokeObjectURL(src);
    }
  }
  return result;
}

export function readWeight(
  data: FormData,
  key: string,
  metric: boolean,
  original: number | null = null,
) {
  const lb = String(data.get(key + '-lb') ?? '');
  const value = String(data.get(key) ?? '');
  if (!lb && !value) return null;
  if (metric) return Number(value);
  const ounces = Number(lb) * 16 + Number(value);
  if (original !== null) {
    const previous = gToLbOz(original);
    if (ounces === previous.pounds * 16 + previous.ounces) return original;
  }
  return Math.round(ounces * 28.349523125);
}

export function WeightFields({
  metric,
  name,
  grams = null,
  suffix = '',
}: {
  metric: boolean;
  name: string;
  grams?: number | null;
  suffix?: string;
}) {
  const weight = grams === null ? null : gToLbOz(grams);
  const label = 'Harvest weight (' + (metric ? 'g' : 'oz') + ')';
  return (
    <div className={metric ? '' : 'pair'}>
      {!metric && (
        <label>
          Pounds
          <input
            type="number"
            min="0"
            inputMode="numeric"
            aria-label={'Pounds' + suffix}
            name={name + '-lb'}
            defaultValue={weight?.pounds}
            placeholder="Optional"
          />
        </label>
      )}
      <label>
        {label}
        <input
          name={name}
          aria-label={label + suffix}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          defaultValue={metric ? (grams ?? '') : weight?.ounces}
          placeholder="Optional"
        />
      </label>
    </div>
  );
}

async function previewPhoto(id: Ulid) {
  const cached = await db.photoPreviews.get(id);
  if (cached) return cached.jpeg;
  const jpeg = await db.localPhotos.get(id);
  if (!jpeg) throw Error('Photo missing');
  // Older and newly captured local JPEGs already have a safe offline original.
  const preview = (
    await preparePhotos(new Map([[id, new Blob([jpeg], { type: 'image/jpeg' })]]), 400)
  ).get(id)!;
  await db
    .transaction('rw', [db.localPhotos, db.photoPreviews], async () => {
      if (await db.localPhotos.where(':id').equals(id).count())
        await db.photoPreviews.put({ jpeg: preview, fullBytes: jpeg.byteLength }, id);
    })
    .catch(() => undefined);
  return preview;
}

function PhotoViewer({ id, close }: { id: Ulid; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState('');
  const [failed, fail] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
    let active = true,
      url = '';
    void fullPhoto(id, false)
      .then((file) => {
        if (!active) return;
        url = URL.createObjectURL(new Blob([file], { type: 'image/jpeg' }));
        setSrc(url);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return (
    <dialog className="journal-viewer" aria-label="Full garden photo" ref={ref} onClose={close}>
      <button type="button" onClick={() => ref.current?.close()}>
        Close photo
      </button>
      {src ? (
        <a href={src} target="_blank" rel="noreferrer">
          <img src={src} alt="Full garden photo" />
        </a>
      ) : (
        <p role="status">
          {failed
            ? 'Full photo unavailable. Reconnect and sign in to garden sync, then reopen the photo.'
            : 'Loading full photo…'}
        </p>
      )}
    </dialog>
  );
}

export function Photo({ id, blob }: { id: Ulid; blob?: Blob }) {
  const [src, setSrc] = useState('');
  const [open, show] = useState(false);
  const [failed, fail] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let active = true,
      url = '';
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void (async () => {
          const file = blob ?? new Blob([await previewPhoto(id)], { type: 'image/jpeg' });
          if (active) {
            url = URL.createObjectURL(file);
            setSrc(url);
          }
        })().catch(() => {
          if (active) fail(true);
        });
      },
      { rootMargin: '300px' },
    );
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, blob]);
  const image = <img ref={ref} src={src || undefined} alt="Garden photo" loading="lazy" />;
  if (failed) return <small>Photo unavailable</small>;
  return blob ? (
    <span className="journal-thumb">{image}</span>
  ) : (
    <>
      <button
        type="button"
        className="journal-thumb"
        aria-label="Open full garden photo"
        onClick={() => show(true)}
      >
        {image}
      </button>
      {open && <PhotoViewer id={id} close={() => show(false)} />}
    </>
  );
}

export function PhotoPicker({
  photos,
  update,
}: {
  photos: Photos;
  update: (next: Photos) => void;
}) {
  const [error, setError] = useState('');
  return (
    <div className="journal-picker">
      <div className="row">
        {[false, true].map((camera) => (
          <label className="journal-file" key={String(camera)}>
            {camera ? <Camera /> : <ImagePlus />}
            {camera ? 'Take photo' : 'Add photos'}
            <input
              type="file"
              accept="image/*"
              capture={camera ? 'environment' : undefined}
              multiple={!camera}
              onChange={(e) => {
                const next = new Map(photos);
                setError('');
                for (const file of Array.from(e.target.files ?? [])) {
                  if (!file.type.startsWith('image/') || !file.size) {
                    setError('Choose a nonempty image file.');
                    continue;
                  }
                  next.set(newId(), file);
                }
                update(next);
                e.target.value = '';
              }}
            />
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        {Array.from(photos, ([id, blob]) => (
          <div key={id}>
            <Photo id={id} blob={blob} />
            <button
              type="button"
              onClick={() => {
                const next = new Map(photos);
                next.delete(id);
                update(next);
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
