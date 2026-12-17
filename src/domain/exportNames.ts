const MAX_SLUG = 40;

/** File name for an exported clip: 1-based position zero-padded to 2 digits plus a [a-z0-9-] slug of the title. */
export function exportName(position: number, title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/, '');
  return `${String(position).padStart(2, '0')}_${slug || 'shot'}.mp4`;
}
