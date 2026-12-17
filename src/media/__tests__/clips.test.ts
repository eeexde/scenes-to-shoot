import { clipsFor } from '../../db/clips';
import type { Db } from '../../db/db';
import { migrate } from '../../db/migrate';
import { saveRecipe } from '../../db/recipes';
import { saveTrip } from '../../db/trips';
import { makeTestDb } from '../../test/sqliteAdapter';
import { discardCachedFile, keepClip, type ClipDeps } from '../clips';

let db: Db;
let n: number;
let deps: ClipDeps & { copies: { from: string; to: string }[]; albumCalls: string[]; removed: string[] };

beforeEach(async () => {
  db = makeTestDb();
  await migrate(db);
  await saveTrip(db, { id: 't1', name: 'T', recipeIds: [] });
  await saveRecipe(db, {
    id: 'r1', title: 'R',
    slots: [{ id: 's1', recipeId: 'r1', position: 0, cardId: 'c1', lengthSec: 4 }],
  });
  n = 0;
  const copies: { from: string; to: string }[] = [];
  const removed: string[] = [];
  const albumCalls: string[] = [];
  deps = {
    copies,
    removed,
    albumCalls,
    db: async () => db,
    newId: () => `clip${++n}`,
    now: () => 1000 + n,
    copyToClips: async (from, name) => {
      copies.push({ from, to: name });
      return `file:///docs/clips/${name}`;
    },
    isInCache: async (uri) => uri.startsWith('file:///cache/'),
    removeFile: async (uri) => {
      removed.push(uri);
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
    expect(c.albumSaved).toBe(true);
    expect(deps.copies).toEqual([{ from: 'file:///cache/a.mp4', to: 'clip1.mp4' }]);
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
    expect(c.albumSaved).toBe(false);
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

  it('probes the source before copying: probe failure leaves no file and no row', async () => {
    deps.probe = async () => {
      throw new Error('bad video');
    };
    await expect(keepClip(args, deps)).rejects.toThrow('bad video');
    expect(deps.copies).toEqual([]);
    expect(await db.all('SELECT id FROM clips')).toEqual([]);
  });

  it('deletes the copied file and leaves no row when the insert fails, and a retry succeeds', async () => {
    const realDb = db;
    let fail = true;
    deps.db = async () => ({
      ...realDb,
      run: async (sql: string, params?: unknown[]) => {
        if (fail && sql.startsWith('INSERT INTO clips')) throw new Error('disk full');
        return realDb.run(sql, params);
      },
    });
    await expect(keepClip(args, deps)).rejects.toThrow('disk full');
    expect(deps.removed).toEqual(['file:///docs/clips/clip1.mp4']);
    expect(deps.albumCalls).toEqual([]);
    expect(await realDb.all('SELECT id FROM clips')).toEqual([]);

    fail = false;
    const c = await keepClip(args, deps); // same source uri still usable
    expect(c).toMatchObject({ id: 'clip2', chosen: true });
    expect(deps.copies[1].from).toBe(args.uri);
  });

  it('copies to the album only after the row exists, then stores the asset id', async () => {
    let rowsAtAlbumTime = -1;
    deps.saveToAlbum = async () => {
      rowsAtAlbumTime = (await db.all('SELECT id FROM clips')).length;
      return 'asset-x';
    };
    await keepClip(args, deps);
    expect(rowsAtAlbumTime).toBe(1);
    const [row] = await clipsFor(db, 't1', 'r1');
    expect(row.albumAssetId).toBe('asset-x');
    expect(deps.removed).toEqual([args.uri]);
  });

  it('deletes a cache source after a successful keep, but never one outside the cache', async () => {
    await keepClip({ ...args, uri: 'file:///cache/Camera/rec.mp4' }, deps);
    expect(deps.removed).toEqual(['file:///cache/Camera/rec.mp4']);

    deps.removed.length = 0;
    await keepClip({ ...args, uri: 'content://media/external/video/42', source: 'gallery' }, deps);
    await keepClip({ ...args, uri: 'file:///storage/emulated/0/DCIM/clip.mp4', source: 'gallery' }, deps);
    expect(deps.removed).toEqual([]);
    expect(deps.log).toHaveBeenCalledWith(expect.stringContaining('outside cache'), expect.anything());
  });
});

describe('discardCachedFile', () => {
  it('deletes only files inside the cache', async () => {
    const removed: string[] = [];
    const d = { isInCache: async (u: string) => u.startsWith('file:///cache/'), removeFile: async (u: string) => { removed.push(u); } };
    await discardCachedFile('file:///cache/take.mp4', d);
    await discardCachedFile('file:///docs/keep.mp4', d);
    expect(removed).toEqual(['file:///cache/take.mp4']);
  });
});
