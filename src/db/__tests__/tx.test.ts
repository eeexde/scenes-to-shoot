import type { Db } from '../db';
import { withTx } from '../tx';

function fakeDb(log: string[]): Db {
  const tick = () => new Promise<void>((r) => setTimeout(r, 1));
  return {
    async run(sql) {
      log.push(sql);
      await tick();
    },
    async all() { return []; },
    async get() { return undefined; },
  };
}

describe('withTx serialization', () => {
  it('does not interleave two concurrent transactions on the same Db', async () => {
    const log: string[] = [];
    const db = fakeDb(log);
    const body = (name: string) => async () => {
      log.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, 5));
      await db.run(`work ${name}`);
      log.push(`end ${name}`);
    };
    await Promise.all([withTx(db, body('a')), withTx(db, body('b'))]);
    expect(log).toEqual([
      'BEGIN', 'start a', 'work a', 'end a', 'COMMIT',
      'BEGIN', 'start b', 'work b', 'end b', 'COMMIT',
    ]);
  });
  it('a failing transaction rolls back and does not block the next', async () => {
    const log: string[] = [];
    const db = fakeDb(log);
    const bad = withTx(db, async () => { throw new Error('boom'); });
    const good = withTx(db, async () => 'ok');
    await expect(bad).rejects.toThrow('boom');
    await expect(good).resolves.toBe('ok');
    expect(log).toEqual(['BEGIN', 'ROLLBACK', 'BEGIN', 'COMMIT']);
  });
});
