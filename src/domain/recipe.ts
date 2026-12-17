import type { Clip, Slot, VideoRecipe } from './types';

export const RECORD_BUFFER_SEC = 1.5;

export function totalLength(r: VideoRecipe): number {
  return r.slots.reduce((sum, s) => sum + s.lengthSec, 0);
}

export function progress(
  r: VideoRecipe,
  clips: Clip[],
): { done: number; total: number; missingSlotIds: string[] } {
  const chosenSlotIds = new Set(clips.filter((c) => c.chosen).map((c) => c.slotId));
  const ordered = [...r.slots].sort((a, b) => a.position - b.position);
  const missingSlotIds = ordered.filter((s) => !chosenSlotIds.has(s.id)).map((s) => s.id);
  return {
    done: ordered.length - missingSlotIds.length,
    total: ordered.length,
    missingSlotIds,
  };
}

export function isComplete(r: VideoRecipe, clips: Clip[]): boolean {
  return progress(r, clips).missingSlotIds.length === 0;
}

export function recordLimitSec(slot: Slot): number {
  return slot.lengthSec + RECORD_BUFFER_SEC;
}

/** A video can be made once at least one slot has a chosen clip (an empty recipe cannot). */
export function canMakeVideo(r: VideoRecipe, clips: Clip[]): boolean {
  return progress(r, clips).done > 0;
}
