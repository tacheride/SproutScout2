import type { Schedule } from './garden/dates.js';
import { Link } from '@tanstack/react-router';
import { ChevronRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useSyncedRows } from '@sproutscout/local-db';
import { type CatalogPlant } from './catalog-client.js';

export function ZonePicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (zone: string) => void;
  label: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="">Any zone</option>
        {Array.from({ length: 13 }, (_, i) => String(i + 1)).map((item) => (
          <option key={item} value={item}>
            Zone {item}
          </option>
        ))}
      </select>
    </label>
  );
}
export function BedChooser({
  plant,
  onClose,
  plan,
}: {
  plant: CatalogPlant;
  onClose: () => void;
  plan?: Schedule;
}) {
  const gardens = useSyncedRows('gardens');
  const areas = useSyncedRows('areas');
  const garden = gardens?.find((row) => !row.deletedAt);
  const beds = areas?.filter((area) => area.gardenId === garden?.id && !area.deletedAt) ?? [];
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="library-bed-dialog"
      aria-labelledby="library-bed-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="library-dialog-heading">
        <h2 id="library-bed-title">Choose a bed</h2>
        <button
          type="button"
          className="library-control library-add"
          aria-label="Close bed chooser"
          onClick={close}
        >
          <X aria-hidden="true" size={19} />
        </button>
      </div>
      <p>
        Plant {plant.commonName}
        {plan && ' · ' + plan.start}
      </p>
      {!gardens || !areas ? (
        <p role="status">Loading beds…</p>
      ) : beds.length ? (
        <ul className="library-bed-options">
          {beds.map((bed) => (
            <li key={bed.id}>
              <Link
                className="library-control"
                to="/garden/area/$id"
                params={{ id: bed.id }}
                search={{ plant: plant.slug }}
                state={plan ? { growingPlan: plan } : {}}
              >
                {bed.name} <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link className="library-control library-bed-setup" to={garden ? '/garden' : '/onboarding'}>
          {garden ? 'Open your garden to add a bed' : 'Set up my garden'}
        </Link>
      )}
    </dialog>
  );
}
