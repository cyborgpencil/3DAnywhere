import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathsD,
} from 'clipper2-ts';
import type { CamTool, CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import type { Cam25dInput } from './cam25dOps';
import { buildZPasses, fromPathD, orientRing, toPathD } from './cam25dOps';
import type { CamEngineHooks } from './computeEngine';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;

function pointInRing(pt: Vec2Mm, ring: readonly Vec2Mm[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i];
    const pj = ring[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.y > pt.y !== pj.y > pt.y &&
      pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / (pj.y - pi.y || 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function effectiveToolRadiusMm(tool: CamTool, depthMm: number): number {
  if (tool.kind === 'vbit' || tool.kind === 'engrave') {
    const tipDia = tool.tipDiameterMm ?? (tool.kind === 'engrave' ? tool.diameterMm : 0.2);
    const tipR = Math.max(0.05, tipDia / 2);
    const halfAngleRad =
      ((Math.max(10, Math.min(150, tool.tipAngleDeg ?? 30)) / 2) * Math.PI) / 180;
    return tipR + Math.max(0, depthMm) * Math.tan(halfAngleRad);
  }
  return Math.max(0.05, tool.diameterMm / 2);
}

function collectCopperIslandPaths(input: Cam25dInput): PathsD {
  const copperPaths: PathsD = [];
  const traceHalfW = Math.max(0.15, (input.pcbTraceWidthMm ?? 0.8) / 2);
  for (const chain of input.loops.openChains) {
    if (chain.length < 2) continue;
    const inflated = inflatePathsD(
      [toPathD(chain)],
      traceHalfW,
      JoinType.Round,
      EndType.Round,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
    for (const p of inflated) copperPaths.push(p);
  }
  for (const grp of input.loops.regions) {
    const enclosesOpenTrace =
      grp.islands.length > 0 &&
      input.loops.openChains.some((ch) => ch[0] && pointInRing(ch[0], grp.outer));
    if (enclosesOpenTrace) {
      for (const isl of grp.islands) {
        if (isl.length >= 3) copperPaths.push(toPathD(orientRing(isl, true)));
      }
      continue;
    }
    if (grp.outer.length >= 3) {
      copperPaths.push(toPathD(orientRing(grp.outer, true)));
    }
  }
  if (copperPaths.length === 0) return [];
  return unionD(copperPaths, FillRule.NonZero, CLIPPER_DIGITS);
}

function appendIsolationRing(
  segments: CamToolpathSegment[],
  ring: readonly Vec2Mm[],
  z: number,
  safeZ: number,
  pos: Vec3Mm,
): Vec3Mm {
  const p0 = ring[0];
  if (ring.length < 3 || !p0) return pos;
  const hover: Vec3Mm = { x: p0.x, y: p0.y, z: safeZ };
  let cur = pos;
  if (Math.hypot(cur.x - hover.x, cur.y - hover.y) > 1e-4 || Math.abs(cur.z - safeZ) > 1e-4) {
    segments.push({ start: cur, end: hover, kind: 'rapid' });
    cur = hover;
  }
  const plunge: Vec3Mm = { x: p0.x, y: p0.y, z };
  segments.push({ start: cur, end: plunge, kind: 'plunge' });
  cur = plunge;
  for (let i = 1; i <= ring.length; i += 1) {
    const pt = ring[i % ring.length];
    if (!pt) continue;
    const next: Vec3Mm = { x: pt.x, y: pt.y, z };
    segments.push({ start: cur, end: next, kind: 'feed' });
    cur = next;
  }
  const retract: Vec3Mm = { x: cur.x, y: cur.y, z: safeZ };
  segments.push({ start: cur, end: retract, kind: 'rapid' });
  return retract;
}

/**
 * Generates PCB trace/pad isolation routing toolpaths:
 * inflates open-chain traces by trace width, unions with closed pad regions,
 * and offsets outward by V-bit effective radius across N isolation passes.
 */
export function generatePcbIsolation25d(
  input: Cam25dInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.05, input.cutDepthMm);
  const safeZ = input.stock.max.z + 5;
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const isoPasses = Math.max(1, Math.min(8, Math.round(input.pcbIsolationPasses ?? 2)));
  const passStep = Math.max(0.05, input.stepoverMm);
  const clearance = Math.max(0, input.pcbIsolationClearanceMm ?? 0);
  const climb = input.climb !== false;

  const copper = collectCopperIslandPaths(input);
  if (copper.length === 0) {
    return summarizeCamSegments([], input.tool.feedMmMin, 0);
  }

  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };
  const totalSteps = zPasses.length * isoPasses;
  let stepCounter = 0;

  for (const z of zPasses) {
    const cutDepth = Math.max(0.05, topZ - z);
    const effR = effectiveToolRadiusMm(input.tool, cutDepth);
    for (let p = 0; p < isoPasses; p += 1) {
      if (hooks?.isCancelled()) break;
      stepCounter += 1;
      hooks?.onProgress(stepCounter, Math.max(1, totalSteps));
      const delta = effR + clearance + p * passStep;
      const offset = inflatePathsD(
        copper,
        delta,
        JoinType.Round,
        EndType.Polygon,
        MITER_LIMIT,
        CLIPPER_DIGITS,
      );
      for (const path of offset) {
        const trimmed = trimCollinearD(path, CLIPPER_DIGITS);
        const ring = fromPathD(trimmed);
        if (ring.length < 3) continue;
        const oriented = orientRing(ring, areaD(toPathD(ring)) >= 0 ? climb : !climb);
        pos = appendIsolationRing(segments, oriented, z, safeZ, pos);
      }
    }
  }

  return summarizeCamSegments(segments, input.tool.feedMmMin, totalSteps);
}
