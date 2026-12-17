import JSZip from 'jszip';

import type { Db } from '../db/db';
import { listCards } from '../db/cards';
import { listRecipes } from '../db/recipes';
import { listTrips } from '../db/trips';
import { withTx } from '../db/tx';
import type { ShotCard, Slot, Trip, VideoRecipe } from '../domain/types';

export const BACKUP_VERSION = 1;

export class UnsupportedBackupError extends Error {
  constructor(public readonly version: number) {
    super(`Backup version ${version} is newer than this app supports (${BACKUP_VERSION}). Update the app.`);
    this.name = 'UnsupportedBackupError';
  }
}

export class InvalidBackupError extends Error {
  constructor(detail: string) {
    super(`Not a valid backup: ${detail}`);
    this.name = 'InvalidBackupError';
  }
}

export interface BackupDeps {
  now: () => Date;
  /** Reads a whole file; undefined when it does not exist. */
  readBytes: (uri: string) => Promise<Uint8Array | undefined>;
  /** Writes a file into the cache directory (replacing any same-named file); returns its URI. */
  writeCacheFile: (name: string, bytes: Uint8Array) => Promise<string>;
  share: (uri: string) => Promise<void>;
  /** URI of documentDirectory/screens/<name>. */
  screenshotUri: (name: string) => Promise<string>;
  screenshotExists: (name: string) => Promise<boolean>;
  /** Writes documentDirectory/screens/<name>; name is already validated as a plain file name. */
  writeScreenshot: (name: string, bytes: Uint8Array) => Promise<void>;
  removeScreenshot: (name: string) => Promise<void>;
}

// Native modules load lazily so tests never touch them.
const defaultDeps: BackupDeps = {
  now: () => new Date(),
  async readBytes(uri) {
    const { File } = await import('expo-file-system');
    const f = new File(uri);
    return f.exists ? f.bytes() : undefined;
  },
  async writeCacheFile(name, bytes) {
    const { File, Paths } = await import('expo-file-system');
    const f = new File(Paths.cache, name);
    if (f.exists) f.delete();
    f.create();
    await f.write(bytes);
    return f.uri;
  },
  async share(uri) {
    const Sharing = await import('expo-sharing');
    await Sharing.shareAsync(uri, { mimeType: 'application/zip', dialogTitle: 'Save backup' });
  },
  async screenshotUri(name) {
    return (await screensFile(name)).uri;
  },
  async screenshotExists(name) {
    return (await screensFile(name)).exists;
  },
  async writeScreenshot(name, bytes) {
    const { Directory, Paths } = await import('expo-file-system');
    new Directory(Paths.document, 'screens').create({ idempotent: true, intermediates: true });
    const f = await screensFile(name);
    if (!f.exists) f.create();
    await f.write(bytes);
  },
  async removeScreenshot(name) {
    const f = await screensFile(name);
    if (f.exists) f.delete();
  },
};

async function screensFile(name: string) {
  const { File, Paths } = await import('expo-file-system');
  return new File(Paths.document, 'screens', name);
}

// ---------- export ----------

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const baseName = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/** Writes scenes-backup-YYYYMMDD.zip (data.json + screens/*) to the cache and opens the share sheet. */
export async function exportBackup(db: Db, deps: BackupDeps = defaultDeps): Promise<string> {
  const [cards, recipes, trips] = await Promise.all([listCards(db), listRecipes(db), listTrips(db)]);
  const zip = new JSZip();
  const outCards: ShotCard[] = [];
  for (const c of cards) {
    const shots: string[] = [];
    for (const uri of c.screenshots) {
      const name = baseName(uri);
      const bytes = SAFE_NAME.test(name) ? await deps.readBytes(uri) : undefined;
      if (!bytes) continue; // missing file: leave the dangling reference out of the backup
      zip.file(`screens/${name}`, bytes, { createFolders: false });
      shots.push(`screens/${name}`);
    }
    outCards.push({ ...c, screenshots: shots });
  }
  const now = deps.now();
  zip.file(
    'data.json',
    JSON.stringify({ version: BACKUP_VERSION, exportedAt: now.getTime(), cards: outCards, recipes, trips }),
  );
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const name = `scenes-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.zip`;
  const uri = await deps.writeCacheFile(name, bytes);
  await deps.share(uri);
  return uri;
}

