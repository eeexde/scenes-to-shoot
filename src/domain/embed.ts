import type { Platform } from './types';

export function detectPlatform(link?: string): Platform | undefined {
  if (!link) return undefined;
  let host: string;
  try {
    host = new URL(link.trim()).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  const is = (d: string) => host === d || host.endsWith('.' + d);
  if (is('instagram.com')) return 'instagram';
  if (is('tiktok.com')) return 'tiktok';
  if (is('youtube.com') || is('youtu.be')) return 'youtube';
  if (is('facebook.com') || is('fb.watch')) return 'facebook';
  return 'other';
}

const ID = '([A-Za-z0-9_-]+)';

/**
 * Official embed URL for a reel link, or undefined when none can be built offline
 * (garbage, unsupported site, TikTok short links which need a network redirect to resolve).
 */
export function embedUrl(link: string): string | undefined {
  const platform = detectPlatform(link);
  if (!platform || platform === 'other') return undefined;
  const trimmed = link.trim();
  const url = new URL(trimmed);
  const path = url.pathname;
  switch (platform) {
    case 'instagram': {
      const m = path.match(new RegExp(`^/(?:reels?|p)/${ID}`));
      return m ? `https://www.instagram.com/reel/${m[1]}/embed` : undefined;
    }
    case 'tiktok': {
      const m = path.match(/\/video\/(\d+)/);
      return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : undefined;
    }
    case 'youtube': {
      let id: string | null | undefined;
      if (url.hostname.toLowerCase().endsWith('youtu.be')) id = path.match(new RegExp(`^/${ID}`))?.[1];
      else if (path.startsWith('/shorts/')) id = path.match(new RegExp(`^/shorts/${ID}`))?.[1];
      else if (path === '/watch') id = url.searchParams.get('v');
      return id && /^[A-Za-z0-9_-]+$/.test(id) ? `https://www.youtube.com/embed/${id}` : undefined;
    }
    case 'facebook':
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}`;
  }
}

/**
 * Navigation policy for the embed WebView: https only; the embed itself, same-host top-frame
 * navigations and the embed's own sub-frames are allowed; any other top-frame navigation is blocked.
 */
export function allowEmbedNavigation(embedUri: string, req: { url: string; isTopFrame?: boolean }): boolean {
  try {
    const target = new URL(req.url);
    if (target.protocol !== 'https:') return false;
    if (req.url === embedUri) return true;
    if (req.isTopFrame === false) return true;
    return target.hostname === new URL(embedUri).hostname;
  } catch {
    return false;
  }
}
