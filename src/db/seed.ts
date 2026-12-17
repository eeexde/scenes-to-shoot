import starter from '../../assets/starter/starter.json';
import type { Lens, Light, ShotCard } from '../domain/types';
import type { Db } from './db';
import { saveCard } from './cards';
import { saveRecipe } from './recipes';

const SEEDED_KEY = 'starters_seeded';

export interface SeedDeps {
  /** Returns a local file URI (in app storage) for the bundled starter image of a card, or undefined if it has none. */
  resolveImage: (cardId: string) => Promise<string | undefined>;
  now: () => number;
}

// Native modules and the image map load lazily so Jest never needs the bundled assets.
const defaultDeps: SeedDeps = {
  now: Date.now,
  async resolveImage(cardId) {
    const { STARTER_IMAGES } = await import('./starterImages');
    const { Asset } = await import('expo-asset');
    const { Directory, File, Paths } = await import('expo-file-system');
    if (!(cardId in STARTER_IMAGES)) return undefined;
    const asset = Asset.fromModule(STARTER_IMAGES[cardId]);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error(`Starter image ${cardId} has no local file`);
    const dir = new Directory(Paths.document, 'screens');
    dir.create({ idempotent: true, intermediates: true });
    const dest = new File(dir, `${cardId}.jpg`);
    if (dest.exists) dest.delete();
    new File(asset.localUri).copy(dest);
    return dest.uri;
  },
};

/**
 * Inserts the bundled starter cards and recipes once (tracked in the meta table).
 * Images are resolved first: if any fails nothing is written and the next start retries.
 */
export async function seedStarters(db: Db, deps: SeedDeps = defaultDeps): Promise<void> {
  const done = await db.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', [SEEDED_KEY]);
  if (done) return;

  const uris = new Map<string, string | undefined>();
  for (const c of starter.cards) uris.set(c.id, await deps.resolveImage(c.id));

  const createdAt = deps.now();
  for (const c of starter.cards) {
    const uri = uris.get(c.id);
    const card: ShotCard = {
      id: c.id, title: c.title, description: c.description, steps: c.steps,
      lens: c.lens as Lens, angle: c.angle, move: c.move, light: c.light as Light,
      lengthSec: c.lengthSec, tags: c.tags, screenshots: uri ? [uri] : [],
      isDraft: false, isStarter: true, createdAt,
    };
    await saveCard(db, card);
  }
  for (const r of starter.recipes) {
    await saveRecipe(db, {
      id: r.id,
      title: r.title,
      slots: r.slots.map((s) => ({
        id: s.id, recipeId: r.id, position: s.position, cardId: s.cardId, lengthSec: s.lengthSec,
      })),
    });
  }
  await db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [SEEDED_KEY, '1']);
}
