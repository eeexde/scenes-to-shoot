import type { Clip, VideoRecipe } from './types';

export type AudioMode = 'original' | 'music';

export interface CutSegment {
  uri: string;
  startSec: number;
  endSec: number;
}

export interface CutPlan {
  segments: CutSegment[];
  skippedSlotIds: string[];
  audio: AudioMode;
  musicUri?: string;
  width: 1080;
  height: 1920;
  fps: 30;
}

export interface CutPlanOptions {
  audio: AudioMode;
  musicUri?: string;
  /** Seconds into the chosen clip where each slot starts, keyed by slot id. Default 0. */
  inPoints?: Record<string, number>;
}

export class MissingMusicError extends Error {
  constructor() {
    super('Pick a music file or switch audio to Original.');
    this.name = 'MissingMusicError';
  }
}

/** Latest valid in-point for a slot: the clip must still cover the slot length after it. */
export function maxInPoint(clipDurationSec: number, slotLengthSec: number): number {
  return Math.max(0, clipDurationSec - slotLengthSec);
}

/**
 * Turns a recipe plus the trip's clips into an ordered list of cuts. Each slot takes its chosen
 * clip from the (clamped) in-point for the slot length, or the whole clip if it is shorter.
 * Slots with no chosen clip are skipped and reported.
 */
export function buildCutPlan(recipe: VideoRecipe, clips: Clip[], opts: CutPlanOptions): CutPlan {
  if (opts.audio === 'music' && !opts.musicUri) throw new MissingMusicError();
  const chosen = new Map(clips.filter((c) => c.chosen).map((c) => [c.slotId, c]));
  const segments: CutSegment[] = [];
  const skippedSlotIds: string[] = [];
  for (const slot of [...recipe.slots].sort((a, b) => a.position - b.position)) {
    const clip = chosen.get(slot.id);
    if (!clip) {
      skippedSlotIds.push(slot.id);
      continue;
    }
    const wanted = opts.inPoints?.[slot.id] ?? 0;
    const startSec = Math.min(Math.max(0, wanted), maxInPoint(clip.durationSec, slot.lengthSec));
    const endSec = Math.min(startSec + slot.lengthSec, clip.durationSec);
    segments.push({ uri: clip.uri, startSec, endSec });
  }
  return {
    segments,
    skippedSlotIds,
    audio: opts.audio,
    ...(opts.audio === 'music' ? { musicUri: opts.musicUri } : {}),
    width: 1080,
    height: 1920,
    fps: 30,
  };
}

/** Below this a source cannot fill 30 fps output; Media3 1.9 only drops frames, never repeats them. */
export const LOW_FPS_THRESHOLD = 29.5;

/** Slot ids, in position order, whose chosen clip is slower than the 30 fps output. */
export function lowFpsSlotIds(recipe: VideoRecipe, clips: Clip[]): string[] {
  const chosen = new Map(clips.filter((c) => c.chosen).map((c) => [c.slotId, c]));
  return [...recipe.slots]
    .sort((a, b) => a.position - b.position)
    .filter((s) => {
      const c = chosen.get(s.id);
      return !!c && c.fps < LOW_FPS_THRESHOLD;
    })
    .map((s) => s.id);
}
