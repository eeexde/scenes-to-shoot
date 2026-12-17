import type { Db } from '../db';
import { migrate } from '../migrate';
import { makeTestDb } from '../../test/sqliteAdapter';
import { CardInUseError, deleteCard, getCard, listCards, saveCard } from '../cards';
import { getRecipe, listRecipes, saveRecipe } from '../recipes';
import { getTrip, listTrips, saveTrip } from '../trips';
import { addClip, chooseClip, clipsFor } from '../clips';
import type { Clip, ShotCard, VideoRecipe } from '../../domain/types';

const card = (id: string, over: Partial<ShotCard> = {}): ShotCard => ({
  id, title: `Card ${id}`, description: 'd', steps: ['one', 'two', 'three'], lens: 'main',
  angle: 'low', move: 'pan', light: 'golden', lengthSec: 3, tags: ['waterfall', 'hike'],
  screenshots: ['a.png'], isDraft: false, isStarter: false, createdAt: 1, ...over,
});

const recipe = (id: string, slotIds: string[], cardId = 'c1'): VideoRecipe => ({
  id, title: 'R', slots: slotIds.map((s, i) => ({ id: s, recipeId: id, position: i, cardId, lengthSec: 2 })),
});

const clip = (id: string, over: Partial<Clip> = {}): Clip => ({
  id, tripId: 't1', slotId: 's1', uri: `file:///${id}.mp4`, durationSec: 2, width: 1080, height: 1920,
  fps: 30, source: 'camera', chosen: false, createdAt: 1, ...over,
});

let db: Db;
beforeEach(async () => {
  db = makeTestDb();
  await migrate(db);
});

describe('cards', () => {
  it('round-trips steps order, tags and optional fields', async () => {
    await saveCard(db, card('c1', { link: 'https://x', platform: 'instagram', creator: 'me' }));
    const got = await getCard(db, 'c1');
    expect(got).toEqual(card('c1', { link: 'https://x', platform: 'instagram', creator: 'me' }));
    expect(got?.steps).toEqual(['one', 'two', 'three']);
    expect(await getCard(db, 'nope')).toBeUndefined();
  });

  it('leaves optional fields undefined when absent', async () => {
    await saveCard(db, card('c1'));
    const got = await getCard(db, 'c1');
    expect(got?.link).toBeUndefined();
    expect(got?.platform).toBeUndefined();
  });

  it('upserts on save', async () => {
    await saveCard(db, card('c1'));
    await saveCard(db, card('c1', { title: 'New' }));
    expect((await listCards(db)).length).toBe(1);
    expect((await getCard(db, 'c1'))?.title).toBe('New');
  });

  it('filters by tag and drafts', async () => {
    await saveCard(db, card('c1', { tags: ['waterfall'] }));
    await saveCard(db, card('c2', { tags: ['beach'], isDraft: true }));
    await saveCard(db, card('c3', { tags: ['waterfalls'] }));
    expect((await listCards(db, { tag: 'waterfall' })).map((c) => c.id)).toEqual(['c1']);
    expect((await listCards(db, { drafts: true })).map((c) => c.id)).toEqual(['c2']);
    expect((await listCards(db, { drafts: false })).map((c) => c.id).sort()).toEqual(['c1', 'c3']);
  });

  it('refuses to delete a card used by a slot, deletes otherwise', async () => {
    await saveCard(db, card('c1'));
    await saveRecipe(db, recipe('r1', ['s1']));
    await expect(deleteCard(db, 'c1')).rejects.toBeInstanceOf(CardInUseError);
    expect(await getCard(db, 'c1')).toBeDefined();
    await saveCard(db, card('c2'));
    await deleteCard(db, 'c2');
    expect(await getCard(db, 'c2')).toBeUndefined();
  });
});