// ---------- validation ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const optStr = (v: unknown) => v === undefined || v === null || isStr(v);
// Links are later passed to Linking.openURL, so only web URLs are accepted from an untrusted file.
const optUrl = (v: unknown) => v === undefined || v === null || (isStr(v) && /^https?:\/\//i.test(v));
const LENSES = ['ultrawide', 'main', 'tele'];
const LIGHTS = ['golden', 'midday', 'blue', 'night', 'any'];
const PLATFORMS = ['instagram', 'tiktok', 'youtube', 'facebook', 'other'];

function bad(what: string): never {
  throw new InvalidBackupError(what);
}

function parseCard(v: unknown): ShotCard {
  if (!isObj(v)) return bad('card is not an object');
  if (
    !isStr(v.id) || !isStr(v.title) || !isStr(v.description) || !isStrArr(v.steps) ||
    !LENSES.includes(v.lens as string) || !isStr(v.angle) || !isStr(v.move) ||
    !LIGHTS.includes(v.light as string) || !isNum(v.lengthSec) || !isStrArr(v.tags) ||
    !isStrArr(v.screenshots) || !optUrl(v.link) || !optStr(v.creator) ||
    !(v.platform == null || PLATFORMS.includes(v.platform as string)) ||
    typeof v.isDraft !== 'boolean' || typeof v.isStarter !== 'boolean' || !isNum(v.createdAt)
  ) {
    return bad(`card ${isStr(v.id) ? v.id : '?'} is malformed`);
  }
  for (const s of v.screenshots) {
    if (!/^screens\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s) || s.includes('..')) {
      return bad(`unsafe screenshot path "${s}"`);
    }
  }
  return {
    id: v.id, title: v.title, description: v.description, steps: v.steps, lens: v.lens as ShotCard['lens'],
    angle: v.angle, move: v.move, light: v.light as ShotCard['light'], lengthSec: v.lengthSec, tags: v.tags,
    screenshots: v.screenshots, link: v.link ?? undefined, platform: (v.platform ?? undefined) as ShotCard['platform'],
    creator: v.creator ?? undefined, isDraft: v.isDraft, isStarter: v.isStarter, createdAt: v.createdAt,
  } as ShotCard;
}

function parseRecipe(v: unknown): VideoRecipe {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.title) || !optUrl(v.templateLink) || !Array.isArray(v.slots)) {
    return bad('recipe is malformed');
  }
  const id = v.id;
  const slots: Slot[] = v.slots.map((s: unknown) => {
    if (!isObj(s) || !isStr(s.id) || !Number.isInteger(s.position) || !isStr(s.cardId) || !isNum(s.lengthSec)) {
      return bad(`slot in recipe ${id} is malformed`);
    }
    return { id: s.id, recipeId: id, position: s.position as number, cardId: s.cardId, lengthSec: s.lengthSec };
  });
  return { id, title: v.title, templateLink: (v.templateLink as string | null | undefined) ?? undefined, slots };
}

function parseTrip(v: unknown): Trip {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name) || !optStr(v.startDate) || !optStr(v.endDate) || !isStrArr(v.recipeIds)) {
    return bad('trip is malformed');
  }
  return {
    id: v.id, name: v.name, startDate: v.startDate ?? undefined, endDate: v.endDate ?? undefined,
    recipeIds: v.recipeIds,
  };
}

interface ParsedBackup { cards: ShotCard[]; recipes: VideoRecipe[]; trips: Trip[] }

function parseData(raw: string): ParsedBackup {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return bad('data.json is not valid JSON');
  }
  if (!isObj(json) || !isNum(json.version) || !Number.isInteger(json.version) || json.version < 1) {
    return bad('missing or invalid version');
  }
  if (json.version > BACKUP_VERSION) throw new UnsupportedBackupError(json.version);
  if (!Array.isArray(json.cards) || !Array.isArray(json.recipes) || !Array.isArray(json.trips)) {
    return bad('cards, recipes and trips must be arrays');
  }
  return {
    cards: json.cards.map(parseCard),
    recipes: json.recipes.map(parseRecipe),
    trips: json.trips.map(parseTrip),
  };
}

/** Zip-slip guard: every entry name must be a relative path without `..` or backslashes. */
function assertSafeEntryNames(names: string[]) {
  for (const n of names) {
    if (n.startsWith('/') || n.includes('\\') || /^[A-Za-z]:/.test(n) || n.split('/').includes('..')) {
      throw new InvalidBackupError(`unsafe path in archive: ${n}`);
    }
  }
}

// ---------- import ----------

