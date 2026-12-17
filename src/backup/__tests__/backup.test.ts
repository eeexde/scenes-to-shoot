import JSZip from 'jszip';

import { getCard, listCards, saveCard } from '../../db/cards';
import { getRecipe, listRecipes, saveRecipe } from '../../db/recipes';
import { listTrips, saveTrip } from '../../db/trips';
import { migrate } from '../../db/migrate';
import type { Db } from '../../db/db';
import type { ShotCard, Trip, VideoRecipe } from '../../domain/types';
import { makeTestDb } from '../../test/sqliteAdapter';
import {
  exportBackup,
  importBackup,
  readEntryBounded,
  decodeUtf8,
  InvalidBackupError,
  UnsupportedBackupError,
  DEFAULT_LIMITS,
  type BackupDeps,
} from '../backup';

const DOC = 'file:///doc/screens/';

function fakeDeps() {
  const files = new Map<string, Uint8Array>();
  const shared: string[] = [];
  const deps: BackupDeps = {
    now: () => new Date(2026, 11, 18, 10, 0, 0),
    readBytes: async (uri) => files.get(uri),
    fileSize: async (uri) => files.get(uri)?.length,
    writeCacheFile: async (name, bytes) => {
      files.set(`file:///cache/${name}`, bytes);
      return `file:///cache/${name}`;
    },
    share: async (uri) => {
      shared.push(uri);
    },
    screenshotUri: async (name) => DOC + name,
    screenshotExists: async (name) => files.has(DOC + name),
    writeScreenshot: async (name, bytes) => {
      files.set(DOC + name, bytes);
    },
    removeScreenshot: async (name) => {
      files.delete(DOC + name);
    },
  };
  return { files, shared, deps };
}

const card = (over: Partial<ShotCard> = {}): ShotCard => ({
  id: 'c1', title: 'Drone reveal', description: 'd', steps: ['a', 'b'], lens: 'ultrawide',
  angle: 'low', move: 'push', light: 'golden', lengthSec: 3, tags: ['x'],
  screenshots: [DOC + 's1.jpg'], link: 'https://example.com', platform: 'instagram', creator: 'me',
  isDraft: false, isStarter: false, createdAt: 1000, ...over,
});

const recipe: VideoRecipe = {
  id: 'r1', title: 'Reel', templateLink: 'https://t.example',
  slots: [
    { id: 's-a', recipeId: 'r1', position: 0, cardId: 'c1', lengthSec: 2 },
    { id: 's-b', recipeId: 'r1', position: 1, cardId: 'c1', lengthSec: 3 },
  ],
};
const trip: Trip = { id: 't1', name: 'Japan', startDate: '2026-01-01', recipeIds: ['r1'] };

async function freshDb(): Promise<Db> {
  const db = makeTestDb();
  await migrate(db);
  return db;
}

async function seeded() {
  const db = await freshDb();
  await saveCard(db, card());
  await saveRecipe(db, recipe);
  await saveTrip(db, trip);
  return db;
}

async function zipWith(entries: Record<string, string | Uint8Array>) {
  const zip = new JSZip();
  for (const [k, v] of Object.entries(entries)) zip.file(k, v);
  return zip.generateAsync({ type: 'uint8array' });
}

const goodData = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ version: 1, exportedAt: 1, cards: [], recipes: [], trips: [], ...over });

async function importBytes(db: Db, bytes: Uint8Array, ctx = fakeDeps()) {
  ctx.files.set('file:///in.zip', bytes);
  return { ctx, run: () => importBackup(db, 'file:///in.zip', ctx.deps) };
}

