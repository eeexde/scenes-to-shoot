import Database from 'better-sqlite3';

import type { Db } from '../db/db';

/** In-memory Db for Jest, backed by better-sqlite3. */
export function makeTestDb(): Db {
  const raw = new Database(':memory:');
  raw.pragma('foreign_keys = ON');
  return {
    async run(sql, params = []) {
      // Multi-statement scripts (no params) go through exec.
      if (params.length === 0 && sql.trim().replace(/;\s*$/, '').includes(';')) {
        raw.exec(sql);
        return;
      }
      raw.prepare(sql).run(...(params as never[]));
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...(params as never[])) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).get(...(params as never[])) as T | undefined;
    },
  };
}
