import type { PathD } from 'clipper2-ts';
import type { Vec2Mm } from '@3da/core';
import { roundCoordMm } from '@3da/sketch';

export const CLIPPER_PRECISION_DIGITS = 4;
const DUPLICATE_EPS_MM = 1e-6;

/** Rounds Clipper output vertices and removes consecutive and closing duplicates. */
export function cleanClipperLoop(raw: PathD): readonly Vec2Mm[] {
  const cleaned: Vec2Mm[] = [];
  for (const pt of raw) {
    const next = { x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) };
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(next.x - prev.x, next.y - prev.y) <= DUPLICATE_EPS_MM) continue;
    cleaned.push(next);
  }
  while (cleaned.length >= 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (!first || !last || Math.hypot(last.x - first.x, last.y - first.y) > DUPLICATE_EPS_MM) break;
    cleaned.pop();
  }
  return cleaned;
}
