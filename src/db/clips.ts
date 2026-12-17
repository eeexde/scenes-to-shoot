import type { Clip } from '../domain/types';
import type { Db } from './db';
import { withTx } from './tx';

interface ClipRow {
  id: string; trip_id: string; slot_id: string; uri: string; duration_sec: number; width: number;
  height: number; fps: number; source: Clip['source']; chosen: number; album_asset_id: string | null;
  created_at: number;
}

const fromRow = (r: ClipRow): Clip => ({
  id: r.id, tripId: r.trip_id, slotId: r.slot_id, uri: r.uri, durationSec: r.duration_sec,
  width: r.width, height: r.height, fps: r.fps, source: r.source, chosen: r.chosen === 1,
  albumAssetId: r.album_asset_id ?? undefined, createdAt: r.created_at,
});

/** Inserts a clip. If it is chosen, other clips for the same trip and slot are unchosen. */
export async function addClip(db: Db, c: Clip): Promise<void> {
  await withTx(db, async () => {
    if (c.chosen) {
      await db.run('UPDATE clips SET chosen = 0 WHERE trip_id = ? AND slot_id = ?', [c.tripId, c.slotId]);
    }
    await db.run(
      `INSERT INTO clips (id, trip_id, slot_id, uri, duration_sec, width, height, fps, source, chosen,
         album_asset_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [c.id, c.tripId, c.slotId, c.uri, c.durationSec, c.width, c.height, c.fps, c.source,
        c.chosen ? 1 : 0, c.albumAssetId ?? null, c.createdAt],
    );
  });
}

/** Marks a clip chosen and unchooses the others for the same trip and slot. */
export async function chooseClip(db: Db, clipId: string): Promise<void> {
  await withTx(db, async () => {
    const c = await db.get<{ trip_id: string; slot_id: string }>(
      'SELECT trip_id, slot_id FROM clips WHERE id = ?', [clipId]);
    if (!c) throw new Error(`Clip ${clipId} not found`);
    await db.run('UPDATE clips SET chosen = 0 WHERE trip_id = ? AND slot_id = ?', [c.trip_id, c.slot_id]);
    await db.run('UPDATE clips SET chosen = 1 WHERE id = ?', [clipId]);
  });
}

export async function clipsFor(db: Db, tripId: string, recipeId: string): Promise<Clip[]> {
  const rows = await db.all<ClipRow>(
    `SELECT c.* FROM clips c JOIN slots s ON s.id = c.slot_id
     WHERE c.trip_id = ? AND s.recipe_id = ? ORDER BY s.position, c.created_at, c.id`,
    [tripId, recipeId],
  );
  return rows.map(fromRow);
}
