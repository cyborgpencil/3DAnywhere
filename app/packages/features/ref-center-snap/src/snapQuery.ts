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
  type UniversalSnapTarget,
} from './types';

function computeFacingScore(
  target: UniversalSnapTarget,
  cameraPos: Vec3Mm | undefined,
  cameraTarget: Vec3Mm | undefined,
): number {
  if (!target.normal || !cameraPos) return 0;
  const vx = cameraPos.x - target.worldMm.x;
  const vy = cameraPos.y - target.worldMm.y;
  const vz = cameraPos.z - target.worldMm.z;
  const vl = Math.hypot(vx, vy, vz);
  if (vl > 1e-6) {
    return (vx * target.normal.x + vy * target.normal.y + vz * target.normal.z) / vl;
  }
  if (!cameraTarget) return 0;
  const fx = cameraPos.x - cameraTarget.x;
  const fy = cameraPos.y - cameraTarget.y;
  const fz = cameraPos.z - cameraTarget.z;
  const fl = Math.hypot(fx, fy, fz);
  return fl > 1e-6 ? (fx * target.normal.x + fy * target.normal.y + fz * target.normal.z) / fl : 0;
}

function scoreCandidate(
  distPx: number,
  priority: number,
  preferred: boolean,
  faceMatched: boolean,
  facing: number,
  best: {
    readonly distancePx: number;
    readonly priority: number;
    readonly preferred: boolean;
    readonly faceMatched: boolean;
    readonly facing: number;
  },
): boolean {
  if (best.priority < 0) return true;
  if (Math.abs(distPx - best.distancePx) <= SNAP_PRIORITY_TIE_BAND_PX) {
    if (preferred !== best.preferred) return preferred;
    if (priority !== best.priority) return priority > best.priority;
    if (faceMatched !== best.faceMatched) return faceMatched;
    if (Math.abs(facing - best.facing) > 0.05) return facing > best.facing;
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
  let bestMeta = {
    distancePx: Infinity,
    priority: -1,
    preferred: false,
    faceMatched: false,
    facing: 0,
  };

  for (const target of targets) {
    const scr = args.projectWorldToScreen(target.worldMm);
    if (!scr.visible) continue;
    const distPx = Math.hypot(args.pointerPx.x - scr.x, args.pointerPx.y - scr.y);
    if (distPx > maxRadius) continue;
    const priority = UNIVERSAL_SNAP_PRIORITY[target.kind];
    const preferred = args.preferHandleIds ? args.preferHandleIds.has(target.handleId) : false;
    const faceMatched = Boolean(
      args.preferFace &&
      target.faceId !== undefined &&
      target.handleId === args.preferFace.handleId &&
      target.faceId === args.preferFace.faceId,
    );
    const facing = computeFacingScore(target, args.cameraPositionMm, args.cameraTargetMm);
    if (scoreCandidate(distPx, priority, preferred, faceMatched, facing, bestMeta)) {
      bestMeta = { distancePx: distPx, priority, preferred, faceMatched, facing };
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
