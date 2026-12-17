import type { Db } from './db';

// One FIFO queue per Db: whole transactions run one at a time, so concurrent
// callers (e.g. UI handlers) can never nest BEGIN. Do not call withTx from inside fn.
const tails = new WeakMap<Db, Promise<unknown>>();

/** Runs fn inside BEGIN/COMMIT; rolls back on error without masking the original error. */
export function withTx<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    await db.run('BEGIN');
    try {
      const result = await fn();
      await db.run('COMMIT');
      return result;
    } catch (e) {
      try {
        await db.run('ROLLBACK');
      } catch {
        // ignore: surface the original error
      }
      throw e;
    }
  };
  const prev = tails.get(db) ?? Promise.resolve();
  const next = prev.then(run, run);
  tails.set(db, next.catch(() => undefined));
  return next;
}
