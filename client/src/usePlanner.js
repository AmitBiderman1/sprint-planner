import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/** The server's state, and a way to change it. Requests run one at a time, in order. */
export function usePlanner() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);

  const run = useCallback((request) => {
    waiting.current += 1;
    const result = queue.current.then(request).then(
      (next) => {
        waiting.current -= 1;
        // While more edits wait, keep showing the optimistic state instead of jumping back.
        if (next && !waiting.current) setState(next);
        setError(null);
        return next;
      },
      async (problem) => {
        waiting.current -= 1;
        setError(problem.message);
        const fresh = await api.state().catch(() => null);
        if (fresh) setState(fresh);
        return null;
      },
    );
    queue.current = result;
    return result;
  }, []);

  /** Shows the change at once and sends it. */
  const patch = useCallback((id, fields) => {
    setState((s) => ({ ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, ...fields } : t)) }));
    return run(() => api.patchTicket(id, fields));
  }, [run]);

  /** Remembers notes that were typed, so that they are still there when the retro opens again. */
  const keepNotes = useCallback((sprint, notes) => setState((s) => ({ ...s, notes: { ...s.notes, [sprint]: notes } })), []);

  useEffect(() => { run(api.state); }, [run]);

  return { state, error, clearError: () => setError(null), report: setError, run, patch, keepNotes };
}
