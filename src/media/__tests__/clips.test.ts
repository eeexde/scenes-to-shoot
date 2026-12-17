import { clipsFor } from '../../db/clips';
import type { Db } from '../../db/db';
import { migrate } from '../../db/migrate';
import { saveRecipe } from '../../db/recipes';
import { saveTrip } from '../../db/trips';
import { makeTestDb } from '../../test/sqliteAdapter';
import { keepClip, type ClipDeps } from '../clips';

let db: Db;
let n: number;
let deps: ClipDeps & { moves: { from: string; to: string }[]; albumCalls: string[] };

beforeEach(async () => {
  db = makeTestDb();
  await migrate(db);
  await saveTrip(db, { id: 't1', name: 'T', recipeIds: [] });
  await saveRecipe(db, {
    id: 'r1', title: 'R',
    slots: [{ id: 's1', recipeId: 'r1', position: 0, cardId: 'c1', lengthSec: 4 }],
  });
  n = 0;
  const moves: { from: string; to: string }[] = [];
  const albumCalls: string[] = [];
  deps = {
    moves,
    albumCalls,
    db: async () => db,
    newId: () => `clip${++n}`,
    now: () => 1000 + n,
    moveToClips: async (from, name) => {
      moves.push({ from, to: name });
      return `file:///docs/clips/${name}`;
    },
    probe: async () => ({ durationSec: 4.2, width: 1080, height: 1920, fps: 29.97 }),
    saveToAlbum: async (uri) => {
      albumCalls.push(uri);
      return `asset-${albumCalls.length}`;
    },
    log: jest.fn(),
  };
});

const args = { tripId: 't1', slotId: 's1', uri: 'file:///cache/a.mp4', source: 'camera' as const };

describe('keepClip', () => {
  it('stores the clip as chosen with probed metadata and album asset id', async () => {
    const c = await keepClip(args, deps);
    expect(c).toMatchObject({
      id: 'clip1', uri: 'file:///docs/clips/clip1.mp4', durationSec: 4.2, width: 1080, height: 1920,
      fps: 29.97, source: 'camera', chosen: true, albumAssetId: 'asset-1',
    });
    expect(deps.moves).toEqual([{ from: 'file:///cache/a.mp4', to: 'clip1.mp4' }]);
    expect(deps.albumCalls).toEqual(['file:///docs/clips/clip1.mp4']);
    const [row] = await clipsFor(db, 't1', 'r1');
    expect(row).toMatchObject({ id: 'clip1', chosen: true, albumAssetId: 'asset-1' });
  });

  it('makes a second take chosen and unchooses the first', async () => {
    await keepClip(args, deps);
    await keepClip(args, deps);
    const rows = await clipsFor(db, 't1', 'r1');
    expect(rows.map((r) => [r.id, r.chosen])).toEqual([['clip1', false], ['clip2', true]]);
  });

  it('keeps the clip when the album copy fails (logged, no albumAssetId)', async () => {
    deps.saveToAlbum = async () => {
      throw new Error('no permission');
    };
    const c = await keepClip(args, deps);
    expect(c.albumAssetId).toBeUndefined();
    expect(deps.log).toHaveBeenCalled();
    const [row] = await clipsFor(db, 't1', 'r1');
    expect(row).toMatchObject({ id: 'clip1', chosen: true });
    expect(row.albumAssetId).toBeUndefined();
  });

  it('records gallery clips with source gallery', async () => {
    const c = await keepClip({ ...args, source: 'gallery' }, deps);
    expect(c.source).toBe('gallery');
    const [row] = await clipsFor(db, 't1', 'r1');
    expect(row.source).toBe('gallery');
  });
});
