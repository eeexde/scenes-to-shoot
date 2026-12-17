import type { Lens } from '../types';
import { lensLabel } from '../lens';

describe('lensLabel', () => {
  it('maps ultrawide to 0.6x', () => {
    expect(lensLabel('ultrawide')).toBe('0.6x');
  });

  it('maps main to 1x', () => {
    expect(lensLabel('main')).toBe('1x');
  });

  it('maps tele to 3x', () => {
    expect(lensLabel('tele')).toBe('3x');
  });

  it('covers every Lens value', () => {
    const lenses: Lens[] = ['ultrawide', 'main', 'tele'];
    for (const l of lenses) {
      expect(lensLabel(l)).toMatch(/^\d+(\.\d+)?x$/);
    }
  });
});
