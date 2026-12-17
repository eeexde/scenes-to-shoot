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
  /** Size in bytes; undefined when the file does not exist. */
  fileSize: (uri: string) => Promise<number | undefined>;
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
  async fileSize(uri) {
    const { File } = await import('expo-file-system');
    const f = new File(uri);
    return f.exists ? f.size : undefined;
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

export interface BackupLimits {
  zipBytes: number;
  entries: number;
  dataJsonBytes: number;
  screenshotBytes: number;
  totalBytes: number;
}
export const DEFAULT_LIMITS: BackupLimits = {
  zipBytes: 300 * 1024 * 1024,
  entries: 5000,
  dataJsonBytes: 5 * 1024 * 1024,
  screenshotBytes: 25 * 1024 * 1024,
  totalBytes: 500 * 1024 * 1024,
};

/** Declared (central-directory) uncompressed size; a missing value fails closed. */
function declaredSize(entry: JSZip.JSZipObject): number {
  const size = (entry as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) {
    throw new InvalidBackupError(`${entry.name} has no valid size`);
  }
  return size;
}

function assertWithinLimits(zip: JSZip, limits: BackupLimits) {
  const entries = Object.values(zip.files);
  if (entries.length > limits.entries) throw new InvalidBackupError('too many entries in archive');
  let total = 0;
  for (const e of entries) {
    if (e.dir) continue;
    const size = declaredSize(e);
    const cap = e.name === 'data.json' ? limits.dataJsonBytes : limits.screenshotBytes;
    if (size > cap) throw new InvalidBackupError(`${e.name} is too large`);
    total += size;
  }
  if (total > limits.totalBytes) throw new InvalidBackupError('archive is too large when unpacked');
}

interface InternalStream {
  on(ev: 'data', cb: (chunk: Uint8Array) => void): InternalStream;
  on(ev: 'error', cb: (e: Error) => void): InternalStream;
  on(ev: 'end', cb: () => void): InternalStream;
  pause(): InternalStream;
  resume(): InternalStream;
}

/** UTF-8 decode that works even when the runtime (Hermes) has no global TextDecoder. */
export function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    const need = b >= 0xf0 && b < 0xf8 ? 3 : b >= 0xe0 ? 2 : b >= 0xc0 ? 1 : 0;
    let cp = need === 3 ? b & 0x07 : need === 2 ? b & 0x0f : need === 1 ? b & 0x1f : b;
    let ok = (b < 0x80 || b >= 0xc0) && b < 0xf8;
    for (let k = 1; ok && k <= need; k++) {
      const c = bytes[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) ok = false;
      else cp = (cp << 6) | (c & 0x3f);
    }
    if (!ok || cp > 0x10ffff) {
      out += '\ufffd';
      i += 1;
    } else {
      out += String.fromCodePoint(cp);
      i += need + 1;
    }
  }
  return out;
}

/** Archive-wide allowance of real inflated bytes, shared by every bounded read. */
export interface InflateBudget { left: number }

/**
 * Inflates an entry while counting real bytes (declared sizes can be forged). Stops the stream and
 * throws InvalidBackupError as soon as the entry cap or the shared budget is exceeded, so memory
 * use stays within roughly cap + one chunk. `progress.bytes` reports bytes consumed (for tests).
 */
export function readEntryBounded(
  entry: JSZip.JSZipObject,
  cap: number,
  budget: InflateBudget,
  progress: { bytes: number } = { bytes: 0 },
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let done = false;
    // internalStream exists at runtime (JSZip StreamHelper) but is missing from the typings.
    const stream = (entry as unknown as { internalStream(t: 'uint8array'): InternalStream }).internalStream('uint8array');
    const fail = (e: Error) => {
      if (done) return;
      done = true;
      chunks.length = 0;
      reject(e);
    };
    stream
      .on('data', (chunk: Uint8Array) => {
        if (done) return;
        progress.bytes += chunk.length;
        budget.left -= chunk.length;
        if (progress.bytes > cap) {
          stream.pause();
          return fail(new InvalidBackupError(`${entry.name} is too large`));
        }
        if (budget.left < 0) {
          stream.pause();
          return fail(new InvalidBackupError('archive is too large when unpacked'));
        }
        chunks.push(chunk);
      })
      .on('error', (e: Error) => fail(e))
      .on('end', () => {
        if (done) return;
        done = true;
        const out = new Uint8Array(progress.bytes);
        let at = 0;
        for (const c of chunks) {
          out.set(c, at);
          at += c.length;
        }
        resolve(out);
      })
      .resume();
  });
}

