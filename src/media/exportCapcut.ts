import { exportName } from '../domain/exportNames';
import type { Clip, VideoRecipe } from '../domain/types';
import { saveVideoToAlbum } from './clips';

export interface ExportDeps {
  /** Copies a file into the cache directory under `name`; returns the new URI. */
  copyToCache: (fromUri: string, name: string) => Promise<string>;
  /** Creates a camera-roll asset from the file in the named album. */
  saveToAlbum: (uri: string, albumName: string) => Promise<string>;
  /** Best-effort delete of a local file. */
  removeFile: (uri: string) => Promise<void>;
  openLink: (url: string) => Promise<void>;
}

export interface ExportResult {
  exported: number;
  total: number;
}

// Native modules load lazily so tests never touch them.
const defaultDeps: ExportDeps = {
  async copyToCache(fromUri, name) {
    const { File, Paths } = await import('expo-file-system');
    const dest = new File(Paths.cache, name);
    if (dest.exists) dest.delete();
    new File(fromUri).copy(dest);
    return dest.uri;
  },
  saveToAlbum: saveVideoToAlbum,
  async removeFile(uri) {
    const { File } = await import('expo-file-system');
    const f = new File(uri);
    if (f.exists) f.delete();
  },
  async openLink(url) {
    const { Linking } = await import('react-native');
    await Linking.openURL(url);
  },
};

/**
 * Copies the recipe's chosen clips, in slot order, into album "Scenes to Shoot – <trip> – <recipe>"
 * named `01_<card>.mp4`, `02_...` (numbering follows slot position, so skipped slots leave a gap)
 * so CapCut's picker lists them in order. Then opens the recipe's template link, if any.
 * `titles` maps cardId to card title.
 */
export async function exportForCapcut(
  recipe: VideoRecipe,
  clips: Clip[],
  tripName: string,
  titles: ReadonlyMap<string, string>,
  deps: ExportDeps = defaultDeps,
): Promise<ExportResult> {
  const safe = (n: string) => n.replace(/[/\\]/g, '-');
  const album = `Scenes to Shoot – ${safe(tripName)} – ${safe(recipe.title)}`;
  const chosen = new Map(clips.filter((c) => c.chosen).map((c) => [c.slotId, c]));
  const ordered = [...recipe.slots].sort((a, b) => a.position - b.position);
  let exported = 0;
  for (const [i, slot] of ordered.entries()) {
    const clip = chosen.get(slot.id);
    if (!clip) continue;
    const temp = await deps.copyToCache(clip.uri, exportName(i + 1, titles.get(slot.cardId) ?? ''));
    try {
      await deps.saveToAlbum(temp, album);
    } finally {
      await deps.removeFile(temp).catch(() => {});
    }
    exported += 1;
  }
  if (recipe.templateLink) await deps.openLink(recipe.templateLink);
  return { exported, total: ordered.length };
}