describe('recipes', () => {
  it('persists reordered slots', async () => {
    await saveRecipe(db, recipe('r1', ['a', 'b', 'c']));
    await saveRecipe(db, recipe('r1', ['c', 'a', 'b']));
    const got = await getRecipe(db, 'r1');
    expect(got?.slots.map((s) => [s.id, s.position])).toEqual([['c', 0], ['a', 1], ['b', 2]]);
    expect((await listRecipes(db)).length).toBe(1);
  });

  it('keeps clips of surviving slots on reorder, drops clips of removed slots', async () => {
    await saveTrip(db, { id: 't1', name: 'T', recipeIds: [] });
    await saveRecipe(db, recipe('r1', ['a', 'b', 'c']));
    await addClip(db, clip('k1', { slotId: 'a' }));
    await addClip(db, clip('k2', { slotId: 'c' }));
    await saveRecipe(db, recipe('r1', ['b', 'a']));
    const left = await db.all<{ id: string }>('SELECT id FROM clips');
    expect(left.map((c) => c.id)).toEqual(['k1']);
  });

  it('rolls back when saving fails', async () => {
    await saveRecipe(db, recipe('r1', ['a', 'b']));
    const bad = recipe('r1', ['a', 'b']);
    bad.slots[1].position = 0; // duplicate position
    await expect(saveRecipe(db, bad)).rejects.toThrow();
    expect((await getRecipe(db, 'r1'))?.slots.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('round-trips templateLink', async () => {
    await saveRecipe(db, { ...recipe('r1', []), templateLink: 'https://t' });
    expect((await getRecipe(db, 'r1'))?.templateLink).toBe('https://t');
  });
});

describe('trips', () => {
  it('round-trips and keeps recipe order', async () => {
    await saveRecipe(db, recipe('r1', []));
    await saveRecipe(db, recipe('r2', []));
    await saveTrip(db, { id: 't1', name: 'Trip', startDate: '2026-01-01', recipeIds: ['r2', 'r1'] });
    expect(await getTrip(db, 't1')).toEqual({ id: 't1', name: 'Trip', startDate: '2026-01-01', endDate: undefined, recipeIds: ['r2', 'r1'] });
    await saveTrip(db, { id: 't1', name: 'Trip', recipeIds: ['r1'] });
    expect((await getTrip(db, 't1'))?.recipeIds).toEqual(['r1']);
    expect((await listTrips(db)).length).toBe(1);
  });
});

describe('clips', () => {
  beforeEach(async () => {
    await saveTrip(db, { id: 't1', name: 'T', recipeIds: [] });
    await saveRecipe(db, recipe('r1', ['s1', 's2']));
  });

  it('chooseClip leaves exactly one chosen per trip and slot', async () => {
    await addClip(db, clip('k1', { chosen: true }));
    await addClip(db, clip('k2'));
    await addClip(db, clip('k3', { slotId: 's2', chosen: true }));
    await chooseClip(db, 'k2');
    const rows = await clipsFor(db, 't1', 'r1');
    expect(rows.filter((c) => c.slotId === 's1' && c.chosen).map((c) => c.id)).toEqual(['k2']);
    expect(rows.filter((c) => c.slotId === 's2' && c.chosen).map((c) => c.id)).toEqual(['k3']);
    expect(rows.length).toBe(3);
  });

  it('addClip with chosen=true unsets previous chosen', async () => {
    await addClip(db, clip('k1', { chosen: true }));
    await addClip(db, clip('k2', { chosen: true }));
    const rows = await clipsFor(db, 't1', 'r1');
    expect(rows.filter((c) => c.chosen).map((c) => c.id)).toEqual(['k2']);
  });

  it('round-trips albumAssetId and booleans', async () => {
    await addClip(db, clip('k1', { albumAssetId: 'asset1', source: 'gallery' }));
    const [c] = await clipsFor(db, 't1', 'r1');
    expect(c).toEqual(clip('k1', { albumAssetId: 'asset1', source: 'gallery' }));
  });
});
