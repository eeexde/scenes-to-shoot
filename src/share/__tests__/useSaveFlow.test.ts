import { act, renderHook, waitFor } from '@testing-library/react-native';

import type { ShotCard } from '../../domain/types';
import { useSaveFlow, type SaveFlowDeps, type SharedIntent } from '../useSaveFlow';

const card = (title: string) => ({ id: title, title, screenshots: [] }) as unknown as ShotCard;

function mk(over: Partial<SaveFlowDeps> = {}): SaveFlowDeps {
  return {
    importScreenshot: jest.fn(async (u: string) => `local:${u}`),
    draftCard: jest.fn(async (i) => card(i.link ?? 'none')),
    pickImages: jest.fn(async () => ['content://1']),
    persistCard: jest.fn(async () => {}),
    onError: jest.fn(),
    ...over,
  };
}
const intent = (text: string): SharedIntent => ({ files: [], text });

describe('useSaveFlow', () => {
  it('processes a repeat share while mounted', async () => {
    const deps = mk();
    const reset = jest.fn();
    const { result, rerender } = await renderHook(
      (p: { has: boolean; si: SharedIntent }) =>
        useSaveFlow({ hasShareIntent: p.has, shareIntent: p.si, resetShareIntent: reset, deps }),
      { initialProps: { has: true, si: intent('https://a.com') } },
    );
    await waitFor(() => expect(result.current.card?.title).toBe('https://a.com'));
    await rerender({ has: false, si: intent('') });
    await rerender({ has: true, si: intent('https://b.com') });
    await waitFor(() => expect(result.current.card?.title).toBe('https://b.com'));
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('pick failure alerts and stays in collect', async () => {
    const deps = mk({ importScreenshot: jest.fn().mockRejectedValue(new Error('bad')) });
    const { result } = await renderHook(() =>
      useSaveFlow({ hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn(), deps }),
    );
    await act(async () => { await result.current.pick(); });
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('collect');
  });

  it('draft rejection alerts and returns to collect', async () => {
    const deps = mk({ draftCard: jest.fn().mockRejectedValue(new Error('x')) });
    const { result } = await renderHook(() =>
      useSaveFlow({ hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn(), deps }),
    );
    await act(async () => { await result.current.draft(); });
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('collect');
  });

  it('persists the drafted card before the user taps Save', async () => {
    const deps = mk();
    const si = intent('https://a.com');
    const { result } = await renderHook(() =>
      useSaveFlow({ hasShareIntent: true, shareIntent: si, resetShareIntent: jest.fn(), deps }),
    );
    await waitFor(() => expect(result.current.phase).toBe('edit'));
    expect(deps.persistCard).toHaveBeenCalledTimes(1);
    expect((deps.persistCard as jest.Mock).mock.calls[0][0].title).toBe('https://a.com');
  });

  it('persists an AI-failed/offline draft as isDraft with screenshots and a placeholder title', async () => {
    const failed = { id: 'f1', title: '', screenshots: ['local:x'], isDraft: true } as unknown as ShotCard;
    const deps = mk({ draftCard: jest.fn(async () => failed) });
    const si = intent('https://a.com');
    const { result } = await renderHook(() =>
      useSaveFlow({ hasShareIntent: true, shareIntent: si, resetShareIntent: jest.fn(), deps }),
    );
    await waitFor(() => expect(result.current.phase).toBe('edit'));
    const saved = (deps.persistCard as jest.Mock).mock.calls[0][0];
    expect(saved).toMatchObject({ id: 'f1', title: 'Untitled draft', isDraft: true, screenshots: ['local:x'] });
    expect(result.current.card?.id).toBe('f1');
  });

  it('a second share leaves the first card persisted', async () => {
    const db = new Map<string, ShotCard>();
    const deps = mk({ persistCard: jest.fn(async (c: ShotCard) => { db.set(c.id, c); }) });
    const { result, rerender } = await renderHook(
      (p: { has: boolean; si: SharedIntent }) =>
        useSaveFlow({ hasShareIntent: p.has, shareIntent: p.si, resetShareIntent: jest.fn(), deps }),
      { initialProps: { has: true, si: intent('https://a.com') } },
    );
    await waitFor(() => expect(result.current.card?.title).toBe('https://a.com'));
    await rerender({ has: true, si: intent('https://b.com') });
    await waitFor(() => expect(result.current.card?.title).toBe('https://b.com'));
    expect([...db.keys()].sort()).toEqual(['https://a.com', 'https://b.com']);
  });

  it('persist failure alerts but still opens the editor', async () => {
    const deps = mk({ persistCard: jest.fn().mockRejectedValue(new Error('disk')) });
    const { result } = await renderHook(() =>
      useSaveFlow({ hasShareIntent: false, shareIntent: {}, resetShareIntent: jest.fn(), deps }),
    );
    await act(async () => { await result.current.draft(); });
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('edit');
  });
});
