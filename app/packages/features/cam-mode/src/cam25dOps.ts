import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type { CamStockBox, CamTool, CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import type { Cam2dLoopGroup, Cam2dLoopsResult } from './cam25dLoops';
import type { CamEngineHooks } from './computeEngine';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

export type Cam25dKind =
  | 'facing'
  | 'contour-2d'
  | 'pocket-2d'
  | 'adaptive-2d'
  | 'rest-2d'
  | 'chamfer-2d'
  | 'engrave'
  | 'v-carve'
  | 'pcb-isolation'
  | 'thread-mill'
  | 'custom-gcode';

export type Cam25dInput = {
  readonly kind: Cam25dKind;
  readonly loops: Cam2dLoopsResult;
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly cutDepthMm: number;
  readonly startZMm?: number | undefined;
  readonly stepdownMm: number;
  readonly stepoverMm: number;
  readonly stockToLeaveMm?: number | undefined;
  readonly side?: 'inside' | 'outside' | 'on' | undefined;
  readonly climb?: boolean | undefined;
  readonly tabsEnabled?: boolean | undefined;
  readonly tabCount?: number | undefined;
  readonly tabWidthMm?: number | undefined;
  readonly tabHeightMm?: number | undefined;
  readonly pocketStrategy?: 'offset-in' | 'offset-out' | 'raster' | undefined;
  readonly leadInArcMm?: number | undefined;
  readonly rampAngleDeg?: number | undefined;
  readonly optimalLoadPct?: number | undefined;
  readonly restPriorToolDiaMm?: number | undefined;
  readonly chamferWidthMm?: number | undefined;
  readonly chamferBottomClearanceMm?: number | undefined;
  readonly threadKind?: 'internal' | 'external' | undefined;
  readonly threadMajorDiaMm?: number | undefined;
  readonly threadPitchMm?: number | undefined;
  readonly threadDepthMm?: number | undefined;
  readonly threadEndZMm?: number | undefined;
  readonly threadPasses?: number | undefined;
  readonly threadCenterXMm?: number | undefined;
  readonly threadCenterYMm?: number | undefined;
  readonly pcbTraceWidthMm?: number | undefined;
  readonly pcbIsolationPasses?: number | undefined;
  readonly pcbIsolationClearanceMm?: number | undefined;
  readonly customGcode?: string | undefined;
};

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;

export function toPathD(ring: readonly Vec2Mm[]): PathD {
  return ring.map((p) => ({ x: p.x, y: p.y }));
}

export function fromPathD(raw: PathD): readonly Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (const pt of raw) {
    const x = Number(pt.x.toFixed(4));
    const y = Number(pt.y.toFixed(4));
    const prev = out[out.length - 1];
    if (prev && Math.hypot(x - prev.x, y - prev.y) < 1e-4) continue;
    out.push({ x, y });
  }
  if (out.length > 2) {
    const f = out[0];
    const l = out[out.length - 1];
    if (f && l && Math.hypot(f.x - l.x, f.y - l.y) < 1e-4) out.pop();
  }
  return out;
}

export function orientRing(ring: readonly Vec2Mm[], ccw: boolean): readonly Vec2Mm[] {
  if (ring.length < 3) return ring;
  const signedArea = areaD(toPathD(ring));
  const isCcw = signedArea >= 0;
  return isCcw === ccw ? ring : [...ring].reverse();
}

export function buildZPasses(topZ: number, bottomZ: number, stepdownMm: number): number[] {
  const step = Math.max(0.05, stepdownMm);
  const out: number[] = [];
  let z = topZ;
  while (z > bottomZ + 1e-4) {
    z = Math.max(bottomZ, z - step);
    out.push(Number(z.toFixed(4)));
  }
  return out.length > 0 ? out : [bottomZ];
}

export function offsetRegionPaths(
  group: Cam2dLoopGroup,
  deltaMm: number,
): {
  readonly outerLoops: readonly (readonly Vec2Mm[])[];
  readonly holeLoops: readonly (readonly Vec2Mm[])[];
} {
  const raw: PathsD = [
    toPathD(orientRing(group.outer, true)),
    ...group.islands.map((isl) => toPathD(orientRing(isl, false))),
  ];
  const normalized = unionD(raw, FillRule.EvenOdd, CLIPPER_DIGITS);
  const offset =
    Math.abs(deltaMm) < 1e-5
      ? normalized
      : inflatePathsD(
          normalized,
          deltaMm,
          JoinType.Round,
          EndType.Polygon,
          MITER_LIMIT,
          CLIPPER_DIGITS,
        );
  const outerLoops: (readonly Vec2Mm[])[] = [];
  const holeLoops: (readonly Vec2Mm[])[] = [];
  for (const path of offset) {
    const trimmed = trimCollinearD(path, CLIPPER_DIGITS);
    const ring = fromPathD(trimmed);
    if (ring.length < 3) continue;
    if (areaD(toPathD(ring)) >= 0) outerLoops.push(ring);
    else holeLoops.push(ring);
  }
  return { outerLoops, holeLoops };
}

