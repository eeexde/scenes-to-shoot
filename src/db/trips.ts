import type { Trip } from '../domain/types';
import type { Db } from './db';
import { withTx } from './tx';

interface TripRow { id: string; name: string; start_date: string | null; end_date: string | null }

async function load(db: Db, r: TripRow): Promise<Trip> {
  const links = await db.all<{ recipe_id: string }>(
    'SELECT recipe_id FROM trip_recipes WHERE trip_id = ? ORDER BY position',
    [r.id],
  );
  return {
    id: r.id, name: r.name, startDate: r.start_date ?? undefined, endDate: r.end_date ?? undefined,
    recipeIds: links.map((l) => l.recipe_id),
  };
}

export async function saveTrip(db: Db, t: Trip): Promise<void> {
  await withTx(db, async () => {
    await db.run(
      `INSERT INTO trips (id, name, start_date, end_date) VALUES (?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, start_date=excluded.start_date, end_date=excluded.end_date`,
      [t.id, t.name, t.startDate ?? null, t.endDate ?? null],
    );
    await db.run('DELETE FROM trip_recipes WHERE trip_id = ?', [t.id]);
    for (let i = 0; i < t.recipeIds.length; i++) {
      await db.run('INSERT INTO trip_recipes (trip_id, recipe_id, position) VALUES (?,?,?)', [t.id, t.recipeIds[i], i]);
    }
  });
}

export async function getTrip(db: Db, id: string): Promise<Trip | undefined> {
  const r = await db.get<TripRow>('SELECT * FROM trips WHERE id = ?', [id]);
  return r ? load(db, r) : undefined;
}

export async function listTrips(db: Db): Promise<Trip[]> {
  const rows = await db.all<TripRow>('SELECT * FROM trips ORDER BY start_date DESC, name, id');
  return Promise.all(rows.map((r) => load(db, r)));
}
