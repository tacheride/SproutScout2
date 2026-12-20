import { create } from 'zustand';
import { applyEdits, type Batch, type Edit } from '@sproutscout/local-db';
import { useEffect, useRef } from 'react';
import { History as Clock, Undo2, Redo2 } from 'lucide-react';
interface Command {
  label: string;
  edits: Edit[];
}
interface History {
  past: Command[];
  future: Command[];
  notice: string;
  error: string;
}
export const useHistory = create<History>(() => ({ past: [], future: [], notice: '', error: '' }));
let queue = Promise.resolve();
function run(action: () => Promise<void>) {
  const promise = queue.then(action);
  queue = promise.catch(() =>
    useHistory.setState({ error: 'Changes could not be saved on this device. Please retry.' }),
  );
  return promise;
}
export function change(label: string, edits: Batch) {
  return run(async () => {
    const inverse = await applyEdits(edits);
    useHistory.setState((s) => ({
      past: [...s.past.slice(-99), { label, edits: inverse }],
      future: [],
      notice: label,
      error: '',
    }));
  });
}
export function travel(redo = false) {
  return run(async () => {
    const from = redo ? 'future' : 'past',
      to = redo ? 'past' : 'future';
    const state = useHistory.getState(),
      entry = state[from].at(-1);
    if (!entry) return;
    const inverse = await applyEdits(entry.edits);
    useHistory.setState({
      ...state,
      [from]: state[from].slice(0, -1),
      [to]: [...state[to], { label: entry.label, edits: inverse }],
      notice: '',
      error: '',
    });
  });
}
export function HistoryTools() {
  const sheet = useRef<HTMLDialogElement>(null);
  const { past, future, notice, error } = useHistory();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => useHistory.setState({ notice: '' }), 6000);
    return () => clearTimeout(timer);
  }, [notice, past]);
  return (
    <div className="row">
      <button
        className="icon"
        aria-label="Undo last edit"
        disabled={!past.length}
        onClick={() => void travel()}
      >
        <Undo2 />
      </button>
      <button
        className="icon"
        aria-label="Redo last edit"
        disabled={!future.length}
        onClick={() => void travel(true)}
      >
        <Redo2 />
      </button>
      <button aria-label="Edit history" className="icon" onClick={() => sheet.current?.showModal()}>
        <Clock />
      </button>
      <dialog ref={sheet} className="history-sheet" aria-label="Edit history">
        <div className="bar">
          <h2>Edit history</h2>
          <button onClick={() => sheet.current?.close()}>Close</button>
        </div>
        <p className="muted">Last 100 edits this session, newest first.</p>
        <div className="row">
          <button disabled={!past.length} onClick={() => void travel()}>
            Undo
          </button>
          <button disabled={!future.length} onClick={() => void travel(true)}>
            Redo
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {future.length > 0 && (
          <>
            <h3>Undone</h3>
            <ol>
              {future.map((c, i) => (
                <li key={i}>{c.label}</li>
              ))}
            </ol>
          </>
        )}
        <h3>Applied</h3>
        {past.length ? (
          <ol reversed>
            {[...past].reverse().map((c, i) => (
              <li key={i}>{c.label}</li>
            ))}
          </ol>
        ) : (
          <p>No edits yet.</p>
        )}
      </dialog>
      {error && (
        <p className="garden-toast" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <div className="garden-toast" role="status">
          {notice}
          <button onClick={() => void travel()}>Undo</button>
        </div>
      )}
    </div>
  );
}
