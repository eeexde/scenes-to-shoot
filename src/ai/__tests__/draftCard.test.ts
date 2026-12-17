jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

import { draftCard } from '../draftCard';
import { detectPlatform } from '../../domain/embed';

const shots = ['file:///a.jpg', 'file:///b.jpg'];
const prepare = async (uris: string[]) => uris.map((u) => `b64:${u}`);

function expectFallback(card: Awaited<ReturnType<typeof draftCard>>) {
  expect(card.isDraft).toBe(true);
  expect(card.isStarter).toBe(false);
  expect(card.screenshots).toEqual(shots);
  expect(card.title).toBe('');
  expect(card.description).toBe('');
  expect(card.steps).toEqual([]);
  expect(card.tags).toEqual([]);
  expect(card.lens).toBe('main');
  expect(card.light).toBe('any');
  expect(card.angle).toBe('');
  expect(card.move).toBe('');
  expect(card.lengthSec).toBe(3);
  expect(card.id).toBeTruthy();
}

describe('draftCard', () => {
  it('falls back to a draft when offline (invoke rejects)', async () => {
    const invoke = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const card = await draftCard({ screenshots: shots }, { invoke, prepareImages: prepare });
    expectFallback(card);
  });

  it('falls back when the function returns {error:"limit"}', async () => {
    const invoke = jest.fn().mockResolvedValue({ error: 'limit' });
    expectFallback(await draftCard({ screenshots: shots }, { invoke, prepareImages: prepare }));
  });

  it('falls back when image preparation throws', async () => {
    const invoke = jest.fn();
    const card = await draftCard(
      { screenshots: shots },
      { invoke, prepareImages: async () => { throw new Error('boom'); } },
    );
    expectFallback(card);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('falls back on a malformed success payload', async () => {
    const invoke = jest.fn().mockResolvedValue({ card: { title: 5 } });
    expectFallback(await draftCard({ screenshots: shots }, { invoke, prepareImages: prepare }));
  });

  it('returns a non-draft card on success and sends images, caption, link', async () => {
    const fields = {
      title: 'Pier sunrise', description: 'd', steps: ['one'], lens: 'tele',
      angle: 'low', move: 'static', light: 'golden', lengthSec: 5, tags: ['pier'],
    };
    const invoke = jest.fn().mockResolvedValue({ card: fields });
    const link = 'https://www.facebook.com/reel/1112379188215233';
    const card = await draftCard(
      { screenshots: shots, caption: 'cap', link },
      { invoke, prepareImages: prepare },
    );
    expect(invoke).toHaveBeenCalledWith({ images: ['b64:file:///a.jpg', 'b64:file:///b.jpg'], caption: 'cap', link });
    expect(card).toMatchObject({ ...fields, isDraft: false, isStarter: false, screenshots: shots, link, platform: 'facebook' });
  });

  it('resolves to the draft fallback when invoke never resolves (20 s timeout)', async () => {
    jest.useFakeTimers();
    try {
      const invoke = jest.fn(() => new Promise<unknown>(() => {}));
      const p = draftCard({ screenshots: shots }, { invoke, prepareImages: prepare });
      await jest.advanceTimersByTimeAsync(20_000);
      expectFallback(await p);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sends at most 3 images', async () => {
    const invoke = jest.fn().mockResolvedValue({ error: 'upstream' });
    const many = ['1', '2', '3', '4', '5'];
    await draftCard({ screenshots: many }, { invoke, prepareImages: prepare });
    expect(invoke.mock.calls[0][0].images).toHaveLength(3);
  });
});

describe('detectPlatform', () => {
  it.each([
    ['https://www.facebook.com/reel/1112379188215233', 'facebook'],
    ['https://fb.watch/abc/', 'facebook'],
    ['https://www.instagram.com/reel/Cxyz/', 'instagram'],
    ['https://www.tiktok.com/@u/video/123', 'tiktok'],
    ['https://vm.tiktok.com/ZMabc/', 'tiktok'],
    ['https://www.youtube.com/shorts/abc123', 'youtube'],
    ['https://youtu.be/abc123', 'youtube'],
    ['https://example.com/v', 'other'],
  ])('%s -> %s', (url, expected) => {
    expect(detectPlatform(url)).toBe(expected);
  });
  it('returns undefined for missing or garbage', () => {
    expect(detectPlatform(undefined)).toBeUndefined();
    expect(detectPlatform('')).toBeUndefined();
    expect(detectPlatform('not a url')).toBeUndefined();
  });
});
