import type { Clip, Slot, VideoRecipe } from '../types';
import { canMakeVideo, isComplete, progress, recordLimitSec, RECORD_BUFFER_SEC, totalLength } from '../recipe';

function slot(id: string, position: number, lengthSec: number): Slot {
  return { id, recipeId: 'r1', position, cardId: `card-${id}`, lengthSec };
}

function clip(id: string, slotId: string, chosen: boolean): Clip {
  return {
    id,
    tripId: 't1',
    slotId,
    uri: `file:///${id}.mp4`,
    durationSec: 2,
    width: 1080,
    height: 1920,
    fps: 30,
    source: 'camera',
    chosen,
    createdAt: 0,
  };
}

// Slots deliberately given out of position order to check sorting.
const recipe: VideoRecipe = {
  id: 'r1',
  title: 'Test recipe',
  slots: [
    slot('s1', 1, 2),
    slot('s2', 2, 1),
    slot('s3', 3, 1),
    slot('s4', 4, 2),
    slot('s5', 5, 3),
    slot('s6', 6, 3),
  ],
};

describe('totalLength', () => {
  it('sums slot lengths', () => {
    expect(totalLength(recipe)).toBe(12);
  });

  it('is 0 for a recipe with no slots', () => {
    expect(totalLength({ id: 'r', title: 't', slots: [] })).toBe(0);
  });
});

describe('progress', () => {
  it('counts slots that have a chosen clip', () => {
    const clips = [clip('c1', 's1', true), clip('c2', 's2', true)];
    const result = progress(recipe, clips);
    expect(result.done).toBe(2);
    expect(result.total).toBe(6);
    expect(result.missingSlotIds).toEqual(['s3', 's4', 's5', 's6']);
  });

  it('ignores clips that are not chosen', () => {
    const clips = [clip('c1', 's1', false), clip('c2', 's2', true)];
    const result = progress(recipe, clips);
    expect(result.done).toBe(1);
    expect(result.missingSlotIds).toEqual(['s1', 's3', 's4', 's5', 's6']);
  });

  it('lists missing slots in position order regardless of slot array order', () => {
    const shuffled: VideoRecipe = {
      ...recipe,
      slots: [slot('s3', 3, 1), slot('s1', 1, 2), slot('s2', 2, 1)],
    };
    const result = progress(shuffled, [clip('c1', 's2', true)]);
    expect(result.missingSlotIds).toEqual(['s1', 's3']);
    expect(result.total).toBe(3);
  });

  it('reports zero done and all slots missing when there are no clips', () => {
    const result = progress(recipe, []);
    expect(result).toEqual({ done: 0, total: 6, missingSlotIds: ['s1', 's2', 's3', 's4', 's5', 's6'] });
  });
});

describe('isComplete', () => {
  it('is false until every slot has a chosen clip', () => {
    const clips = [clip('c1', 's1', true), clip('c2', 's2', true)];
    expect(isComplete(recipe, clips)).toBe(false);
  });

  it('is true when every slot has a chosen clip', () => {
    const clips = recipe.slots.map((s) => clip(`c-${s.id}`, s.id, true));
    expect(isComplete(recipe, clips)).toBe(true);
  });

  it('is false when all clips are unchosen', () => {
    const clips = recipe.slots.map((s) => clip(`c-${s.id}`, s.id, false));
    expect(isComplete(recipe, clips)).toBe(false);
  });
});

describe('recordLimitSec', () => {
  it('is slot length plus the record buffer', () => {
    expect(RECORD_BUFFER_SEC).toBe(1.5);
    expect(recordLimitSec(slot('s', 1, 4))).toBe(5.5);
  });
});

describe('canMakeVideo', () => {
  it('needs at least one slot with a chosen clip', () => {
    expect(canMakeVideo({ ...recipe, slots: [] }, [])).toBe(false);
    expect(canMakeVideo(recipe, [])).toBe(false);
    expect(canMakeVideo(recipe, [clip('c1', 's1', false)])).toBe(false);
    expect(canMakeVideo(recipe, [clip('c1', 's1', true)])).toBe(true);
  });
});
