import { newId } from '../domain/id';
import { detectPlatform } from '../domain/embed';
import type { ShotCard } from '../domain/types';
import { validateDraft } from '../../supabase/functions/draft-card/schema';
import type { DraftRequest } from './supabase';

export interface DraftInput {
  screenshots: string[];
  caption?: string;
  link?: string;
}

export interface DraftDeps {
  invoke: (body: DraftRequest) => Promise<unknown>;
  prepareImages: (uris: string[]) => Promise<string[]>;
}

// Native modules are loaded lazily so tests (and offline paths) never touch them.
const defaultDeps: DraftDeps = {
  invoke: async (body) => (await import('./supabase')).invokeDraft(body),
  prepareImages: async (uris) => (await import('./images')).prepareImages(uris),
};

const MAX_IMAGES = 3;

function base(input: DraftInput): ShotCard {
  return {
    id: newId(),
    title: '',
    description: '',
    steps: [],
    lens: 'main',
    angle: '',
    move: '',
    light: 'any',
    lengthSec: 3,
    tags: [],
    screenshots: input.screenshots,
    link: input.link,
    platform: detectPlatform(input.link),
    isDraft: true,
    isStarter: false,
    createdAt: Date.now(),
  };
}

/** Always resolves: any failure yields an empty draft with screenshots kept. */
export async function draftCard(input: DraftInput, deps: DraftDeps = defaultDeps): Promise<ShotCard> {
  const card = base(input);
  try {
    const images = await deps.prepareImages(input.screenshots.slice(0, MAX_IMAGES));
    const res = (await deps.invoke({ images, caption: input.caption, link: input.link })) as
      | { card?: unknown; error?: string }
      | null
      | undefined;
    if (!res || res.error) return card;
    const fields = validateDraft(res.card);
    if (!fields) return card;
    return { ...card, ...fields, isDraft: false };
  } catch {
    return card;
  }
}