type ArcTabInterval = { readonly start: number; readonly end: number };

function buildArcTabIntervals(
  perimeterMm: number,
  tabCount: number,
  tabWidthMm: number,
): ArcTabInterval[] {
  if (tabCount <= 0 || perimeterMm < 2) return [];
  const n = Math.max(1, Math.min(16, Math.round(tabCount)));
  const w = Math.max(0.5, Math.min(tabWidthMm, perimeterMm / (n * 2.2)));
  const out: ArcTabInterval[] = [];
  for (let k = 0; k < n; k += 1) {
    const center = ((k + 0.5) * perimeterMm) / n;
    out.push({ start: center - w / 2, end: center + w / 2 });
  }
  return out;
}

function isArcInsideTabs(s: number, tabs: readonly ArcTabInterval[]): boolean {
  for (const t of tabs) {
    if (s >= t.start && s <= t.end) return true;
  }
  return false;
}

function appendTabBridgedLoop(
  segments: CamToolpathSegment[],
  ring: readonly Vec2Mm[],
  z: number,
  tabZ: number,
  tabCount: number,
  tabWidthMm: number,
): Vec3Mm {
  const firstPt = ring[0];
  if (!firstPt || ring.length < 2) return { x: 0, y: 0, z };
  const needTabs = tabCount > 0 && z < tabZ - 1e-4;
  let perimeterMm = 0;
  const edgeLens: number[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    edgeLens.push(len);
    perimeterMm += len;
  }
  const tabs = needTabs ? buildArcTabIntervals(perimeterMm, tabCount, tabWidthMm) : [];

  let prev: Vec3Mm = { x: firstPt.x, y: firstPt.y, z };
  let arcSoFar = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = edgeLens[i] ?? 0;
    if (!a || !b || len < 1e-6) continue;
    const edgeEndArc = arcSoFar + len;
    const splits: number[] = [arcSoFar, edgeEndArc];
    for (const tab of tabs) {
      if (tab.start > arcSoFar + 1e-4 && tab.start < edgeEndArc - 1e-4) splits.push(tab.start);
      if (tab.end > arcSoFar + 1e-4 && tab.end < edgeEndArc - 1e-4) splits.push(tab.end);
    }
    splits.sort((u, v) => u - v);
    for (let sIdx = 0; sIdx + 1 < splits.length; sIdx += 1) {
      const s0 = splits[sIdx] ?? arcSoFar;
      const s1 = splits[sIdx + 1] ?? edgeEndArc;
      if (s1 - s0 < 1e-5) continue;
      const midArc = (s0 + s1) / 2;
      const targetZ = tabs.length > 0 && isArcInsideTabs(midArc, tabs) ? tabZ : z;
      if (Math.abs(targetZ - prev.z) > 1e-4) {
        const lift: Vec3Mm = { x: prev.x, y: prev.y, z: targetZ };
        segments.push({ start: prev, end: lift, kind: 'feed' });
        prev = lift;
      }
      const u1 = (s1 - arcSoFar) / len;
      const next: Vec3Mm = {
        x: Number((a.x + (b.x - a.x) * u1).toFixed(4)),
        y: Number((a.y + (b.y - a.y) * u1).toFixed(4)),
        z: targetZ,
      };
      segments.push({ start: prev, end: next, kind: 'feed' });
      prev = next;
    }
    arcSoFar = edgeEndArc;
  }
  if (Math.abs(z - prev.z) > 1e-4) {
    const drop: Vec3Mm = { x: prev.x, y: prev.y, z };
    segments.push({ start: prev, end: drop, kind: 'feed' });
    prev = drop;
  }
  return prev;
}

