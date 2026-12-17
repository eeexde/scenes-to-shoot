import * as SQLite from 'expo-sqlite';

import { migrate } from './migrate';

export interface Db {
  run(sql: string, params?: unknown[]): Promise<void>;
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>;
}

export { migrate };

export async function openDb(): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync('scenes-to-shoot.db');
  await raw.execAsync('PRAGMA journal_mode = WAL;');
  const db: Db = {
    async run(sql, params = []) {
      // runAsync executes a single statement; param-less SQL may be a multi-statement script.
      if (params.length === 0) await raw.execAsync(sql);
      else await raw.runAsync(sql, params as SQLite.SQLiteBindValue[]);
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return raw.getAllAsync<T>(sql, params as SQLite.SQLiteBindValue[]);
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return (await raw.getFirstAsync<T>(sql, params as SQLite.SQLiteBindValue[])) ?? undefined;
    },
  };
  try {
    await migrate(db);
  } catch (e) {
    await raw.closeAsync();
    throw e;
  }
  return db;
}
