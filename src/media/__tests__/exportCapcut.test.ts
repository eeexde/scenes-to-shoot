import type { Clip, VideoRecipe } from '../../domain/types';
import { exportForCapcut, type ExportDeps } from '../exportCapcut';

const recipe: VideoRecipe = {
  id: 'r1', title: 'Cabin', templateLink: 'https://capcut.example/t',
  slots: [
    { id: 's2', recipeId: 'r1', position: 1, cardId: 'c2', lengthSec: 3 },
    { id: 's1', recipeId: 'r1', position: 0, cardId: 'c1', lengthSec: 3 },
    { id: 's3', recipeId: 'r1', position: 2, cardId: 'c3', lengthSec: 3 },
  ],
};
const clip = (slotId: string, chosen = true): Clip => ({
  id: `k-${slotId}`, tripId: 't', slotId, uri: `file:///docs/${slotId}.mp4`, durationSec: 4,
  width: 1080, height: 1920, fps: 30, source: 'camera', chosen, createdAt: 1,
});
const titles = new Map([['c1', 'Wide'], ['c2', 'Detail!'], ['c3', 'Exit']]);

function makeDeps() {
  const calls: string[] = [];
  const deps: ExportDeps = {
    copyToCache: async (from, name) => { calls.push(`copy ${from} -> ${name}`); return `file:///cache/${name}`; },
    saveToAlbum: async (uri, album) => { calls.push(`save ${uri} @ ${album}`); return 'id'; },
    removeFile: async (uri) => { calls.push(`rm ${uri}`); },
    openLink: async (url) => { calls.push(`open ${url}`); },
  };
  return { calls, deps };
}

describe('exportForCapcut', () => {
  it('exports chosen clips in slot order with numbered names, removes temp copies, opens the link', async () => {
    const { calls, deps } = makeDeps();
    const res = await exportForCapcut(recipe, [clip('s1'), clip('s2'), clip('s3')], 'Iceland', titles, deps);
    const album = 'Scenes to Shoot – Iceland – Cabin';
    expect(calls).toEqual([
      'copy file:///docs/s1.mp4 -> 01_wide.mp4', `save file:///cache/01_wide.mp4 @ ${album}`, 'rm file:///cache/01_wide.mp4',
      'copy file:///docs/s2.mp4 -> 02_detail.mp4', `save file:///cache/02_detail.mp4 @ ${album}`, 'rm file:///cache/02_detail.mp4',
      'copy file:///docs/s3.mp4 -> 03_exit.mp4', `save file:///cache/03_exit.mp4 @ ${album}`, 'rm file:///cache/03_exit.mp4',
      'open https://capcut.example/t',
    ]);
    expect(res).toEqual({ exported: 3, total: 3 });
  });

  it('replaces / and \\ in trip and recipe names when building the album name', async () => {
    const { calls, deps } = makeDeps();
    await exportForCapcut({ ...recipe, title: 'A/B\\C' }, [clip('s1')], 'Rio/2026', titles, deps);
    expect(calls).toContain('save file:///cache/01_wide.mp4 @ Scenes to Shoot – Rio-2026 – A-B-C');
  });

  it('skips slots without a chosen clip but keeps slot numbering', async () => {
    const { calls, deps } = makeDeps();
    const res = await exportForCapcut(recipe, [clip('s1'), clip('s2', false)], 'T', titles, deps);
    expect(res).toEqual({ exported: 1, total: 3 });
    expect(calls.filter((c) => c.startsWith('copy'))).toEqual(['copy file:///docs/s1.mp4 -> 01_wide.mp4']);
  });

  it('removes the temp copy even when the album save fails, and does not open the link', async () => {
    const { calls, deps } = makeDeps();
    deps.saveToAlbum = async () => { throw new Error('denied'); };
    await expect(exportForCapcut(recipe, [clip('s1')], 'T', titles, deps)).rejects.toThrow('denied');
    expect(calls).toContain('rm file:///cache/01_wide.mp4');
    expect(calls.some((c) => c.startsWith('open'))).toBe(false);
  });

  it('does not open a link when none is set', async () => {
    const { calls, deps } = makeDeps();
    await exportForCapcut({ ...recipe, templateLink: undefined }, [clip('s1')], 'T', titles, deps);
    expect(calls.some((c) => c.startsWith('open'))).toBe(false);
  });
});
