import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  inflatePathsD,
  intersectD,
  trimCollinearD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type { CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import {
  buildZPasses,
  fromPathD,
  generateContour25d,
  generateFacing25d,
  orientRing,
  toPathD,
  type Cam25dInput,
} from './cam25dOps';
import { generateAdaptive25d, generateChamfer25d, generateRest25d } from './cam25dAdvanced';
import { generatePcbIsolation25d } from './camPcbIsolation';
import { generateThreadMill25d } from './camThreadMill';
import type { CamEngineHooks } from './computeEngine';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;
const MAX_RINGS = 250;

function appendClosedRing(
  segments: CamToolpathSegment[],
  ring: readonly Vec2Mm[],
  z: number,
  safeZ: number,
  pos: Vec3Mm,
): Vec3Mm {
  const start2 = ring[0];
  if (ring.length < 2 || !start2) return pos;
  const hover: Vec3Mm = { x: start2.x, y: start2.y, z: safeZ };
  let cur = pos;
  if (Math.hypot(cur.x - hover.x, cur.y - hover.y) > 1e-4) {
    segments.push({ start: cur, end: hover, kind: 'rapid' });
    cur = hover;
  }
  const plunge: Vec3Mm = { x: start2.x, y: start2.y, z };
  segments.push({ start: cur, end: plunge, kind: 'plunge' });
  cur = plunge;
  for (let i = 1; i <= ring.length; i += 1) {
    const pt = ring[i % ring.length];
    if (!pt) continue;
    const next: Vec3Mm = { x: pt.x, y: pt.y, z };
    segments.push({ start: cur, end: next, kind: 'feed' });
    cur = next;
  }
  return cur;
}

function buildOffsetPocketRings(
  regionPaths: PathsD,
  radiusMm: number,
  stepoverMm: number,
  climb: boolean,
  insideOut: boolean,
): (readonly Vec2Mm[])[] {
  const rings: (readonly Vec2Mm[])[] = [];
  let current = inflatePathsD(
    regionPaths,
    -radiusMm,
    JoinType.Round,
    EndType.Polygon,
    MITER_LIMIT,
    CLIPPER_DIGITS,
  );
  for (let step = 0; step < MAX_RINGS && current.length > 0; step += 1) {
    for (const p of current) {
      const trimmed = fromPathD(trimCollinearD(p, CLIPPER_DIGITS));
      if (trimmed.length >= 3) {
        rings.push(orientRing(trimmed, areaD(toPathD(trimmed)) >= 0 ? climb : !climb));
      }
    }
    current = inflatePathsD(
      current,
      -stepoverMm,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
  }
  return insideOut ? rings.reverse() : rings;
}

function buildRasterPocketLines(
  regionPaths: PathsD,
  radiusMm: number,
  stepoverMm: number,
): (readonly Vec2Mm[])[] {
  const shrunk = inflatePathsD(
    regionPaths,
    -radiusMm,
    JoinType.Round,
    EndType.Polygon,
    MITER_LIMIT,
    CLIPPER_DIGITS,
  );
  if (shrunk.length === 0) return [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of shrunk) {
    for (const pt of p) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  const lines: (readonly Vec2Mm[])[] = [];
  for (let y = minY + stepoverMm * 0.5; y <= maxY - 1e-4; y += stepoverMm) {
    const strip: PathD = [
      { x: minX - 1, y: y - 0.002 },
      { x: maxX + 1, y: y - 0.002 },
      { x: maxX + 1, y: y + 0.002 },
      { x: minX - 1, y: y + 0.002 },
    ];
    const clipped = intersectD([strip], shrunk, FillRule.NonZero, CLIPPER_DIGITS);
    for (const segPoly of clipped) {
      let lx0 = Number.POSITIVE_INFINITY;
      let lx1 = Number.NEGATIVE_INFINITY;
      for (const pt of segPoly) {
        if (pt.x < lx0) lx0 = pt.x;
        if (pt.x > lx1) lx1 = pt.x;
      }
      if (lx1 - lx0 > 0.05) {
        lines.push([
          { x: Number(lx0.toFixed(4)), y: Number(y.toFixed(4)) },
          { x: Number(lx1.toFixed(4)), y: Number(y.toFixed(4)) },
        ]);
      }
    }
  }
  return lines;
}

/** Generates 2.5D Pocket toolpaths (`offset-in`, `offset-out`, or `raster`) respecting islands. */
export function generatePocket25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const r = Math.max(0.05, input.tool.diameterMm / 2) + (input.stockToLeaveMm ?? 0);
  const stepover = Math.max(0.05, Math.min(input.tool.diameterMm * 0.9, input.stepoverMm));
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.1, input.cutDepthMm);
  const safeZ = input.stock.max.z + 5;
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const strategy = input.pocketStrategy ?? 'offset-in';
  const climb = input.climb !== false;

  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };

  for (let rIdx = 0; rIdx < input.loops.regions.length; rIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(rIdx + 1, Math.max(1, input.loops.regions.length));
    const grp = input.loops.regions[rIdx];
    if (!grp) continue;
    const regionPaths = unionD(
      [
        toPathD(orientRing(grp.outer, true)),
        ...grp.islands.map((isl) => toPathD(orientRing(isl, false))),
      ],
      FillRule.EvenOdd,
      CLIPPER_DIGITS,
    );
    const rings =
      strategy === 'raster'
        ? buildRasterPocketLines(regionPaths, r, stepover)
        : buildOffsetPocketRings(regionPaths, r, stepover, climb, strategy === 'offset-in');

    for (const z of zPasses) {
      for (const ring of rings) {
        const r0 = ring[0];
        const r1 = ring[1];
        if (ring.length === 2 && r0 && r1) {
          const a: Vec3Mm = { x: r0.x, y: r0.y, z };
          const b: Vec3Mm = { x: r1.x, y: r1.y, z };
          const hover: Vec3Mm = { x: a.x, y: a.y, z: safeZ };
          segments.push({ start: pos, end: hover, kind: 'rapid' });
          segments.push({ start: hover, end: a, kind: 'plunge' });
          segments.push({ start: a, end: b, kind: 'feed' });
          segments.push({ start: b, end: { x: b.x, y: b.y, z: safeZ }, kind: 'rapid' });
          pos = { x: b.x, y: b.y, z: safeZ };
        } else {
          pos = appendClosedRing(segments, ring, z, safeZ, pos);
          const retract: Vec3Mm = { x: pos.x, y: pos.y, z: safeZ };
          segments.push({ start: pos, end: retract, kind: 'rapid' });
          pos = retract;
        }
      }
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}

/** Generates on-path Engrave toolpaths across closed regions and open chains. */
export function generateEngrave25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.05, input.cutDepthMm);
  const safeZ = input.stock.max.z + 5;
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const paths: { readonly pts: readonly Vec2Mm[]; readonly closed: boolean }[] = [
    ...input.loops.regions.flatMap((g) => [
      { pts: g.outer, closed: true },
      ...g.islands.map((isl) => ({ pts: isl, closed: true })),
    ]),
    ...input.loops.openChains.map((c) => ({ pts: c, closed: false })),
  ];
  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };
  for (let i = 0; i < paths.length; i += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(i + 1, Math.max(1, paths.length));
    const item = paths[i];
    if (!item) continue;
    for (const z of zPasses) {
      if (item.closed) {
        pos = appendClosedRing(segments, item.pts, z, safeZ, pos);
      } else if (item.pts.length >= 2 && item.pts[0]) {
        const p0 = item.pts[0];
        const hover: Vec3Mm = { x: p0.x, y: p0.y, z: safeZ };
        segments.push({ start: pos, end: hover, kind: 'rapid' });
        const plunge: Vec3Mm = { x: p0.x, y: p0.y, z };
        segments.push({ start: hover, end: plunge, kind: 'plunge' });
        let cur = plunge;
        for (let k = 1; k < item.pts.length; k += 1) {
          const pt = item.pts[k];
          if (!pt) continue;
          const next: Vec3Mm = { x: pt.x, y: pt.y, z };
          segments.push({ start: cur, end: next, kind: 'feed' });
          cur = next;
        }
        pos = cur;
      }
      const retract: Vec3Mm = { x: pos.x, y: pos.y, z: safeZ };
      segments.push({ start: pos, end: retract, kind: 'rapid' });
      pos = retract;
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}

/** Generates multi-level Clipper2 medial-approximation V-Carve toolpaths scaled by `tipAngleDeg`. */
export function generateVCarve25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const halfAngleRad =
    ((Math.max(10, Math.min(150, input.tool.tipAngleDeg ?? 60)) / 2) * Math.PI) / 180;
  const tanHalf = Math.tan(halfAngleRad);
  const topZ = input.startZMm ?? input.stock.max.z;
  const maxDepth = Math.max(0.2, input.cutDepthMm);
  const stepZ = Math.max(0.2, input.stepdownMm);
  const safeZ = input.stock.max.z + 5;
  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };
  let passCount = 0;

  for (let rIdx = 0; rIdx < input.loops.regions.length; rIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(rIdx + 1, Math.max(1, input.loops.regions.length));
    const grp = input.loops.regions[rIdx];
    if (!grp) continue;
    const base = unionD(
      [
        toPathD(orientRing(grp.outer, true)),
        ...grp.islands.map((isl) => toPathD(orientRing(isl, false))),
      ],
      FillRule.EvenOdd,
      CLIPPER_DIGITS,
    );
    for (let depth = stepZ; depth <= maxDepth + stepZ * 0.5; depth += stepZ) {
      const d = Math.min(maxDepth, depth);
      const inset = d * tanHalf;
      const loops = inflatePathsD(
        base,
        -inset,
        JoinType.Round,
        EndType.Polygon,
        MITER_LIMIT,
        CLIPPER_DIGITS,
      );
      if (loops.length === 0) break;
      passCount += 1;
      for (const lp of loops) {
        const ring = fromPathD(trimCollinearD(lp, CLIPPER_DIGITS));
        if (ring.length < 3) continue;
        pos = appendClosedRing(segments, ring, Number((topZ - d).toFixed(4)), safeZ, pos);
        const retract: Vec3Mm = { x: pos.x, y: pos.y, z: safeZ };
        segments.push({ start: pos, end: retract, kind: 'rapid' });
        pos = retract;
      }
      if (d >= maxDepth - 1e-4) break;
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, Math.max(1, passCount));
}

