import { buildCutPlan } from '../../domain/cutPlan';
import type { Clip, VideoRecipe } from '../../domain/types';
import { makeVideo, type RoughCutDeps } from '../roughCut';

const recipe: VideoRecipe = {
  id: 'r1',
  title: 'T',
  slots: [{ id: 's1', recipeId: 'r1', position: 1, cardId: 'c', lengthSec: 2 }],
};
const clip: Clip = {
  id: 'c1', tripId: 't1', slotId: 's1', uri: 'file:///c1.mp4', durationSec: 5, width: 3840, height: 2160,
  fps: 60, source: 'gallery', chosen: true, createdAt: 0,
};
const plan = buildCutPlan(recipe, [clip], { audio: 'original' });

function deps(over: Partial<RoughCutDeps> = {}): RoughCutDeps {
  return {
    outPath: async () => 'file:///cache/rough-cut-1.mp4',
    render: jest.fn(async (_p, out, onProgress) => {
      onProgress(0.5);
      return out;
    }),
    saveToAlbum: jest.fn(async () => 'asset-1'),
    ...over,
  };
}

describe('makeVideo', () => {
  it('renders to the cache path, reports progress and saves to the album', async () => {
    const d = deps();
    const progress: number[] = [];
    const res = await makeVideo(plan, (f) => progress.push(f), d);
    expect(d.render).toHaveBeenCalledWith(plan, 'file:///cache/rough-cut-1.mp4', expect.any(Function));
    expect(progress).toEqual([0.5]);
    expect(d.saveToAlbum).toHaveBeenCalledWith('file:///cache/rough-cut-1.mp4');
    expect(res).toEqual({ uri: 'file:///cache/rough-cut-1.mp4', albumAssetId: 'asset-1' });
  });

  it('keeps the rendered video when the album save fails', async () => {
    const d = deps({ saveToAlbum: async () => { throw new Error('Media library permission denied'); } });
    const res = await makeVideo(plan, () => {}, d);
    expect(res).toEqual({ uri: 'file:///cache/rough-cut-1.mp4', albumError: 'Media library permission denied' });
  });

  it('refuses an empty plan without rendering', async () => {
    const d = deps();
    await expect(makeVideo({ ...plan, segments: [] }, () => {}, d)).rejects.toThrow(/no shots/i);
    expect(d.render).not.toHaveBeenCalled();
  });

  it('passes render errors through', async () => {
    const d = deps({ render: async () => { throw new Error('Render failed (ERROR_CODE_DECODING_FAILED)'); } });
    await expect(makeVideo(plan, () => {}, d)).rejects.toThrow('ERROR_CODE_DECODING_FAILED');
    expect(d.saveToAlbum).not.toHaveBeenCalled();
  });
});
