import { migrate } from '../migrate';
import { makeTestDb } from '../../test/sqliteAdapter';

describe('migrate', () => {
  it('creates tables', async () => {
    const db = makeTestDb();
    await migrate(db);
    const rows = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    );
    const names = rows.map((r) => r.name);
    for (const t of ['cards', 'recipes', 'slots', 'trips', 'trip_recipes', 'clips', 'meta']) {
      expect(names).toContain(t);
    }
  });

  it('is idempotent', async () => {
    const db = makeTestDb();
    await migrate(db);
    await expect(migrate(db)).resolves.toBeUndefined();
    const v = await db.get<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(2);
  });

  it('enforces unique slot position per recipe and cascades deletes', async () => {
    const db = makeTestDb();
    await migrate(db);
    await db.run("INSERT INTO recipes (id, title) VALUES ('r1', 'R')");
    await db.run("INSERT INTO trips (id, name) VALUES ('t1', 'T')");
    await db.run(
      "INSERT INTO slots (id, recipe_id, position, card_id, length_sec) VALUES ('s1','r1',0,'c1',3)",
    );
    await expect(
      db.run(
        "INSERT INTO slots (id, recipe_id, position, card_id, length_sec) VALUES ('s2','r1',0,'c1',3)",
      ),
    ).rejects.toThrow();
    await db.run(
      `INSERT INTO clips (id, trip_id, slot_id, uri, duration_sec, width, height, fps, source, chosen, created_at)
       VALUES ('k1','t1','s1','file:///a.mp4',3,1080,1920,30,'camera',1,1)`,
    );
    await db.run("DELETE FROM recipes WHERE id = 'r1'");
    expect(await db.all('SELECT id FROM slots')).toHaveLength(0);
    expect(await db.all('SELECT id FROM clips')).toHaveLength(0);
  });
});
