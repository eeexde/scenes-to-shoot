import { addClip } from '../db/clips';
import type { Db } from '../db/db';
import { getDb } from '../db/instance';
import { newId } from '../domain/id';
import type { Clip } from '../domain/types';
import { probeVideo, type ProbeResult } from './probe';

export const ALBUM_NAME = 'Scenes to Shoot';

/** Copies a video file into a camera-roll album (default "Scenes to Shoot"); returns the asset id. */
export async function saveVideoToAlbum(uri: string, albumName: string = ALBUM_NAME): Promise<string> {
  const { Album, Asset, requestPermissionsAsync } = await import('expo-media-library');
  const perm = await requestPermissionsAsync(false, ['video']);
  if (!perm.granted) throw new Error('Media library permission denied');
  const album = await Album.get(albumName);
  const asset = await Asset.create(uri, album ?? undefined);
  if (!album) await Album.create(albumName, [asset]);
  return asset.id;
}

export interface KeepClipArgs {
  tripId: string;
  slotId: string;
  uri: string;
  source: Clip['source'];
}

/** The stored clip plus whether the camera-roll album copy succeeded. */
export type KeptClip = Clip & { albumSaved: boolean };

export interface ClipDeps {
  db: () => Promise<Db>;
  newId: () => string;
  now: () => number;
  /** Copies the file to documentDirectory/clips/<name>; returns the new URI. */
  copyToClips: (fromUri: string, name: string) => Promise<string>;
  /** True when the URI is inside the app cache directory (only such sources are deleted). */
  isInCache: (uri: string) => Promise<boolean>;
  /** Best-effort delete of a local file. */
  removeFile: (uri: string) => Promise<void>;
  probe: (uri: string) => Promise<ProbeResult>;
  /** Copies the file into the camera-roll album; returns the asset id. */
  saveToAlbum: (uri: string) => Promise<string>;
  log: (msg: string, err: unknown) => void;
}

// Native modules load lazily so tests never touch them.
const defaultDeps: ClipDeps = {
  db: getDb,
  newId,
  now: Date.now,
  async copyToClips(fromUri, name) {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'clips');
    dir.create({ idempotent: true, intermediates: true });
    const dest = new File(dir, name);
    new File(fromUri).copy(dest);
    return dest.uri;
  },
  async isInCache(uri) {
    const { Paths } = await import('expo-file-system');
    const cache = Paths.cache.uri;
    return uri.startsWith(cache.endsWith('/') ? cache : `${cache}/`);
  },
  async removeFile(uri) {
    const { File } = await import('expo-file-system');
    const f = new File(uri);
    if (f.exists) f.delete();
  },
  probe: probeVideo,
  saveToAlbum: saveVideoToAlbum,
  log: (msg, err) => console.warn(msg, err),
};

/**
 * Stores a recorded or imported clip. Probes the source, copies it into app storage, inserts the
 * chosen row (atomically unchoosing other takes), then copies to the camera-roll album and records
 * the asset id (an album failure is logged and never loses the clip). The source file is only
 * deleted (only when inside the app cache) after the row exists, so a failed Keep can be retried with the same `uri`.
 */
export async function keepClip(args: KeepClipArgs, deps: ClipDeps = defaultDeps): Promise<KeptClip> {
  const id = deps.newId();
  const meta = await deps.probe(args.uri);
  const uri = await deps.copyToClips(args.uri, `${id}.mp4`);
  const clip: Clip = {
    id, tripId: args.tripId, slotId: args.slotId, uri, durationSec: meta.durationSec,
    width: meta.width, height: meta.height, fps: meta.fps, source: args.source, chosen: true,
    createdAt: deps.now(),
  };
  const db = await deps.db();
  try {
    await addClip(db, clip);
  } catch (e) {
    await deps.removeFile(uri).catch((err) => deps.log('Cleanup of copied clip failed', err));
    throw e;
  }
  let albumSaved = false;
  try {
    const albumAssetId = await deps.saveToAlbum(uri);
    await db.run('UPDATE clips SET album_asset_id = ? WHERE id = ?', [albumAssetId, id]);
    clip.albumAssetId = albumAssetId;
    albumSaved = true;
  } catch (e) {
    deps.log('Album copy failed; clip kept in app storage', e);
  }
  if (await deps.isInCache(args.uri)) {
    await deps.removeFile(args.uri).catch((err) => deps.log('Cleanup of source file failed', err));
  } else {
    deps.log('Source outside cache; not deleting', args.uri);
  }
  return { ...clip, albumSaved };
}

/** Deletes a discarded take (e.g. on Retake) when it lives in the app cache; never touches other files. */
export async function discardCachedFile(uri: string, deps: Pick<ClipDeps, 'isInCache' | 'removeFile'> = defaultDeps): Promise<void> {
  if (await deps.isInCache(uri)) await deps.removeFile(uri);
}
