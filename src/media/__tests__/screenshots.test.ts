import { importScreenshot, type ScreenshotDeps } from '../screenshots';

function deps(w: number, h: number): ScreenshotDeps & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    newId: () => 'id1',
    async resizeToJpeg(uri, resize) {
      calls.push({ uri, resize });
      return { uri: 'file:///cache/out.jpg', width: w, height: h };
    },
    async copyToScreens(from, name) {
      calls.push({ from, name });
      return `file:///docs/screens/${name}`;
    },
  };
}

describe('importScreenshot', () => {
  it('resizes a portrait image by height to 1440 and stores as <id>.jpg', async () => {
    const d = deps(1000, 3000);
    const out = await importScreenshot('content://pick/1', d);
    expect(out).toBe('file:///docs/screens/id1.jpg');
    expect(d.calls).toEqual([
      { uri: 'content://pick/1', resize: undefined },
      { uri: 'content://pick/1', resize: { height: 1440 } },
      { from: 'file:///cache/out.jpg', name: 'id1.jpg' },
    ]);
  });
  it('resizes landscape by width', async () => {
    const d = deps(4000, 2000);
    await importScreenshot('content://pick/2', d);
    expect(d.calls[1]).toEqual({ uri: 'content://pick/2', resize: { width: 1440 } });
  });
  it('does not upscale small images', async () => {
    const d = deps(800, 1200);
    await importScreenshot('content://pick/3', d);
    expect(d.calls).toEqual([
      { uri: 'content://pick/3', resize: undefined },
      { from: 'file:///cache/out.jpg', name: 'id1.jpg' },
    ]);
  });
});
