import type { Db } from './db';

/** Runs fn inside BEGIN/COMMIT; rolls back on error without masking the original error. */
export async function withTx<T>(db: Db, fn: () => Promise<T>): Promise<T> {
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
}