export function generateCustomGcode25d(input: Cam25dInput): CamToolpathResult {
  const cx = (input.stock.min.x + input.stock.max.x) / 2;
  const cy = (input.stock.min.y + input.stock.max.y) / 2;
  const safeZ = input.stock.max.z + 5;
  const segs: CamToolpathSegment[] = [
    { start: { x: 0, y: 0, z: safeZ }, end: { x: cx, y: cy, z: safeZ }, kind: 'rapid' },
  ];
  return summarizeCamSegments(segs, input.tool.feedMmMin, 1);
}

/** Dispatches any 2.5D CAM operation to its pure-TS Clipper2 kernel. */
export function generateCam25dToolpath(
  input: Cam25dInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  if (input.kind === 'facing') return generateFacing25d(input, hooks);
  if (input.kind === 'contour-2d') return generateContour25d(input, hooks);
  if (input.kind === 'pocket-2d') return generatePocket25d(input, hooks);
  if (input.kind === 'adaptive-2d') return generateAdaptive25d(input, hooks);
  if (input.kind === 'rest-2d') return generateRest25d(input, hooks);
  if (input.kind === 'chamfer-2d') return generateChamfer25d(input, hooks);
  if (input.kind === 'engrave') return generateEngrave25d(input, hooks);
  if (input.kind === 'v-carve') return generateVCarve25d(input, hooks);
  if (input.kind === 'pcb-isolation') return generatePcbIsolation25d(input, hooks);
  if (input.kind === 'thread-mill') return generateThreadMill25d(input, hooks);
  return generateCustomGcode25d(input);
}
