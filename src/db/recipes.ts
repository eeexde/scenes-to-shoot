import type { Slot, VideoRecipe } from '../domain/types';
import type { Db } from './db';
import { withTx } from './tx';

interface RecipeRow { id: string; title: string; template_link: string | null }
interface SlotRow { id: string; recipe_id: string; position: number; card_id: string; length_sec: number }

const slotFromRow = (s: SlotRow): Slot => ({
  id: s.id, recipeId: s.recipe_id, position: s.position, cardId: s.card_id, lengthSec: s.length_sec,
});

async function load(db: Db, r: RecipeRow): Promise<VideoRecipe> {
  const slots = await db.all<SlotRow>('SELECT * FROM slots WHERE recipe_id = ? ORDER BY position', [r.id]);
  return { id: r.id, title: r.title, templateLink: r.template_link ?? undefined, slots: slots.map(slotFromRow) };
}

/**
 * Saves a recipe and replaces its slots in one transaction. Slots keep their ids when they
 * still exist (so their recorded clips survive a reorder); only removed slots are deleted.
 */
export async function saveRecipe(db: Db, r: VideoRecipe): Promise<void> {
  await withTx(db, async () => {
    await db.run(
      `INSERT INTO recipes (id, title, template_link) VALUES (?,?,?)
       ON CONFLICT(id) DO UPDATE SET title=excluded.title, template_link=excluded.template_link`,
      [r.id, r.title, r.templateLink ?? null],
    );
    const keep = r.slots.map((s) => s.id);
    const existing = await db.all<{ id: string }>('SELECT id FROM slots WHERE recipe_id = ?', [r.id]);
    for (const { id } of existing) {
      if (!keep.includes(id)) await db.run('DELETE FROM slots WHERE id = ?', [id]);
    }
    // Move survivors out of the way so the UNIQUE(recipe_id, position) check cannot collide.
    await db.run('UPDATE slots SET position = -position - 1 WHERE recipe_id = ?', [r.id]);
    for (const s of r.slots) {
      await db.run(
        `INSERT INTO slots (id, recipe_id, position, card_id, length_sec) VALUES (?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET position=excluded.position, card_id=excluded.card_id,
           length_sec=excluded.length_sec`,
        [s.id, r.id, s.position, s.cardId, s.lengthSec],
      );
    }
  });
}

export async function getRecipe(db: Db, id: string): Promise<VideoRecipe | undefined> {
  const r = await db.get<RecipeRow>('SELECT * FROM recipes WHERE id = ?', [id]);
  return r ? load(db, r) : undefined;
}

export async function listRecipes(db: Db): Promise<VideoRecipe[]> {
  const rows = await db.all<RecipeRow>('SELECT * FROM recipes ORDER BY title, id');
  return Promise.all(rows.map((r) => load(db, r)));
}
