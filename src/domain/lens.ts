import type { Lens } from './types';

const LABELS: Record<Lens, string> = {
  ultrawide: '0.6x',
  main: '1x',
  tele: '3x',
};

export function lensLabel(l: Lens): string {
  return LABELS[l];
}
