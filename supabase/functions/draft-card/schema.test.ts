import { parseGlobalLimit, validateDraft } from './schema';

const base = {
  title: 'Sunrise over the pier',
  description: 'Slow reveal of the pier at dawn.',
  steps: ['Stand at the pier end', 'Hold the phone low', 'Tap record'],
  lens: 'main',
  angle: 'low, facing east',
  move: 'slow push-in (guess; the reference is a still)',
  light: 'golden',
  lengthSec: 4,
  tags: ['sunrise', 'pier'],
};

describe('validateDraft', () => {
  it('accepts a valid draft', () => {
    expect(validateDraft(base)).toEqual(base);
  });
  it('rejects unknown lens', () => {
    expect(validateDraft({ ...base, lens: 'macro' })).toBeNull();
  });
  it('rejects unknown light', () => {
    expect(validateDraft({ ...base, light: 'dusk' })).toBeNull();
  });
  it('rejects non-objects and missing title', () => {
    expect(validateDraft(null)).toBeNull();
    expect(validateDraft('x')).toBeNull();
    expect(validateDraft({ ...base, title: undefined })).toBeNull();
  });
  it('caps steps at 8', () => {
    const steps = Array.from({ length: 12 }, (_, i) => `step ${i}`);
    expect(validateDraft({ ...base, steps })!.steps).toEqual(steps.slice(0, 8));
  });
  it('clamps lengthSec to 1-15', () => {
    expect(validateDraft({ ...base, lengthSec: 0 })!.lengthSec).toBe(1);
    expect(validateDraft({ ...base, lengthSec: 99 })!.lengthSec).toBe(15);
  });
  it('fills missing tags with []', () => {
    const { tags: _t, ...noTags } = base;
    expect(validateDraft(noTags)!.tags).toEqual([]);
  });
});

describe('parseGlobalLimit', () => {
  it('defaults to 100 when unset, blank or invalid', () => {
    for (const v of [undefined, null, '', '  ', 'abc', '-5', '1.5', 'NaN']) expect(parseGlobalLimit(v)).toBe(100);
  });
  it('honours 0 (disables drafting) and positive values', () => {
    expect(parseGlobalLimit('0')).toBe(0);
    expect(parseGlobalLimit('250')).toBe(250);
  });
});
