import type { Point2 } from '../../photo-calibration/src/index';
import type { AiPackModelPriors } from './photoTraceAiPack';
import { applyParallaxCompensation, fitPhotoTracePrimitives } from './photoTraceCurveFit';
import { segmentForegroundMask } from './photoTraceForeground';
import {
  buildForegroundMask,
  extractCenterlinePolylines,
  rgbaToContrastGray,
  thinBinaryMask,
} from './photoTraceThinning';
import type {
  PhotoTraceImage,
  PhotoTraceParams,
  PhotoTracePathKind,
  PhotoTracePathMm,
  PhotoTracePrimitive,
  PhotoTraceResult,
} from './photoTraceTypes';

type EdgeSeg = { readonly a: Point2; readonly b: Point2 };

const MS_CASES: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  0: [],
  1: [[3, 2]],
  2: [[2, 1]],
  3: [[3, 1]],
  4: [[0, 1]],
  5: [
    [0, 3],
    [2, 1],
  ],
  6: [[0, 2]],
  7: [[0, 3]],
  8: [[0, 3]],
  9: [[0, 2]],
  10: [
    [0, 1],
    [2, 3],
  ],
  11: [[0, 1]],
  12: [[3, 1]],
  13: [[2, 1]],
  14: [[3, 2]],
  15: [],
};

function edgeMidpoint(x: number, y: number, edgeIdx: number): Point2 {
  if (edgeIdx === 0) return { x: x + 0.5, y };
  if (edgeIdx === 1) return { x: x + 1, y: y + 0.5 };
  if (edgeIdx === 2) return { x: x + 0.5, y: y + 1 };
  return { x, y: y + 0.5 };
}

function ptKey(p: Point2): string {
  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
}

function collectMarchingSegments(mask: Uint8Array, width: number, height: number): EdgeSeg[] {
  const segs: EdgeSeg[] = [];
  const at = (x: number, y: number): number =>
    x >= 0 && y >= 0 && x < width && y < height ? (mask[y * width + x] ?? 0) : 0;

  for (let y = -1; y < height; y += 1) {
    for (let x = -1; x < width; x += 1) {
      const code =
        (at(x, y) ? 8 : 0) |
        (at(x + 1, y) ? 4 : 0) |
        (at(x + 1, y + 1) ? 2 : 0) |
        (at(x, y + 1) ? 1 : 0);
      const pairs = MS_CASES[code];
      if (!pairs || pairs.length === 0) continue;
      for (const [e0, e1] of pairs) {
        segs.push({ a: edgeMidpoint(x + 0.5, y + 0.5, e0), b: edgeMidpoint(x + 0.5, y + 0.5, e1) });
      }
    }
  }
  return segs;
}

function stitchSegments(segments: readonly EdgeSeg[]): { pts: Point2[]; closed: boolean }[] {
  const adj = new Map<string, { pt: Point2; segIdx: number }[]>();
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    if (!s) continue;
    const ka = ptKey(s.a);
    const kb = ptKey(s.b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)?.push({ pt: s.b, segIdx: i });
    adj.get(kb)?.push({ pt: s.a, segIdx: i });
  }
  const used = new Uint8Array(segments.length);
  const out: { pts: Point2[]; closed: boolean }[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg || used[i]) continue;
    used[i] = 1;
    const pts: Point2[] = [seg.a, seg.b];
    const startKey = ptKey(seg.a);
    let closed = false;
    for (let guard = 0; guard <= segments.length; guard += 1) {
      const tail = pts[pts.length - 1];
      if (!tail) break;
      const tailKey = ptKey(tail);
      if (tailKey === startKey && pts.length >= 4) {
        closed = true;
        break;
      }
      const next = adj.get(tailKey)?.find((c) => used[c.segIdx] === 0);
      if (!next) break;
      used[next.segIdx] = 1;
      pts.push(next.pt);
    }
    if (closed) pts.pop();
    if (pts.length >= 3) out.push({ pts, closed });
  }
  return out;
}