/** Generates zigzag stock-top Facing toolpaths. */
export function generateFacing25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const r = Math.max(0.25, input.tool.diameterMm / 2);
  const stepover = Math.max(0.2, Math.min(input.tool.diameterMm * 0.9, input.stepoverMm));
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.1, input.cutDepthMm);
  const safeZ = input.stock.max.z + 5;
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const minX = input.stock.min.x - r * 0.5;
  const maxX = input.stock.max.x + r * 0.5;
  const minY = input.stock.min.y + r * 0.2;
  const maxY = input.stock.max.y - r * 0.2;
  const ys: number[] = [];
  for (let y = minY; y <= maxY + 1e-4; y += stepover) ys.push(Number(y.toFixed(4)));
  if (ys.length === 0) ys.push((minY + maxY) / 2);

  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: minX, y: ys[0] ?? minY, z: safeZ };
  for (let pIdx = 0; pIdx < zPasses.length; pIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(pIdx + 1, zPasses.length);
    const z = zPasses[pIdx];
    if (z === undefined) continue;
    for (let i = 0; i < ys.length; i += 1) {
      const y = ys[i];
      if (y === undefined) continue;
      const x0 = i % 2 === 0 ? minX : maxX;
      const x1 = i % 2 === 0 ? maxX : minX;
      const startPt: Vec3Mm = { x: x0, y, z };
      if (i === 0) {
        const hover: Vec3Mm = { x: x0, y, z: safeZ };
        segments.push({ start: pos, end: hover, kind: 'rapid' });
        segments.push({ start: hover, end: startPt, kind: 'plunge' });
      } else {
        segments.push({ start: pos, end: startPt, kind: 'feed' });
      }
      const endPt: Vec3Mm = { x: x1, y, z };
      segments.push({ start: startPt, end: endPt, kind: 'feed' });
      pos = endPt;
    }
    const retract: Vec3Mm = { x: pos.x, y: pos.y, z: safeZ };
    segments.push({ start: pos, end: retract, kind: 'rapid' });
    pos = retract;
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}

/** Generates 2.5D Contour toolpaths (Inside/Outside/On, climb/conventional, lead-in, ramp, tabs). */
export function generateContour25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const r = Math.max(0.05, input.tool.diameterMm / 2) + (input.stockToLeaveMm ?? 0);
  const side = input.side ?? 'outside';
  const delta = side === 'outside' ? r : side === 'inside' ? -r : 0;
  const climb = input.climb !== false;
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.05, input.cutDepthMm);
  const safeZ = input.stock.max.z + 5;
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const leadLen = Math.max(0, input.leadInArcMm ?? 0);
  const tabHeight = Math.max(0.2, input.tabHeightMm ?? 2);
  const tabWidth = Math.max(0.5, input.tabWidthMm ?? 4);
  const tabCount = input.tabsEnabled ? Math.max(0, input.tabCount ?? 4) : 0;
  const tabZ = Math.min(topZ, bottomZ + tabHeight);

  const orderedLoops: (readonly Vec2Mm[])[] = [];
  for (const grp of input.loops.regions) {
    const res = offsetRegionPaths(grp, delta);
    // Islands first, then outer loops.
    for (const h of res.holeLoops) orderedLoops.push(orientRing(h, !climb));
    for (const o of res.outerLoops) orderedLoops.push(orientRing(o, climb));
  }

  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };
  for (let lIdx = 0; lIdx < orderedLoops.length; lIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(lIdx + 1, Math.max(1, orderedLoops.length));
    const ring = orderedLoops[lIdx];
    const p0 = ring?.[0];
    if (!ring || !p0) continue;
    const p1 = ring[1] ?? p0;
    const segLen = Math.max(1e-4, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const nx = -(p1.y - p0.y) / segLen;
    const ny = (p1.x - p0.x) / segLen;
    const leadPt = leadLen > 0 ? { x: p0.x + nx * leadLen, y: p0.y + ny * leadLen } : p0;

    const hover: Vec3Mm = { x: leadPt.x, y: leadPt.y, z: safeZ };
    segments.push({ start: pos, end: hover, kind: 'rapid' });
    pos = hover;

    for (let zIdx = 0; zIdx < zPasses.length; zIdx += 1) {
      const z = zPasses[zIdx];
      if (z === undefined) continue;
      const entryEnd: Vec3Mm = { x: p0.x, y: p0.y, z };
      if ((input.rampAngleDeg ?? 0) > 0 && ring.length >= 2) {
        const prevPassZ = zIdx === 0 ? topZ : (zPasses[zIdx - 1] ?? topZ);
        const rampStart: Vec3Mm = { x: leadPt.x, y: leadPt.y, z: prevPassZ };
        segments.push({ start: pos, end: rampStart, kind: 'plunge' });
        segments.push({ start: rampStart, end: entryEnd, kind: 'feed' });
      } else {
        const plungePt: Vec3Mm = { x: leadPt.x, y: leadPt.y, z };
        segments.push({ start: pos, end: plungePt, kind: 'plunge' });
        if (leadLen > 0) segments.push({ start: plungePt, end: entryEnd, kind: 'feed' });
      }
      pos = appendTabBridgedLoop(segments, ring, z, tabZ, tabCount, tabWidth);
    }
    const retract: Vec3Mm = { x: pos.x, y: pos.y, z: safeZ };
    segments.push({ start: pos, end: retract, kind: 'rapid' });
    pos = retract;
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}
