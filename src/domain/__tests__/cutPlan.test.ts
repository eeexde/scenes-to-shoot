import { buildCutPlan, lowFpsSlotIds, MissingMusicError } from '../cutPlan';
import type { Clip, Slot, VideoRecipe } from '../types';

function slot(id: string, position: number, lengthSec: number): Slot {
  return { id, recipeId: 'r1', position, cardId: `card-${id}`, lengthSec };
}

function clip(id: string, slotId: string, durationSec: number, chosen = true, fps = 30): Clip {
  return {
    id, tripId: 't1', slotId, uri: `file:///${id}.mp4`, durationSec, width: 1080, height: 1920,
    fps, source: 'camera', chosen, createdAt: 0,
  };
}

// Slots deliberately out of position order to check sorting.
const recipe: VideoRecipe = {
  id: 'r1',
  title: 'Test',
  slots: [slot('s2', 2, 1), slot('s1', 1, 2), slot('s3', 3, 3)],
};
const full = [clip('c1', 's1', 5.5), clip('c2', 's2', 5.5), clip('c3', 's3', 5.5)];

describe('buildCutPlan', () => {
  it('cuts each slot length from the start of its chosen clip, in position order', () => {
    const plan = buildCutPlan(recipe, full, { audio: 'original' });
    expect(plan.segments).toEqual([
      { uri: 'file:///c1.mp4', startSec: 0, endSec: 2 },
      { uri: 'file:///c2.mp4', startSec: 0, endSec: 1 },
      { uri: 'file:///c3.mp4', startSec: 0, endSec: 3 },
    ]);
    expect(plan).toMatchObject({ skippedSlotIds: [], audio: 'original', width: 1080, height: 1920, fps: 30 });
  });

  it('starts at the in-point', () => {
    const plan = buildCutPlan(recipe, full, { audio: 'original', inPoints: { s1: 1.2 } });
    expect(plan.segments[0].startSec).toBeCloseTo(1.2);
    expect(plan.segments[0].endSec).toBeCloseTo(3.2);
  });

  it('uses the whole clip when it is shorter than the slot', () => {
    const plan = buildCutPlan(recipe, [clip('c1', 's1', 5.5), clip('c2', 's2', 0.7), clip('c3', 's3', 5.5)], {
      audio: 'original',
    });
    expect(plan.segments[1]).toEqual({ uri: 'file:///c2.mp4', startSec: 0, endSec: 0.7 });
  });

  it('clamps an in-point past duration - length', () => {
    const plan = buildCutPlan(recipe, full, { audio: 'original', inPoints: { s1: 5, s2: -1 } });
    expect(plan.segments[0].startSec).toBeCloseTo(3.5);
    expect(plan.segments[0].endSec).toBeCloseTo(5.5);
    expect(plan.segments[1]).toMatchObject({ startSec: 0, endSec: 1 });
  });

  it('skips slots without a chosen clip', () => {
    const plan = buildCutPlan(recipe, [clip('c1', 's1', 5.5), clip('c2', 's2', 5.5, false), clip('c3', 's3', 5.5)], {
      audio: 'original',
    });
    expect(plan.skippedSlotIds).toEqual(['s2']);
    expect(plan.segments.map((s) => s.uri)).toEqual(['file:///c1.mp4', 'file:///c3.mp4']);
  });

  it('uses the chosen take when a slot has several', () => {
    const plan = buildCutPlan(recipe, [...full, clip('old', 's1', 9, false)], { audio: 'original' });
    expect(plan.segments[0].uri).toBe('file:///c1.mp4');
  });

  it('carries the music file', () => {
    const plan = buildCutPlan(recipe, full, { audio: 'music', musicUri: 'file:///song.m4a' });
    expect(plan).toMatchObject({ audio: 'music', musicUri: 'file:///song.m4a' });
  });

  it('throws MissingMusicError for music without a file', () => {
    expect(() => buildCutPlan(recipe, full, { audio: 'music' })).toThrow(MissingMusicError);
  });
});

describe('lowFpsSlotIds', () => {
  it('lists slots, in position order, whose chosen clip is under 29.5 fps', () => {
    const clips = [
      clip('c1', 's1', 5, true, 24),
      clip('c2', 's2', 5, true, 29.97),
      clip('c3', 's3', 5, true, 25),
      clip('old', 's2', 5, false, 15),
    ];
    expect(lowFpsSlotIds(recipe, clips)).toEqual(['s1', 's3']);
  });

  it('ignores slots without a chosen clip and 60 fps sources', () => {
    expect(lowFpsSlotIds(recipe, [clip('c1', 's1', 5, true, 60)])).toEqual([]);
  });
});
