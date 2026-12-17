import { parseSharedText } from '../parseShared';

describe('parseSharedText', () => {
  it('returns link only for a bare URL', () => {
    expect(parseSharedText('https://www.instagram.com/reel/abc/')).toEqual({
      link: 'https://www.instagram.com/reel/abc/',
    });
  });
  it('splits first URL from the remaining caption', () => {
    expect(parseSharedText('Look at this drone shot https://youtu.be/xyz so good')).toEqual({
      link: 'https://youtu.be/xyz',
      caption: 'Look at this drone shot so good',
    });
  });
  it('only the first URL is the link; later ones stay in the caption', () => {
    expect(parseSharedText('http://a.com/1 and http://b.com/2')).toEqual({
      link: 'http://a.com/1',
      caption: 'and http://b.com/2',
    });
  });
  it('plain text becomes the caption', () => {
    expect(parseSharedText('  just words \n')).toEqual({ caption: 'just words' });
  });
  it('empty input yields nothing', () => {
    expect(parseSharedText('   ')).toEqual({});
  });
  it('ignores non-http schemes', () => {
    expect(parseSharedText('ftp://x.com hi')).toEqual({ caption: 'ftp://x.com hi' });
  });
});
