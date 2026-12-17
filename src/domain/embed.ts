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
