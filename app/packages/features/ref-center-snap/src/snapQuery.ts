import {
  DEFAULT_DISPLAY_UNIT,
  DEFAULT_PRECISION_BY_UNIT,
  formatLength,
  type DisplayUnit,
  type Vec3Mm,
} from '@3da/core';
import { collectUniversalSnapTargets } from './snapTargets';
import {
  DESKTOP_SNAP_RADIUS_PX,
  SNAP_PRIORITY_TIE_BAND_PX,
  UNIVERSAL_SNAP_PRIORITY,
  type UniversalSnapMatch,
  type UniversalSnapQueryArgs,
} from './types';

function scoreCandidate(
  distPx: number,
  priority: number,
  preferred: boolean,
  best: { readonly distancePx: number; readonly priority: number; readonly preferred: boolean },
): boolean {
  if (best.priority < 0) return true;
  if (Math.abs(distPx - best.distancePx) <= SNAP_PRIORITY_TIE_BAND_PX) {
    if (preferred !== best.preferred) return preferred;
    if (priority !== best.priority) return priority > best.priority;
    return distPx < best.distancePx;
  }
  return distPx < best.distancePx;
}

/** Finds the best universal reference snap target within magnetic screen radius. */
export function queryUniversalSnap(args: UniversalSnapQueryArgs): UniversalSnapMatch | null {
  if (!args.enabled || args.solids.length === 0) return null;
  const maxRadius = args.radiusPx ?? DESKTOP_SNAP_RADIUS_PX;
  const targets = collectUniversalSnapTargets(args.solids, args.includeKinds);
  let bestMatch: UniversalSnapMatch | null = null;
  let bestMeta = { distancePx: Infinity, priority: -1, preferred: false };

  for (const target of targets) {
    const scr = args.projectWorldToScreen(target.worldMm);
    if (!scr.visible) continue;
    const distPx = Math.hypot(args.pointerPx.x - scr.x, args.pointerPx.y - scr.y);
    if (distPx > maxRadius) continue;
    const priority = UNIVERSAL_SNAP_PRIORITY[target.kind];
    const preferred = args.preferHandleIds ? args.preferHandleIds.has(target.handleId) : false;
    if (scoreCandidate(distPx, priority, preferred, bestMeta)) {
      bestMeta = { distancePx: distPx, priority, preferred };
      bestMatch = {
        target,
        screen: { x: scr.x, y: scr.y },
        distancePx: distPx,
        unit: args.displayUnit,
        precision: args.precision,
      };
    }
  }
  return bestMatch;
}

/** Formats 3D world coordinates in the project's active display unit and precision. */
export function formatSnapCoords(
  worldMm: Vec3Mm,
  unit: DisplayUnit = DEFAULT_DISPLAY_UNIT,
  precision: number = DEFAULT_PRECISION_BY_UNIT[unit],
): string {
  const fmt = (v: number): string => formatLength(v, unit, { precision, includeUnit: false });
  return `${fmt(worldMm.x)}, ${fmt(worldMm.y)}, ${fmt(worldMm.z)} ${unit}`;
}
