import { openDb, type Db } from './db';

let pending: Promise<Db> | undefined;

/** Shared app-wide Db (opened and migrated once). */
export function getDb(): Promise<Db> {
  pending ??= openDb().catch((e) => {
    pending = undefined;
    throw e;
  });
  return pending;
}
