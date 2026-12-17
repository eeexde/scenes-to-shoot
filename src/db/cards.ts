import type { ShotCard } from '../domain/types';
import type { Db } from './db';
import { withTx } from './tx';

export class CardInUseError extends Error {
  constructor(public readonly cardId: string) {
    super(`Card ${cardId} is used by a recipe slot`);
    this.name = 'CardInUseError';
  }
}

interface CardRow {
  id: string; title: string; description: string; steps: string; lens: ShotCard['lens'];
  angle: string; move: string; light: ShotCard['light']; length_sec: number; tags: string;
  screenshots: string; link: string | null; platform: ShotCard['platform'] | null;
  creator: string | null; is_draft: number; is_starter: number; created_at: number;
}

function fromRow(r: CardRow): ShotCard {
  return {
    id: r.id, title: r.title, description: r.description, steps: JSON.parse(r.steps),
    lens: r.lens, angle: r.angle, move: r.move, light: r.light, lengthSec: r.length_sec,
    tags: JSON.parse(r.tags), screenshots: JSON.parse(r.screenshots),
    link: r.link ?? undefined, platform: r.platform ?? undefined, creator: r.creator ?? undefined,
    isDraft: r.is_draft === 1, isStarter: r.is_starter === 1, createdAt: r.created_at,
  };
}

export async function saveCard(db: Db, c: ShotCard): Promise<void> {
  await db.run(
    `INSERT INTO cards (id, title, description, steps, lens, angle, move, light, length_sec, tags,
       screenshots, link, platform, creator, is_draft, is_starter, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET title=excluded.title, description=excluded.description,
       steps=excluded.steps, lens=excluded.lens, angle=excluded.angle, move=excluded.move,
       light=excluded.light, length_sec=excluded.length_sec, tags=excluded.tags,
       screenshots=excluded.screenshots, link=excluded.link, platform=excluded.platform,
       creator=excluded.creator, is_draft=excluded.is_draft, is_starter=excluded.is_starter,
       created_at=excluded.created_at`,
    [
      c.id, c.title, c.description, JSON.stringify(c.steps), c.lens, c.angle, c.move, c.light,
      c.lengthSec, JSON.stringify(c.tags), JSON.stringify(c.screenshots), c.link ?? null,
      c.platform ?? null, c.creator ?? null, c.isDraft ? 1 : 0, c.isStarter ? 1 : 0, c.createdAt,
    ],
  );
}

export async function getCard(db: Db, id: string): Promise<ShotCard | undefined> {
  const r = await db.get<CardRow>('SELECT * FROM cards WHERE id = ?', [id]);
  return r ? fromRow(r) : undefined;
}

export async function listCards(
  db: Db,
  opts: { tag?: string; drafts?: boolean } = {},
): Promise<ShotCard[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.drafts !== undefined) {
    where.push('is_draft = ?');
    params.push(opts.drafts ? 1 : 0);
  }
  const rows = await db.all<CardRow>(
    `SELECT * FROM cards ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id`,
    params,
  );
  const cards = rows.map(fromRow);
  return opts.tag ? cards.filter((c) => c.tags.includes(opts.tag as string)) : cards;
}

export async function deleteCard(db: Db, id: string): Promise<void> {
  await withTx(db, async () => {
    const used = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM slots WHERE card_id = ?', [id]);
    if (used && used.n > 0) throw new CardInUseError(id);
    await db.run('DELETE FROM cards WHERE id = ?', [id]);
  });
}