function pointSegmentDist(p: Point2, a: Point2, b: Point2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(pts: readonly Point2[], eps: number): Point2[] {
  if (pts.length <= 2) return [...pts];
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return [...pts];
  let maxDist = 0;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const cur = pts[i];
    if (!cur) continue;
    const d = pointSegmentDist(cur, first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist <= eps) return [first, last];
  const left = rdpOpen(pts.slice(0, maxIdx + 1), eps);
  const right = rdpOpen(pts.slice(maxIdx), eps);
  return [...left.slice(0, -1), ...right];
}

function simplifyPath(pts: readonly Point2[], closed: boolean, eps: number): Point2[] {
  if (eps <= 1e-6 || pts.length <= 3) return [...pts];
  if (!closed) return rdpOpen(pts, eps);
  const first = pts[0];
  if (!first) return [...pts];
  const ring = [...pts, first];
  const simplified = rdpOpen(ring, eps);
  if (simplified.length > 3) simplified.pop();
  return simplified;
}

function polygonAreaAbs(pts: readonly Point2[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function pointInPolygon(p: Point2, poly: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const hit =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (hit) inside = !inside;
  }
  return inside;
}

function classifyLoopKinds(loops: readonly (readonly Point2[])[]): PhotoTracePathKind[] {
  const areas = loops.map(polygonAreaAbs);
  return loops.map((pts, idx) => {
    const probe = pts[0];
    if (!probe) return 'outside';
    let depth = 0;
    for (let j = 0; j < loops.length; j += 1) {
      if (j === idx) continue;
      if ((areas[j] ?? 0) <= (areas[idx] ?? 0)) continue;
      const candidate = loops[j];
      if (candidate && pointInPolygon(probe, candidate)) depth += 1;
    }
    return depth % 2 === 1 ? 'inside' : 'outside';
  });
}

function toPathMm(
  ptsPx: readonly Point2[],
  closed: boolean,
  kind: PhotoTracePathKind,
  pxPerMm: number,
  widthMm: number,
  heightMm: number,
): PhotoTracePathMm {
  const halfW = widthMm / 2;
  const halfH = heightMm / 2;
  const pointsMm = ptsPx.map((p) => ({
    x: p.x / pxPerMm,
    y: p.y / pxPerMm,
  }));
  const sketchPointsMm = pointsMm.map((p) => ({
    x: p.x - halfW,
    y: halfH - p.y,
  }));
  return { kind, closed, pointsMm, sketchPointsMm };
}

function polylinePrimitivesForPaths(paths: readonly PhotoTracePathMm[]): PhotoTracePrimitive[] {
  const out: PhotoTracePrimitive[] = [];
  for (const path of paths) {
    const pts = path.pointsMm;
    const count = path.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
      out.push({ kind: 'line', pathKind: path.kind, a, b });
    }
  }
  return out;
}

function spanFromPaths(
  paths: readonly PhotoTracePathMm[],
  primitives: readonly PhotoTracePrimitive[],
): { readonly spanWidthMm: number; readonly spanHeightMm: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const path of paths) for (const pt of path.pointsMm) expand(pt.x, pt.y);
  for (const prim of primitives) {
    if (prim.kind === 'circle') {
      expand(prim.center.x - prim.radiusMm, prim.center.y - prim.radiusMm);
      expand(prim.center.x + prim.radiusMm, prim.center.y + prim.radiusMm);
    }
  }
  const hasPts = Number.isFinite(minX) && Number.isFinite(maxX);
  return {
    spanWidthMm: hasPts ? Math.max(0, maxX - minX) : 0,
    spanHeightMm: hasPts ? Math.max(0, maxY - minY) : 0,
  };
}

