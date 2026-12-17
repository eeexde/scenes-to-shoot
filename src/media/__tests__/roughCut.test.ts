import { buildCutPlan } from '../../domain/cutPlan';
import type { Clip, VideoRecipe } from '../../domain/types';
import { createRoughCutSession, makeVideo, type RoughCutDeps } from '../roughCut';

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
    removeCacheFile: jest.fn(async () => {}),
    log: jest.fn(),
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

describe('createRoughCutSession', () => {
  function sessionDeps() {
    let n = 0;
    return deps({ outPath: async () => `file:///cache/rough-cut-${++n}.mp4` });
  }

  it('removes the previous render when a new render starts', async () => {
    const d = sessionDeps();
    const session = createRoughCutSession(d);
    await session.make(plan, () => {});
    expect(d.removeCacheFile).not.toHaveBeenCalled();
    await session.make(plan, () => {});
    expect(d.removeCacheFile).toHaveBeenCalledWith('file:///cache/rough-cut-1.mp4');
    expect(d.removeCacheFile).not.toHaveBeenCalledWith('file:///cache/rough-cut-2.mp4');
  });

  it('removes the previous music copy when another file is picked', async () => {
    const d = sessionDeps();
    const session = createRoughCutSession(d);
    await session.setMusic('file:///cache/DocumentPicker/a.m4a');
    await session.setMusic('file:///cache/DocumentPicker/b.m4a');
    expect(d.removeCacheFile).toHaveBeenCalledTimes(1);
    expect(d.removeCacheFile).toHaveBeenCalledWith('file:///cache/DocumentPicker/a.m4a');
  });

  it('cleanup removes the last render and the music copy, even after an album failure', async () => {
    const d = { ...sessionDeps(), saveToAlbum: async () => { throw new Error('denied'); } };
    const session = createRoughCutSession(d);
    await session.setMusic('file:///cache/DocumentPicker/a.m4a');
    const res = await session.make(plan, () => {});
    expect(res.albumError).toBe('denied');
    expect(d.removeCacheFile).not.toHaveBeenCalled(); // only copy stays while the screen is open
    await session.cleanup();
    expect(d.removeCacheFile).toHaveBeenCalledWith('file:///cache/rough-cut-1.mp4');
    expect(d.removeCacheFile).toHaveBeenCalledWith('file:///cache/DocumentPicker/a.m4a');
  });

  it('cleanup with nothing made removes nothing, and a failed removal does not throw', async () => {
    const d = { ...sessionDeps(), removeCacheFile: jest.fn(async () => { throw new Error('busy'); }) };
    const session = createRoughCutSession(d);
    await session.cleanup();
    expect(d.removeCacheFile).not.toHaveBeenCalled();
    await session.make(plan, () => {});
    await expect(session.cleanup()).resolves.toBeUndefined();
  });
});
