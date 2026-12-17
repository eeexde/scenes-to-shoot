import type { Db } from './db';
import { MIGRATIONS } from './schema';

/** Applies pending migrations, tracked by PRAGMA user_version. Idempotent. */
export async function migrate(db: Db): Promise<void> {
  await db.run('PRAGMA foreign_keys = ON');
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.run('BEGIN');
    try {
      await db.run(MIGRATIONS[v]);
      await db.run(`PRAGMA user_version = ${v + 1}`);
      await db.run('COMMIT');
    } catch (e) {
      try {
        await db.run('ROLLBACK');
      } catch {
        // ignore: surface the original error
      }
      throw e;
    }
  }
}
