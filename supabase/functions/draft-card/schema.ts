// Pure TypeScript: no Deno APIs, no URL imports. Shared by index.ts and Jest.
export const LENSES = ['ultrawide', 'main', 'tele'] as const;
export const LIGHTS = ['golden', 'midday', 'blue', 'night', 'any'] as const;

export interface DraftFields {
  title: string;
  description: string;
  steps: string[];
  lens: (typeof LENSES)[number];
  angle: string;
  move: string;
  light: (typeof LIGHTS)[number];
  lengthSec: number;
  tags: string[];
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strList = (v: unknown, max: number): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, max)
    : [];

/** Returns a cleaned draft, or null when the model output is unusable. */
export function validateDraft(raw: unknown): DraftFields | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title);
  if (!title) return null;
  if (!(LENSES as readonly unknown[]).includes(r.lens)) return null;
  if (!(LIGHTS as readonly unknown[]).includes(r.light)) return null;
  const len = typeof r.lengthSec === 'number' && Number.isFinite(r.lengthSec) ? r.lengthSec : 3;
  return {
    title,
    description: str(r.description),
    steps: strList(r.steps, 8),
    lens: r.lens as DraftFields['lens'],
    angle: str(r.angle),
    move: str(r.move),
    light: r.light as DraftFields['light'],
    lengthSec: Math.min(15, Math.max(1, len)),
    tags: strList(r.tags, 8),
  };
}

export const DEFAULT_GLOBAL_LIMIT = 100;

/** Unset, blank or invalid -> 100. 0 is valid and means "reject every draft". */
export function parseGlobalLimit(raw: string | null | undefined): number {
  if (raw == null || raw.trim() === '') return DEFAULT_GLOBAL_LIMIT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_GLOBAL_LIMIT;
}
