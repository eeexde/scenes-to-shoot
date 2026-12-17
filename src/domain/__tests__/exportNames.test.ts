import { exportName } from '../exportNames';

describe('exportName', () => {
  it('slugs the title and zero-pads the position', () => {
    expect(exportName(1, 'Waterfall reveal!')).toBe('01_waterfall-reveal.mp4');
    expect(exportName(12, 'Pan')).toBe('12_pan.mp4');
  });
  it('strips unsafe characters and collapses dashes', () => {
    expect(exportName(3, '  A/B: "c" -- d?  ')).toBe('03_a-b-c-d.mp4');
  });
  it('falls back to "shot" for an empty or symbol-only title', () => {
    expect(exportName(1, '')).toBe('01_shot.mp4');
    expect(exportName(2, '!!!')).toBe('02_shot.mp4');
  });
  it('caps the slug at 40 chars without a trailing dash', () => {
    const name = exportName(1, 'a'.repeat(39) + ' bbbbbb');
    expect(name).toBe(`01_${'a'.repeat(39)}.mp4`);
    expect(name.length).toBe(3 + 39 + 4);
  });
});
