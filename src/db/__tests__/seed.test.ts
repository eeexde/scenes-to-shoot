import fs from 'fs';
import path from 'path';

import starter from '../../../assets/starter/starter.json';
import { makeTestDb } from '../../test/sqliteAdapter';
import { getCard } from '../cards';
import { migrate } from '../migrate';
import { listRecipes } from '../recipes';
import { seedStarters, type SeedDeps } from '../seed';

const deps: SeedDeps = {
  resolveImage: async (cardId) => `file:///doc/screens/${cardId}.jpg`,
  now: () => 1000,
};

async function fresh() {
  const db = makeTestDb();
  await migrate(db);
  return db;
}

describe('seedStarters', () => {
  it('creates 10 recipes whose slots all reference existing starter cards', async () => {
    const db = await fresh();
    await seedStarters(db, deps);
    const recipes = await listRecipes(db);
    expect(recipes).toHaveLength(10);
    for (const r of recipes) {
      expect(r.slots.length).toBeGreaterThanOrEqual(5);
      expect(r.slots.length).toBeLessThanOrEqual(7);
      const total = r.slots.reduce((a, s) => a + s.lengthSec, 0);
      expect(total).toBeGreaterThanOrEqual(12);
      expect(total).toBeLessThanOrEqual(20);
      for (const s of r.slots) {
        const card = await getCard(db, s.cardId);
        expect(card).toBeDefined();
        expect(card?.isStarter).toBe(true);
        expect(card?.isDraft).toBe(false);
        expect(card?.screenshots).toEqual([`file:///doc/screens/${s.cardId}.jpg`]);
      }
    }
  });

  it('runs once: seeding twice adds nothing and keeps user edits', async () => {
    const db = await fresh();
    await seedStarters(db, deps);
    await db.run("UPDATE cards SET title = 'Mine' WHERE id = 'starter-card-wide-establishing'");
    await seedStarters(db, deps);
    const n = await db.get<{ c: number; r: number; s: number }>(
      'SELECT (SELECT COUNT(*) FROM cards) c, (SELECT COUNT(*) FROM recipes) r, (SELECT COUNT(*) FROM slots) s',
    );
    expect(n?.r).toBe(10);
    expect(n?.c).toBe(starter.cards.length);
    expect((await getCard(db, 'starter-card-wide-establishing'))?.title).toBe('Mine');
  });

  it('does not mark as seeded when an image fails, so it retries', async () => {
    const db = await fresh();
    await expect(
      seedStarters(db, { ...deps, resolveImage: async () => { throw new Error('boom'); } }),
    ).rejects.toThrow('boom');
    await seedStarters(db, deps);
    expect(await listRecipes(db)).toHaveLength(10);
  });

  it('starter steps only use features the in-app recorder has', () => {
    const banned = /focus|exposure|night mode|tap to|tap the/i;
    for (const c of starter.cards) {
      expect(c.steps.length).toBeGreaterThanOrEqual(3);
      expect(c.steps.length).toBeLessThanOrEqual(6);
      for (const step of c.steps) expect(step).not.toMatch(banned);
    }
  });

  it('seeds a card without an image with no screenshots', async () => {
    const db = await fresh();
    await seedStarters(db, { ...deps, resolveImage: async () => undefined });
    const card = await getCard(db, 'starter-card-wide-establishing');
    expect(card?.screenshots).toEqual([]);
  });

  it('every starterImages map entry points to an existing file', () => {
    const src = fs.readFileSync(path.join(__dirname, '../starterImages.ts'), 'utf8');
    const rels = [...src.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]);
    for (const rel of rels) {
      expect(fs.existsSync(path.join(__dirname, '..', rel))).toBe(true);
    }
  });
});
