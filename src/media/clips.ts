import { addClip, chooseClip } from '../db/clips';
import type { Db } from '../db/db';
import { getDb } from '../db/instance';
import { newId } from '../domain/id';
import type { Clip } from '../domain/types';
import { probeVideo, type ProbeResult } from './probe';

export const ALBUM_NAME = 'Scenes to Shoot';

export interface KeepClipArgs {
  tripId: string;
  slotId: string;
  uri: string;
  source: Clip['source'];
}

export interface ClipDeps {
  db: () => Promise<Db>;
  newId: () => string;
  now: () => number;
  /** Moves the file to documentDirectory/clips/<name>; returns the new URI. */
  moveToClips: (fromUri: string, name: string) => Promise<string>;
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
  async moveToClips(fromUri, name) {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'clips');
    dir.create({ idempotent: true, intermediates: true });
    const dest = new File(dir, name);
    await new File(fromUri).move(dest);
    return dest.uri;
  },
  probe: probeVideo,
  async saveToAlbum(uri) {
    const { Album, Asset, requestPermissionsAsync } = await import('expo-media-library');
    const perm = await requestPermissionsAsync(false, ['video']);
    if (!perm.granted) throw new Error('Media library permission denied');
    const album = await Album.get(ALBUM_NAME);
    const asset = await Asset.create(uri, album ?? undefined);
    if (!album) await Album.create(ALBUM_NAME, [asset]);
    return asset.id;
  },
  log: (msg, err) => console.warn(msg, err),
};

/**
 * Stores a recorded or imported clip: moves it into app storage, probes it, copies it to the
 * camera-roll album (a failure there is logged and never loses the clip), saves it and makes it
 * the chosen take for its slot.
 */
export async function keepClip(args: KeepClipArgs, deps: ClipDeps = defaultDeps): Promise<Clip> {
  const id = deps.newId();
  const uri = await deps.moveToClips(args.uri, `${id}.mp4`);
  const meta = await deps.probe(uri);
  let albumAssetId: string | undefined;
  try {
    albumAssetId = await deps.saveToAlbum(uri);
  } catch (e) {
    deps.log('Album copy failed; clip kept in app storage', e);
  }
  const clip: Clip = {
    id, tripId: args.tripId, slotId: args.slotId, uri, durationSec: meta.durationSec,
    width: meta.width, height: meta.height, fps: meta.fps, source: args.source, chosen: false,
    albumAssetId, createdAt: deps.now(),
  };
  const db = await deps.db();
  await addClip(db, clip);
  await chooseClip(db, id);
  return { ...clip, chosen: true };
}
