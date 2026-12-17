import { useCallback, useEffect, useRef, useState } from 'react';

import type { DraftInput } from '../ai/draftCard';
import type { ShotCard } from '../domain/types';
import { UNTITLED_DRAFT } from '../domain/untitled';
import { parseSharedText } from './parseShared';

export const MAX_SHOTS = 3;

export type Phase = 'collect' | 'drafting' | 'edit';

export interface SharedFile {
  path: string;
  mimeType?: string | null;
}
export interface SharedIntent {
  files?: SharedFile[] | null;
  text?: string | null;
  webUrl?: string | null;
}

export interface SaveFlowDeps {
  importScreenshot: (uri: string) => Promise<string>;
  draftCard: (input: DraftInput) => Promise<ShotCard>;
  /** Returns picked image URIs (empty when cancelled). */
  pickImages: (limit: number) => Promise<string[]>;
  /** Persists the card (insert or update by id). */
  persistCard: (card: ShotCard) => Promise<void>;
  onError: (title: string, e: unknown) => void;
}

interface Args {
  hasShareIntent: boolean;
  shareIntent: SharedIntent;
  resetShareIntent: () => void;
  deps: SaveFlowDeps;
}

export function useSaveFlow({ hasShareIntent, shareIntent, resetShareIntent, deps }: Args) {
  const [phase, setPhase] = useState<Phase>('collect');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [link, setLink] = useState('');
  const [caption, setCaption] = useState('');
  const [card, setCard] = useState<ShotCard>();
  const depsRef = useRef(deps);
  const resetRef = useRef(resetShareIntent);
  useEffect(() => {
    depsRef.current = deps;
    resetRef.current = resetShareIntent;
  });
  const handled = useRef<SharedIntent | null>(null);

  const runDraft = useCallback(async (input: DraftInput) => {
    setPhase('drafting');
    try {
      const drafted = await depsRef.current.draftCard(input);
      // Persist right away so backing out or a second share never loses the draft or its screenshots.
      const persisted = drafted.title.trim() ? drafted : { ...drafted, title: UNTITLED_DRAFT };
      try {
        await depsRef.current.persistCard(persisted);
      } catch (e) {
        depsRef.current.onError('Could not save the draft', e);
      }
      setCard(persisted);
      setPhase('edit');
    } catch (e) {
      depsRef.current.onError('Could not draft the card', e);
      setPhase('collect');
    }
  }, []);

  // Each distinct incoming intent is consumed once, including repeat shares while mounted.
  useEffect(() => {
    if (!hasShareIntent || handled.current === shareIntent) return;
    handled.current = shareIntent;
    (async () => {
      setPhase('drafting');
      let shots: string[];
      let parsed: { link?: string; caption?: string };
      try {
        const files = (shareIntent.files ?? []).filter((f) => f.mimeType?.startsWith('image/')).slice(0, MAX_SHOTS);
        shots = [];
        for (const f of files) shots.push(await depsRef.current.importScreenshot(f.path));
        parsed = parseSharedText(shareIntent.text ?? shareIntent.webUrl ?? '');
      } catch (e) {
        depsRef.current.onError('Could not read the shared item', e);
        resetRef.current();
        setPhase('collect');
        return;
      }
      setScreenshots(shots);
      setLink(parsed.link ?? '');
      setCaption(parsed.caption ?? '');
      resetRef.current();
      await runDraft({ screenshots: shots, ...parsed });
    })();
  }, [hasShareIntent, shareIntent, runDraft]);

  const pick = useCallback(async () => {
    try {
      const room = MAX_SHOTS - screenshots.length;
      const uris = (await depsRef.current.pickImages(room)).slice(0, room);
      const added: string[] = [];
      for (const u of uris) added.push(await depsRef.current.importScreenshot(u));
      setScreenshots((s) => [...s, ...added].slice(0, MAX_SHOTS));
    } catch (e) {
      depsRef.current.onError('Could not add screenshots', e);
      setPhase('collect');
    }
  }, [screenshots.length]);

  const draft = useCallback(
    () => runDraft({ screenshots, link: link.trim() || undefined, caption: caption.trim() || undefined }),
    [runDraft, screenshots, link, caption],
  );

  return { phase, screenshots, link, setLink, caption, setCaption, card, pick, draft };
}
