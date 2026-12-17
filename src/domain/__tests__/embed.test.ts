import { allowEmbedNavigation, embedUrl } from '../embed';

describe('embedUrl', () => {
  it('builds Instagram reel and post embeds', () => {
    expect(embedUrl('https://www.instagram.com/reel/Cabc_123/?igsh=x')).toBe('https://www.instagram.com/reel/Cabc_123/embed');
    expect(embedUrl('https://www.instagram.com/p/Cxyz-9/')).toBe('https://www.instagram.com/reel/Cxyz-9/embed');
  });
  it('builds TikTok embeds and rejects unresolvable short links', () => {
    expect(embedUrl('https://www.tiktok.com/@user/video/7234567890123456789?lang=en')).toBe('https://www.tiktok.com/embed/v2/7234567890123456789');
    expect(embedUrl('https://vm.tiktok.com/ZMabc123/')).toBeUndefined();
  });
  it('builds YouTube embeds from shorts, watch and youtu.be links', () => {
    expect(embedUrl('https://www.youtube.com/shorts/AbC_dEf-123')).toBe('https://www.youtube.com/embed/AbC_dEf-123');
    expect(embedUrl('https://www.youtube.com/watch?v=AbC_dEf-123&t=5')).toBe('https://www.youtube.com/embed/AbC_dEf-123');
    expect(embedUrl('https://youtu.be/AbC_dEf-123?si=q')).toBe('https://www.youtube.com/embed/AbC_dEf-123');
  });
  it('encodes the original Facebook link in the plugin URL', () => {
    const link = 'https://www.facebook.com/reel/123456789?mibextid=x';
    expect(embedUrl(link)).toBe(`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(link)}`);
  });
  it('returns undefined for garbage and unsupported links', () => {
    expect(embedUrl('not a url')).toBeUndefined();
    expect(embedUrl('')).toBeUndefined();
    expect(embedUrl('https://example.com/video/1')).toBeUndefined();
    expect(embedUrl('https://www.instagram.com/someuser/')).toBeUndefined();
    expect(embedUrl('https://www.youtube.com/')).toBeUndefined();
  });
});

describe('allowEmbedNavigation', () => {
  const embed = 'https://www.instagram.com/reel/Cabc/embed';
  it('allows the embed URL itself', () => {
    expect(allowEmbedNavigation(embed, { url: embed, isTopFrame: true })).toBe(true);
  });
  it('allows same-host top-frame navigation', () => {
    expect(allowEmbedNavigation(embed, { url: 'https://www.instagram.com/accounts/login/', isTopFrame: true })).toBe(true);
  });
  it('blocks off-host top-frame navigation', () => {
    expect(allowEmbedNavigation(embed, { url: 'https://evil.example/x', isTopFrame: true })).toBe(false);
    expect(allowEmbedNavigation(embed, { url: 'https://evil.example/x' })).toBe(false);
  });
  it('blocks non-https', () => {
    expect(allowEmbedNavigation(embed, { url: 'http://www.instagram.com/reel/Cabc/embed', isTopFrame: true })).toBe(false);
    expect(allowEmbedNavigation(embed, { url: 'http://cdn.example/x', isTopFrame: false })).toBe(false);
    expect(allowEmbedNavigation(embed, { url: 'intent://x', isTopFrame: true })).toBe(false);
  });
  it('allows off-host sub-frame loads', () => {
    expect(allowEmbedNavigation(embed, { url: 'https://cdn.example/frame', isTopFrame: false })).toBe(true);
  });
});