function finalizeTraceResult(args: {
  readonly paths: readonly PhotoTracePathMm[];
  readonly widthMm: number;
  readonly heightMm: number;
  readonly params: PhotoTraceParams;
  readonly aiOutlineUsed: boolean;
  readonly aiConfidencePct: number | null;
}): PhotoTraceResult {
  const rawPrims =
    args.params.curveFitMode === 'polyline'
      ? polylinePrimitivesForPaths(args.paths)
      : fitPhotoTracePrimitives(args.paths, args.params.curveToleranceMm);
  const adjusted = applyParallaxCompensation(
    args.widthMm,
    args.heightMm,
    args.paths,
    rawPrims,
    args.params.zOffsetMm,
    args.params.cameraHeightMm,
  );
  let outsideCount = 0;
  let insideCount = 0;
  let centerlineCount = 0;
  let nodeCount = 0;
  for (const path of adjusted.paths) {
    if (path.kind === 'outside') outsideCount += 1;
    else if (path.kind === 'inside') insideCount += 1;
    else centerlineCount += 1;
    nodeCount += path.pointsMm.length;
  }
  let lineCount = 0;
  let arcCount = 0;
  let circleCount = 0;
  let splineCount = 0;
  for (const prim of adjusted.primitives) {
    if (prim.kind === 'line') lineCount += 1;
    else if (prim.kind === 'arc') arcCount += 1;
    else if (prim.kind === 'circle') circleCount += 1;
    else splineCount += 1;
  }
  const span = spanFromPaths(adjusted.paths, adjusted.primitives);
  return {
    widthMm: args.widthMm,
    heightMm: args.heightMm,
    paths: adjusted.paths,
    primitives: adjusted.primitives,
    outsideCount,
    insideCount,
    centerlineCount,
    lineCount,
    arcCount,
    circleCount,
    splineCount,
    nodeCount,
    spanWidthMm: span.spanWidthMm,
    spanHeightMm: span.spanHeightMm,
    parallaxScale: adjusted.scale,
    aiOutlineUsed: args.aiOutlineUsed,
    aiConfidencePct: args.aiConfidencePct,
  };
}

/**
 * Extracts `1:1` mm contours (`outside`, `inside`, `all`, or `centerline`), optional AI
 * foreground segmentation, parallax Z-offset scaling, and CAD primitive fits.
 */
export function extractPhotoTraceContours(
  image: PhotoTraceImage,
  pxPerMm: number,
  widthMm: number,
  heightMm: number,
  params: PhotoTraceParams,
  options?: { readonly aiPriors?: AiPackModelPriors | null | undefined },
): PhotoTraceResult {
  let mask: Uint8Array;
  let aiConfidencePct: number | null = null;
  if (params.aiOutlineEnabled) {
    const seg = segmentForegroundMask(image, pxPerMm, {
      thresholdPct: params.thresholdPct,
      invert: params.invert,
      shadowCleanup: params.shadowCleanup,
      ignoreSpecksPx: params.ignoreSpecksPx,
      seeds: params.foregroundSeeds,
      priors: options?.aiPriors,
    });
    mask = seg.mask;
    aiConfidencePct = seg.confidencePct;
  } else {
    const gray = rgbaToContrastGray(image.data, image.width, image.height, params.contrastPct);
    mask = buildForegroundMask(
      gray,
      image.width,
      image.height,
      params.thresholdPct,
      params.invert,
      params.ignoreSpecksPx,
    );
  }
  const epsPx = Math.max(0.25, params.simplifyMm * pxPerMm);

  if (params.contourMode === 'centerline') {
    const skel = thinBinaryMask(mask, image.width, image.height);
    const raw = extractCenterlinePolylines(skel, image.width, image.height);
    const paths = raw
      .map((line) => {
        const pts = simplifyPath(line.pts, line.closed, epsPx);
        return pts.length >= 2
          ? toPathMm(pts, line.closed, 'centerline', pxPerMm, widthMm, heightMm)
          : null;
      })
      .filter((p): p is PhotoTracePathMm => p !== null);
    return finalizeTraceResult({
      paths,
      widthMm,
      heightMm,
      params,
      aiOutlineUsed: params.aiOutlineEnabled,
      aiConfidencePct,
    });
  }

  const loops = stitchSegments(collectMarchingSegments(mask, image.width, image.height))
    .filter((l) => l.closed && l.pts.length >= 3)
    .map((l) => simplifyPath(l.pts, true, epsPx))
    .filter((pts) => pts.length >= 3 && polygonAreaAbs(pts) >= 4);

  const kinds = classifyLoopKinds(loops);
  const paths: PhotoTracePathMm[] = [];
  for (let i = 0; i < loops.length; i += 1) {
    const loop = loops[i];
    if (!loop) continue;
    const kind = kinds[i] ?? 'outside';
    if (params.contourMode !== 'all' && kind !== params.contourMode) continue;
    paths.push(toPathMm(loop, true, kind, pxPerMm, widthMm, heightMm));
  }
  return finalizeTraceResult({
    paths,
    widthMm,
    heightMm,
    params,
    aiOutlineUsed: params.aiOutlineEnabled,
    aiConfidencePct,
  });
}
