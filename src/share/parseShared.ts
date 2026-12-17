const URL_RE = /https?:\/\/\S+/i;

/** First http(s) URL becomes the link; the rest of the text (trimmed, whitespace-collapsed at the seam) is the caption. */
export function parseSharedText(text: string): { link?: string; caption?: string } {
  const m = URL_RE.exec(text);
  const out: { link?: string; caption?: string } = {};
  let rest = text;
  if (m) {
    out.link = m[0];
    rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/[ \t]{2,}/g, ' ');
  }
  rest = rest.trim();
  if (rest) out.caption = rest;
  return out;
}
