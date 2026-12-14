import { create } from 'zustand';
import { applyEdits, type Edit } from '@sproutscout/local-db';
import { useEffect } from 'react';
import { Undo2, Redo2 } from 'lucide-react';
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
export function change(label: string, edits: Edit[]) {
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