describe('backup', () => {
  it('exports then imports into an empty DB with identical data', async () => {
    const src = await seeded();
    const a = fakeDeps();
    a.files.set(DOC + 's1.jpg', new Uint8Array([1, 2, 3]));
    const uri = await exportBackup(src, a.deps);
    expect(uri).toBe('file:///cache/scenes-backup-20261218.zip');
    expect(a.shared).toEqual([uri]);

    const zip = await JSZip.loadAsync(a.files.get(uri) as Uint8Array);
    expect(Object.keys(zip.files).sort()).toEqual(['data.json', 'screens/s1.jpg']);
    const data = JSON.parse(await zip.file('data.json')!.async('string'));
    expect(data.cards[0].screenshots).toEqual(['screens/s1.jpg']);

    const dst = await freshDb();
    const b = fakeDeps();
    b.files.set('file:///in.zip', a.files.get(uri) as Uint8Array);
    const res = await importBackup(dst, 'file:///in.zip', b.deps);
    expect(res).toEqual({ cards: 1, recipes: 1, trips: 1 });
    expect(await listCards(dst)).toEqual(await listCards(src));
    expect(await listRecipes(dst)).toEqual(await listRecipes(src));
    expect(await listTrips(dst)).toEqual(await listTrips(src));
    expect([...(b.files.get(DOC + 's1.jpg') as Uint8Array)]).toEqual([1, 2, 3]);
  });

  it('importing twice creates no duplicates', async () => {
    const src = await seeded();
    const a = fakeDeps();
    a.files.set(DOC + 's1.jpg', new Uint8Array([9]));
    const uri = await exportBackup(src, a.deps);
    const dst = await freshDb();
    const b = fakeDeps();
    b.files.set('file:///in.zip', a.files.get(uri) as Uint8Array);
    await importBackup(dst, 'file:///in.zip', b.deps);
    await importBackup(dst, 'file:///in.zip', b.deps);
    expect(await listCards(dst)).toHaveLength(1);
    expect(await listRecipes(dst)).toHaveLength(1);
    expect((await listRecipes(dst))[0].slots).toHaveLength(2);
    expect(await listTrips(dst)).toHaveLength(1);
  });

  it('keeps the newer card (by createdAt) and replaces recipes by id', async () => {
    const dst = await freshDb();
    await saveCard(dst, card({ title: 'Local newer', createdAt: 5000, screenshots: [] }));
    await saveCard(dst, card({ id: 'c2', title: 'Local older', createdAt: 100, screenshots: [] }));
    await saveRecipe(dst, { id: 'r1', title: 'Old title', slots: [] });
    const zip = await zipWith({
      'data.json': goodData({
        cards: [
          card({ title: 'Imported older', createdAt: 1000, screenshots: [] }),
          card({ id: 'c2', title: 'Imported newer', createdAt: 900, screenshots: [] }),
        ],
        recipes: [recipe],
      }),
    });
    const { run } = await importBytes(dst, zip);
    expect(await run()).toEqual({ cards: 1, recipes: 1, trips: 0 });
    expect((await getCard(dst, 'c1'))?.title).toBe('Local newer');
    expect((await getCard(dst, 'c2'))?.title).toBe('Imported newer');
    expect((await getRecipe(dst, 'r1'))?.title).toBe('Reel');
    expect((await getRecipe(dst, 'r1'))?.slots).toHaveLength(2);
  });

  it('rejects a newer version with UnsupportedBackupError', async () => {
    const db = await freshDb();
    const { run } = await importBytes(db, await zipWith({ 'data.json': goodData({ version: 2 }) }));
    await expect(run()).rejects.toBeInstanceOf(UnsupportedBackupError);
  });

  it.each([
    ['not a zip', new Uint8Array([1, 2, 3])],
  ])('rejects %s with InvalidBackupError', async (_n, bytes) => {
    const db = await freshDb();
    const { run } = await importBytes(db, bytes);
    await expect(run()).rejects.toBeInstanceOf(InvalidBackupError);
  });

  it.each([
    ['missing data.json', {}],
    ['bad JSON', { 'data.json': '{nope' }],
    ['missing version', { 'data.json': JSON.stringify({ cards: [], recipes: [], trips: [] }) }],
    ['cards not an array', { 'data.json': goodData({ cards: {} }) }],
    ['bad card', { 'data.json': goodData({ cards: [{ id: 'x' }] }) }],
    ['bad lens', { 'data.json': goodData({ cards: [card({ lens: 'zoom' as never })] }) }],
    ['bad slot', { 'data.json': goodData({ recipes: [{ id: 'r', title: 't', slots: [{ id: 1 }] }] }) }],
    ['bad trip', { 'data.json': goodData({ trips: [{ id: 't', name: 'n', recipeIds: 'r' }] }) }],
    ['non-http card link', { 'data.json': goodData({ cards: [card({ link: 'intent://evil' })] }) }],
    ['unsafe screenshot path', { 'data.json': goodData({ cards: [card({ screenshots: ['screens/../x.jpg'] })] }) }],
    ['trip with unknown recipe', { 'data.json': goodData({ trips: [{ id: 't', name: 'n', recipeIds: ['nope'] }] }) }],
  ])('rejects %s with InvalidBackupError', async (_n, entries) => {
    const db = await freshDb();
    const { run } = await importBytes(db, await zipWith(entries));
    await expect(run()).rejects.toBeInstanceOf(InvalidBackupError);
    expect(await listCards(db)).toEqual([]);
  });

  it.each(['../evil.jpg', 'screens/../../evil.jpg', '/abs/evil.jpg', 'screens/..\\evil.jpg', 'C:/evil.jpg'])(
    'rejects zip-slip entry %s and writes nothing',
    async (name) => {
      const db = await freshDb();
      const ctx = fakeDeps();
      const { run } = await importBytes(db, await zipWith({ 'data.json': goodData(), [name]: 'x' }), ctx);
      await expect(run()).rejects.toBeInstanceOf(InvalidBackupError);
      expect([...ctx.files.keys()].filter((k) => k.includes('evil'))).toEqual([]);
    },
  );

  it('leaves DB and files untouched when the import fails midway', async () => {
    const db = await freshDb();
    const ctx = fakeDeps();
    const zip = await zipWith({
      'data.json': goodData({
        cards: [card()],
        // Two slots at the same position violate UNIQUE(recipe_id, position) -> tx rolls back.
        recipes: [{ ...recipe, slots: [recipe.slots[0], { ...recipe.slots[1], position: 0 }] }],
      }),
      'screens/s1.jpg': new Uint8Array([7]),
    });
    const { run } = await importBytes(db, zip, ctx);
    await expect(run()).rejects.toThrow();
    expect(await listCards(db)).toEqual([]);
    expect(ctx.files.has(DOC + 's1.jpg')).toBe(false);
    expect([...ctx.files.keys()].filter((k) => k.startsWith(DOC))).toEqual([]);
  });

  it('removes newly written screenshots if a later write fails, keeping pre-existing ones', async () => {
    const db = await freshDb();
    const ctx = fakeDeps();
    ctx.files.set(DOC + 'old.jpg', new Uint8Array([0]));
    const real = ctx.deps.writeScreenshot;
    ctx.deps.writeScreenshot = async (n, b) => {
      if (n === 'bad.jpg') throw new Error('disk full');
      await real(n, b);
    };
    const zip = await zipWith({
      'data.json': goodData({
        cards: [card({ screenshots: ['screens/old.jpg', 'screens/s1.jpg', 'screens/bad.jpg'] })],
      }),
      'screens/old.jpg': new Uint8Array([1]),
      'screens/s1.jpg': new Uint8Array([2]),
      'screens/bad.jpg': new Uint8Array([3]),
    });
    const { run } = await importBytes(db, zip, ctx);
    await expect(run()).rejects.toThrow('disk full');
    expect(ctx.files.has(DOC + 's1.jpg')).toBe(false);
    expect((await getCard(db, 'c1'))?.screenshots).toEqual([DOC + 'old.jpg']);
    expect([...(ctx.files.get(DOC + 'old.jpg') as Uint8Array)]).toEqual([0]);
  });

  it('drops screenshot references that have no file in the zip', async () => {
    const db = await freshDb();
    const zip = await zipWith({ 'data.json': goodData({ cards: [card({ screenshots: ['screens/gone.jpg'] })] }) });
    const { run } = await importBytes(db, zip);
    await run();
    expect((await getCard(db, 'c1'))?.screenshots).toEqual([]);
  });

  it('rejects a slot whose card exists neither in the backup nor the DB, and rolls back', async () => {
    const db = await freshDb();
    const zip = await zipWith({ 'data.json': goodData({ cards: [card({ screenshots: [] })], recipes: [{ ...recipe, slots: [{ ...recipe.slots[0], cardId: 'ghost' }] }] }) });
    const { run } = await importBytes(db, zip);
    await expect(run()).rejects.toBeInstanceOf(InvalidBackupError);
    expect(await listCards(db)).toEqual([]);
    expect(await listRecipes(db)).toEqual([]);
  });

  it('accepts a slot whose card is already in the local DB', async () => {
    const db = await freshDb();
    await saveCard(db, card({ screenshots: [] }));
    const { run } = await importBytes(db, await zipWith({ 'data.json': goodData({ recipes: [recipe] }) }));
    await expect(run()).resolves.toEqual({ cards: 0, recipes: 1, trips: 0 });
  });

  describe('bounded inflation (forged headers)', () => {
    async function bigZip() {
      const zip = new JSZip();
      zip.file('data.json', goodData());
      zip.file('screens/a.jpg', new Uint8Array(2_000_000));
      const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
      return loaded;
    }

    it('stops inflating early when the real size exceeds the cap', async () => {
      const entry = (await bigZip()).file('screens/a.jpg') as JSZip.JSZipObject;
      const progress = { bytes: 0 };
      await expect(readEntryBounded(entry, 1000, { left: 1e9 }, progress)).rejects.toBeInstanceOf(InvalidBackupError);
      expect(progress.bytes).toBeLessThan(1000 + 1_000_000);
      expect(progress.bytes).toBeLessThan(2_000_000);
    });

    it('stops when the shared archive budget runs out', async () => {
      const entry = (await bigZip()).file('screens/a.jpg') as JSZip.JSZipObject;
      await expect(readEntryBounded(entry, 1e9, { left: 1000 })).rejects.toBeInstanceOf(InvalidBackupError);
    });

    function forge(mutate: (data: { uncompressedSize?: unknown }, name: string) => void) {
      const real = JSZip.loadAsync.bind(JSZip);
      return jest.spyOn(JSZip, 'loadAsync').mockImplementation(async (d) => {
        const z = await real(d as never);
        for (const e of Object.values(z.files)) mutate((e as never as { _data: { uncompressedSize?: unknown } })._data, e.name);
        return z;
      });
    }

    it('rejects a screenshot whose declared size is small but real content is huge', async () => {
      const spy = forge((d, name) => { if (name === 'screens/a.jpg') d.uncompressedSize = 10; });
      try {
        const db = await freshDb();
        const ctx = fakeDeps();
        const zip = new JSZip();
        zip.file('data.json', goodData({ cards: [card({ screenshots: ['screens/a.jpg'] })] }));
        zip.file('screens/a.jpg', new Uint8Array(2_000_000));
        ctx.files.set('file:///in.zip', await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
        const limits = { ...DEFAULT_LIMITS, screenshotBytes: 1000 };
        await expect(importBackup(db, 'file:///in.zip', ctx.deps, limits)).rejects.toBeInstanceOf(InvalidBackupError);
        expect([...ctx.files.keys()].filter((k) => k.startsWith(DOC))).toEqual([]);
        expect((await getCard(db, 'c1'))?.screenshots).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    });

    it('rejects data.json whose declared size is small but real content exceeds the cap', async () => {
      const spy = forge((d, name) => { if (name === 'data.json') d.uncompressedSize = 10; });
      try {
        const db = await freshDb();
        const bytes = await zipWith({ 'data.json': goodData({ pad: 'x'.repeat(100_000) }) });
        const ctx = fakeDeps();
        ctx.files.set('file:///in.zip', bytes);
        const limits = { ...DEFAULT_LIMITS, dataJsonBytes: 1000 };
        await expect(importBackup(db, 'file:///in.zip', ctx.deps, limits)).rejects.toBeInstanceOf(InvalidBackupError);
      } finally {
        spy.mockRestore();
      }
    });

    it('fails closed when the declared size is missing', async () => {
      const spy = forge((d) => { delete d.uncompressedSize; });
      try {
        const { run } = await importBytes(await freshDb(), await zipWith({ 'data.json': goodData() }));
        await expect(run()).rejects.toBeInstanceOf(InvalidBackupError);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('without a global TextDecoder (Hermes)', () => {
    const saved = globalThis.TextDecoder;
    beforeEach(() => {
      // @ts-expect-error simulate a runtime with no TextDecoder
      delete globalThis.TextDecoder;
    });
    afterEach(() => {
      globalThis.TextDecoder = saved;
    });

    it('decodes multi-byte UTF-8 and tolerates invalid bytes', () => {
      const text = 'café ✓ 🎬';
      expect(decodeUtf8(new Uint8Array(Buffer.from(text, 'utf8')))).toBe(text);
      expect(decodeUtf8(new Uint8Array([0x61, 0xff, 0xe2, 0x82, 0x62]))).toBe('a\ufffd\ufffd\ufffdb');
    });

    it('still imports a data.json with non-ASCII text', async () => {
      const db = await freshDb();
      const zip = await zipWith({
        'data.json': goodData({ cards: [card({ title: 'Café ✓ 🎬', screenshots: [] })] }),
      });
      const { run } = await importBytes(db, zip);
      await expect(run()).resolves.toMatchObject({ cards: 1 });
      expect((await getCard(db, 'c1'))?.title).toBe('Café ✓ 🎬');
    });
  });

  describe('size limits', () => {
    const small = { ...DEFAULT_LIMITS };
    async function expectTooBig(entries: Record<string, string | Uint8Array>, limits: typeof small, zipSize?: number) {
      const db = await freshDb();
      const ctx = fakeDeps();
      const bytes = await zipWith(entries);
      ctx.files.set('file:///in.zip', bytes);
      if (zipSize !== undefined) ctx.deps.fileSize = async () => zipSize;
      await expect(importBackup(db, 'file:///in.zip', ctx.deps, limits)).rejects.toBeInstanceOf(InvalidBackupError);
      expect(await listCards(db)).toEqual([]);
      expect([...ctx.files.keys()].filter((k) => k.startsWith(DOC))).toEqual([]);
    }
    const ok = { 'data.json': goodData() };

    it('caps the zip file size before reading it', async () => {
      const ctx = fakeDeps();
      ctx.files.set('file:///in.zip', await zipWith(ok));
      ctx.deps.fileSize = async () => 301 * 1024 * 1024;
      const read = jest.spyOn(ctx.deps, 'readBytes');
      await expect(importBackup(await freshDb(), 'file:///in.zip', ctx.deps)).rejects.toBeInstanceOf(InvalidBackupError);
      expect(read).not.toHaveBeenCalled();
    });
    it('caps entry count', () => expectTooBig({ ...ok, a: 'x', b: 'x' }, { ...small, entries: 2 }));
    it('caps data.json size', () => expectTooBig(ok, { ...small, dataJsonBytes: 10 }));
    it('caps a screenshot size', () =>
      expectTooBig({ ...ok, 'screens/a.jpg': new Uint8Array(100) }, { ...small, screenshotBytes: 50 }));
    it('caps total unpacked size', () =>
      expectTooBig(
        { ...ok, 'screens/a.jpg': new Uint8Array(100), 'screens/b.jpg': new Uint8Array(100) },
        { ...small, totalBytes: 150 + ok['data.json'].length },
      ));
  });
});
