import { openDb, type Db } from './db';
import { seedStarters } from './seed';

let pending: Promise<Db> | undefined;

/** Shared app-wide Db (opened, migrated and starter-seeded once). */
export function getDb(): Promise<Db> {
  pending ??= openDb()
    .then(async (db) => {
      // A failed seed must not block the app; it is retried on the next start.
      await seedStarters(db).catch((e) => console.warn('Starter seed failed', e));
      return db;
    })
    .catch((e) => {
      pending = undefined;
      throw e;
    });
  return pending;
}