/**
 * Merges a backup into the DB in a single transaction, so a bad file leaves the DB untouched.
 * Cards: the newer createdAt wins (ties keep the existing card). Recipes and trips have no
 * createdAt, so an imported one replaces the existing one with the same id. Screenshot files
 * are written one at a time AFTER the commit (only for applied cards, never over an existing
 * file). If a write fails, files created by this run are removed, the affected cards' screenshot
 * references are trimmed to files that exist, and the error is rethrown (the rest of the import
 * stays committed). Archive sizes are capped before anything is inflated.
 * Returns how many cards/recipes/trips were written.
 */
export async function importBackup(
  db: Db,
  zipUri: string,
  deps: BackupDeps = defaultDeps,
  limits: BackupLimits = DEFAULT_LIMITS,
): Promise<{ cards: number; recipes: number; trips: number }> {
  const size = await deps.fileSize(zipUri);
  if (size === undefined) throw new InvalidBackupError('file not found');
  if (size > limits.zipBytes) throw new InvalidBackupError('file is too large');
  const bytes = await deps.readBytes(zipUri);
  if (!bytes) throw new InvalidBackupError('file not found');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new InvalidBackupError('not a zip file');
  }
  assertSafeEntryNames(Object.keys(zip.files));
  assertWithinLimits(zip, limits);
  const dataFile = zip.file('data.json');
  if (!dataFile) throw new InvalidBackupError('data.json is missing');
  const budget: InflateBudget = { left: limits.totalBytes };
  const dataBytes = await readEntryBounded(dataFile, limits.dataJsonBytes, budget);
  const data = parseData(decodeUtf8(dataBytes));

  // Files to write after commit: [card id, screenshot names] for applied cards.
  const pending: { cardId: string; names: string[] }[] = [];
  const counts = await withTx(db, async () => {
    let cards = 0;
    for (const c of data.cards) {
      const existing = await db.get<{ created_at: number }>('SELECT created_at FROM cards WHERE id = ?', [c.id]);
      if (existing && existing.created_at >= c.createdAt) continue;
      // References with no file in the zip are dropped.
      const names = c.screenshots.filter((rel) => zip.file(rel)).map((rel) => rel.slice('screens/'.length));
      const uris = await Promise.all(names.map((n) => deps.screenshotUri(n)));
      await upsertCard(db, { ...c, screenshots: uris });
      pending.push({ cardId: c.id, names });
      cards += 1;
    }
    for (const r of data.recipes) await replaceRecipe(db, r);
    for (const t of data.trips) await replaceTrip(db, t);
    for (const r of data.recipes) {
      for (const s of r.slots) {
        const found = await db.get('SELECT 1 AS x FROM cards WHERE id = ?', [s.cardId]);
        if (!found) throw new InvalidBackupError(`slot ${s.id} references unknown card ${s.cardId}`);
      }
    }
    return { cards, recipes: data.recipes.length, trips: data.trips.length };
  });

  const created: string[] = [];
  try {
    for (const { names } of pending) {
      for (const n of names) {
        // Never clobber an existing local file with untrusted bytes.
        if (await deps.screenshotExists(n)) continue;
        const entry = zip.file(`screens/${n}`) as JSZip.JSZipObject;
        const fileBytes = await readEntryBounded(entry, limits.screenshotBytes, budget);
        created.push(n);
        await deps.writeScreenshot(n, fileBytes);
      }
    }
  } catch (e) {
    for (const n of created) await deps.removeScreenshot(n).catch(() => {});
    await trimMissingScreenshots(db, pending, deps).catch((err) => console.warn('backup: could not repair screenshot references', err));
    throw e;
  }
  return counts;
}

/** Drops screenshot references whose file does not exist, for the cards this import applied. */
async function trimMissingScreenshots(db: Db, pending: { cardId: string; names: string[] }[], deps: BackupDeps) {
  for (const { cardId, names } of pending) {
    const kept: string[] = [];
    for (const n of names) if (await deps.screenshotExists(n)) kept.push(await deps.screenshotUri(n));
    await db.run('UPDATE cards SET screenshots = ? WHERE id = ?', [JSON.stringify(kept), cardId]);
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
