import type { CutPlan } from '../domain/cutPlan';
import { saveVideoToAlbum } from './clips';

export interface MadeVideo {
  /** file:// URI of the rendered MP4 in the app cache. */
  uri: string;
  albumAssetId?: string;
  /** Set when the render worked but the copy to the "Scenes to Shoot" album did not. */
  albumError?: string;
}

export interface RoughCutDeps {
  /** A fresh file:// path in the cache directory for the output. */
  outPath: () => Promise<string>;
  render: (plan: CutPlan, outPath: string, onProgress: (fraction: number) => void) => Promise<string>;
  saveToAlbum: (uri: string) => Promise<string>;
  /** Deletes a file, but only if it lives in the app cache (never user or album files). */
  removeCacheFile: (uri: string) => Promise<void>;
  log: (msg: string, err: unknown) => void;
}

// Native modules load lazily so tests never touch them.
const defaultDeps: RoughCutDeps = {
  async outPath() {
    const { File, Paths } = await import('expo-file-system');
    return new File(Paths.cache, `rough-cut-${Date.now()}.mp4`).uri;
  },
  async render(plan, outPath, onProgress) {
    const RoughCut = (await import('../../modules/rough-cut/src')).default;
    const sub = RoughCut.addListener('onProgress', (e) => onProgress(e.fraction));
    try {
      return await RoughCut.render(plan, outPath);
    } finally {
      sub.remove();
    }
  },
  saveToAlbum: saveVideoToAlbum,
  async removeCacheFile(uri) {
    const { File, Paths } = await import('expo-file-system');
    const cache = Paths.cache.uri.endsWith('/') ? Paths.cache.uri : `${Paths.cache.uri}/`;
    if (!uri.startsWith(cache)) return;
    const f = new File(uri);
    if (f.exists) f.delete();
  },
  log: (msg, err) => console.warn(msg, err),
};

/**
 * Renders a cut plan to a 1080x1920 30 fps H.264/AAC MP4 in the cache, then copies it to the
 * album. An album failure is reported in `albumError` without losing the rendered file.
 */
export async function makeVideo(
  plan: CutPlan,
  onProgress: (fraction: number) => void,
  deps: RoughCutDeps = defaultDeps,
): Promise<MadeVideo> {
  if (plan.segments.length === 0) throw new Error('Nothing to render: no shots have a chosen clip.');
  const uri = await deps.render(plan, await deps.outPath(), onProgress);
  try {
    return { uri, albumAssetId: await deps.saveToAlbum(uri) };
  } catch (e) {
    return { uri, albumError: e instanceof Error ? e.message : String(e) };
  }
}

export interface RoughCutSession {
  /** Removes the previous render, then renders and saves like `makeVideo`. */
  make: (plan: CutPlan, onProgress: (fraction: number) => void) => Promise<MadeVideo>;
  /** Records the picked music copy, removing the previous one. */
  setMusic: (uri: string | undefined) => Promise<void>;
  /** Removes the last render and music copy (call when the make screen closes). */
  cleanup: () => Promise<void>;
}

/**
 * Owns the cache files of one make-video screen: each render's MP4 and the picked music copy.
 * The latest render stays while the screen is open (the preview plays it, and after an album
 * failure it is the only copy); everything is removed on the next render or on cleanup.
 */
export function createRoughCutSession(deps: RoughCutDeps = defaultDeps): RoughCutSession {
  let renderUri: string | undefined;
  let musicUri: string | undefined;
  const remove = async (uri: string | undefined) => {
    if (!uri) return;
    await deps.removeCacheFile(uri).catch((e) => deps.log('Cache cleanup failed', e));
  };
  return {
    async make(plan, onProgress) {
      const previous = renderUri;
      renderUri = undefined;
      await remove(previous);
      const video = await makeVideo(plan, onProgress, deps);
      renderUri = video.uri;
      return video;
    },
    async setMusic(uri) {
      if (uri === musicUri) return;
      const previous = musicUri;
      musicUri = uri;
      await remove(previous);
    },
    async cleanup() {
      const files = [renderUri, musicUri];
      renderUri = undefined;
      musicUri = undefined;
      for (const f of files) await remove(f);
    },
  };
}
