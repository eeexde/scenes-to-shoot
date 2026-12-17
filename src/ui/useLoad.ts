import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Db } from '../db/db';
import { getDb } from '../db/instance';

interface LoadState<T> { data: T | undefined; error?: unknown }

/**
 * Runs `fn` against the shared Db each time the screen gains focus. `fn` must be stable
 * (module-level or wrapped in useCallback). `data` is undefined while loading or on error;
 * `reload` clears the error and runs the loader again.
 */
export function useLoad<T>(fn: (db: Db) => Promise<T>): LoadState<T> & { reload: () => void } {
  const [state, setState] = useState<LoadState<T>>({ data: undefined });
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getDb()
        .then(fn)
        .then((data) => live && setState({ data }))
        .catch((error) => {
          console.warn('useLoad failed', error);
          if (live) setState({ data: undefined, error });
        });
      return () => {
        live = false;
      };
      // `attempt` re-runs the loader on retry.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fn, attempt]),
  );
  const reload = useCallback(() => {
    setState({ data: undefined });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, reload };
}
