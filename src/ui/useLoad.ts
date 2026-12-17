import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Db } from '../db/db';
import { getDb } from '../db/instance';

/**
 * Runs `fn` against the shared Db each time the screen gains focus. `fn` must be stable
 * (module-level or wrapped in useCallback). `data` is undefined while loading.
 */
export function useLoad<T>(fn: (db: Db) => Promise<T>): { data: T | undefined; error?: unknown } {
  const [state, setState] = useState<{ data: T | undefined; error?: unknown }>({ data: undefined });
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getDb()
        .then(fn)
        .then((data) => live && setState({ data }))
        .catch((error) => live && setState({ data: undefined, error }));
      return () => {
        live = false;
      };
    }, [fn]),
  );
  return state;
}