/**
 * Merges a backup into the DB in a single transaction, so a bad file leaves the DB untouched.
 * Cards: the newer createdAt wins (ties keep the existing card). Recipes and trips have no
 * createdAt, so an imported one replaces the existing one with the same id. Screenshot files
 * are written (only for cards actually applied) before COMMIT; any failure removes the files
 * this run created. Returns how many cards/recipes/trips were written.
 */
export async function importBackup(
  db: Db,
  zipUri: string,
  deps: BackupDeps = defaultDeps,
): Promise<{ cards: number; recipes: number; trips: number }> {
  const bytes = await deps.readBytes(zipUri);
  if (!bytes) throw new InvalidBackupError('file not found');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new InvalidBackupError('not a zip file');
  }
  assertSafeEntryNames(Object.keys(zip.files));
  const dataFile = zip.file('data.json');
  if (!dataFile) throw new InvalidBackupError('data.json is missing');
  const data = parseData(await dataFile.async('string'));

  // Read the screenshot bytes up front; references with no file in the zip are dropped.
  const available = new Map<string, Uint8Array>();
  for (const c of data.cards) {
    for (const rel of c.screenshots) {
      const entry = zip.file(rel);
      if (entry && !available.has(rel)) available.set(rel, await entry.async('uint8array'));
    }
  }

  const created: string[] = [];
  try {
    return await withTx(db, async () => {
      let cards = 0;
      for (const c of data.cards) {
        const existing = await db.get<{ created_at: number }>('SELECT created_at FROM cards WHERE id = ?', [c.id]);
        if (existing && existing.created_at >= c.createdAt) continue;
        const names = c.screenshots.filter((rel) => available.has(rel)).map((rel) => rel.slice('screens/'.length));
        const uris = await Promise.all(names.map((n) => deps.screenshotUri(n)));
        await upsertCard(db, { ...c, screenshots: uris });
        for (const n of names) {
          // Never clobber an existing local file with untrusted bytes.
          if (await deps.screenshotExists(n)) continue;
          created.push(n);
          await deps.writeScreenshot(n, available.get(`screens/${n}`) as Uint8Array);
        }
        cards += 1;
      }
      for (const r of data.recipes) await replaceRecipe(db, r);
      for (const t of data.trips) await replaceTrip(db, t);
      return { cards, recipes: data.recipes.length, trips: data.trips.length };
    });
  } catch (e) {
    for (const n of created) await deps.removeScreenshot(n).catch(() => {});
    throw e;
  }
}

async function upsertCard(db: Db, c: ShotCard) {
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

// Same semantics as saveRecipe/saveTrip, but without their own transactions (withTx must not nest).
async function replaceRecipe(db: Db, r: VideoRecipe) {
  await db.run(
    `INSERT INTO recipes (id, title, template_link) VALUES (?,?,?)
     ON CONFLICT(id) DO UPDATE SET title=excluded.title, template_link=excluded.template_link`,
    [r.id, r.title, r.templateLink ?? null],
  );
  const existing = await db.all<{ id: string }>('SELECT id FROM slots WHERE recipe_id = ?', [r.id]);
  const keep = new Set(r.slots.map((s) => s.id));
  for (const { id } of existing) if (!keep.has(id)) await db.run('DELETE FROM slots WHERE id = ?', [id]);
  await db.run('UPDATE slots SET position = -position - 1 WHERE recipe_id = ?', [r.id]);
  for (const s of r.slots) {
    await db.run(
      `INSERT INTO slots (id, recipe_id, position, card_id, length_sec) VALUES (?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET position=excluded.position, card_id=excluded.card_id,
         length_sec=excluded.length_sec`,
      [s.id, r.id, s.position, s.cardId, s.lengthSec],
    );
  }
}

async function replaceTrip(db: Db, t: Trip) {
  for (const rid of t.recipeIds) {
    const found = await db.get('SELECT 1 AS x FROM recipes WHERE id = ?', [rid]);
    if (!found) throw new InvalidBackupError(`trip ${t.id} references unknown recipe ${rid}`);
  }
  await db.run(
    `INSERT INTO trips (id, name, start_date, end_date) VALUES (?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, start_date=excluded.start_date, end_date=excluded.end_date`,
    [t.id, t.name, t.startDate ?? null, t.endDate ?? null],
  );
  await db.run('DELETE FROM trip_recipes WHERE trip_id = ?', [t.id]);
  for (let i = 0; i < t.recipeIds.length; i++) {
    await db.run('INSERT OR IGNORE INTO trip_recipes (trip_id, recipe_id, position) VALUES (?,?,?)', [t.id, t.recipeIds[i], i]);
  }
}
