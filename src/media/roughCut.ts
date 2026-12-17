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
