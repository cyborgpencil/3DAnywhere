import type { CamStockBox, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import { buildBvhDropCutter, queryBvhDropCutterZ } from './bvhDropCutter';
import type { IndexedMeshData } from './camDefaults';
import type { CamEngineHooks } from './computeEngine';
import { pushPolylineWithRapid, summarizeCamSegments, type CamToolpathResult } from './dropCutter';
import {
  deriveStockTopGuides,
  filterTrianglesByFaceIds,
  polylineLengthMm,
  type FlowlineMeshWithFaces,
} from './camFlowlineGeometry';

export type FlowlineDirection = 'along' | 'across';

export type FlowlineFinishingInput = {
  readonly meshes: readonly IndexedMeshData[];
  readonly meshesWithFaces?: readonly FlowlineMeshWithFaces[] | undefined;
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly stepoverMm: number;
  readonly stockToLeaveMm: number;
  readonly safeZMm: number;
  readonly guideA: readonly Vec3Mm[];
  readonly guideB: readonly Vec3Mm[];
  readonly faceIds?: readonly number[] | undefined;
  readonly direction: FlowlineDirection;
  readonly climb: boolean;
};

const MIN_STEP_MM = 0.15;
const SENTINEL_FLOOR_Z = -1e9;

/** Resamples a 3D polyline into `sampleCount` uniformly spaced points by cumulative arc length. */
export function resamplePolylineByArcLength(
  points: readonly Vec3Mm[],
  sampleCount: number,
): Vec3Mm[] {
  const count = Math.max(2, Math.floor(sampleCount));
  if (points.length === 0) return [];
  const first = points[0] as Vec3Mm;
  if (points.length === 1) return Array.from({ length: count }, () => ({ ...first }));

  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as Vec3Mm;
    const b = points[i] as Vec3Mm;
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    cum.push(total);
  }
  if (total < 1e-6) return Array.from({ length: count }, () => ({ ...first }));

  const out: Vec3Mm[] = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (i / (count - 1)) * total;
    while (seg + 1 < cum.length && (cum[seg + 1] ?? 0) < target) seg += 1;
    const s0 = cum[seg] ?? 0;
    const s1 = cum[seg + 1] ?? s0;
    const p0 = points[seg] ?? first;
    const p1 = points[Math.min(seg + 1, points.length - 1)] ?? p0;
    const t = s1 > s0 ? (target - s0) / (s1 - s0) : 0;
    out.push({
      x: p0.x + t * (p1.x - p0.x),
      y: p0.y + t * (p1.y - p0.y),
      z: p0.z + t * (p1.z - p0.z),
    });
  }
  return out;
}

/** Ensures Guide B aligns in the same traversal direction as Guide A to avoid twisted passes. */
export function orientGuidePair(
  a: readonly Vec3Mm[],
  b: readonly Vec3Mm[],
): readonly [Vec3Mm[], Vec3Mm[]] {
  const copyA = a.map((p) => ({ ...p }));
  const copyB = b.map((p) => ({ ...p }));
  const a0 = copyA[0];
  const a1 = copyA[copyA.length - 1];
  const b0 = copyB[0];
  const b1 = copyB[copyB.length - 1];
  if (!a0 || !a1 || !b0 || !b1) return [copyA, copyB];

  const straightDist =
    Math.hypot(a0.x - b0.x, a0.y - b0.y, a0.z - b0.z) +
    Math.hypot(a1.x - b1.x, a1.y - b1.y, a1.z - b1.z);
  const flippedDist =
    Math.hypot(a0.x - b1.x, a0.y - b1.y, a0.z - b1.z) +
    Math.hypot(a1.x - b0.x, a1.y - b0.y, a1.z - b0.z);
  if (flippedDist + 1e-4 < straightDist) copyB.reverse();
  return [copyA, copyB];
}

function estimateSpanMm(aSamples: readonly Vec3Mm[], bSamples: readonly Vec3Mm[]): number {
  let maxSpan = 0;
  for (let i = 0; i < aSamples.length; i += 1) {
    const a = aSamples[i];
    const b = bSamples[i];
    if (a && b) {
      const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (d > maxSpan) maxSpan = d;
    }
  }
  return maxSpan;
}

function shouldReverseForClimb(pts: readonly Vec3Mm[], stepVec: Vec3Mm, climb: boolean): boolean {
  const p0 = pts[0];
  const p1 = pts[pts.length - 1];
  if (!p0 || !p1) return false;
  const tx = p1.x - p0.x;
  const ty = p1.y - p0.y;
  // For CW spindle (Z up), Z x T = (-ty, tx). Positive dot with step-over indicates climb.
  const crossDot = -ty * stepVec.x + tx * stepVec.y;
  if (Math.abs(crossDot) < 1e-5) return false;
  return climb ? crossDot < 0 : crossDot > 0;
}

function sampleMorphedPass(args: {
  readonly aSamples: readonly Vec3Mm[];
  readonly bSamples: readonly Vec3Mm[];
  readonly passIdx: number;
  readonly passCount: number;
  readonly direction: FlowlineDirection;
  readonly sampleSteps: number;
  readonly bvh: ReturnType<typeof buildBvhDropCutter>;
  readonly tool: CamTool;
  readonly stockToLeaveMm: number;
  readonly minStockZ: number;
}): Vec3Mm[] {
  const {
    aSamples,
    bSamples,
    passIdx,
    passCount,
    direction,
    sampleSteps,
    bvh,
    tool,
    stockToLeaveMm,
    minStockZ,
  } = args;
  const pts: Vec3Mm[] = [];
  const fixedParam = passCount > 1 ? passIdx / (passCount - 1) : 0;

  for (let k = 0; k < sampleSteps; k += 1) {
    const marchParam = sampleSteps > 1 ? k / (sampleSteps - 1) : 0;
    const u = direction === 'along' ? marchParam : fixedParam;
    const v = direction === 'along' ? fixedParam : marchParam;
    const uIdx = Math.min(aSamples.length - 1, Math.round(u * (aSamples.length - 1)));
    const a = aSamples[uIdx] as Vec3Mm;
    const b = bSamples[uIdx] as Vec3Mm;
    const x = (1 - v) * a.x + v * b.x;
    const y = (1 - v) * a.y + v * b.y;
    const morphZ = (1 - v) * a.z + v * b.z;
    const hit = queryBvhDropCutterZ(bvh, x, y, tool, SENTINEL_FLOOR_Z, stockToLeaveMm);
    const missedFace = hit <= SENTINEL_FLOOR_Z + stockToLeaveMm + 1;
    const z = missedFace ? morphZ + stockToLeaveMm : Math.max(minStockZ + stockToLeaveMm, hit);
    pts.push({ x, y, z });
  }
  return pts;
}

/** Generates surface-following Flowline (Morph) finishing passes interpolated between two guide curves. */
export function generateFlowlineFinishing(
  input: FlowlineFinishingInput,
  hooks?: CamEngineHooks,
): CamToolpathResult {
  const fallback = deriveStockTopGuides(input.stock);
  const rawA = input.guideA.length >= 2 ? input.guideA : fallback[0];
  const rawB = input.guideB.length >= 2 ? input.guideB : fallback[1];
  const [orientedA, orientedB] = orientGuidePair(rawA, rawB);

  const stepMm = Math.max(MIN_STEP_MM, input.stepoverMm);
  const sampleRes = Math.max(0.5, Math.min(2, stepMm * 1.1));
  const maxGuideLen = Math.max(polylineLengthMm(orientedA), polylineLengthMm(orientedB), 1);
  const uSampleCount = Math.max(8, Math.min(180, Math.ceil(maxGuideLen / sampleRes) + 1));

  const aSamples = resamplePolylineByArcLength(orientedA, uSampleCount);
  const bSamples = resamplePolylineByArcLength(orientedB, uSampleCount);
  const spanMm = Math.max(estimateSpanMm(aSamples, bSamples), 1);

  const passCount =
    input.direction === 'along'
      ? Math.max(2, Math.min(240, Math.ceil(spanMm / stepMm) + 1))
      : Math.max(2, Math.min(240, Math.ceil(maxGuideLen / stepMm) + 1));
  const marchSamples =
    input.direction === 'along'
      ? uSampleCount
      : Math.max(6, Math.min(180, Math.ceil(spanMm / sampleRes) + 1));

  const sourceMeshes: readonly FlowlineMeshWithFaces[] =
    input.meshesWithFaces ??
    input.meshes.map((m) => ({ positions: m.positions, indices: m.indices }));
  const bvh = buildBvhDropCutter(filterTrianglesByFaceIds(sourceMeshes, input.faceIds));

  const safeZ = input.stock.max.z + input.safeZMm;
  const segments: CamToolpathSegment[] = [];
  const cursor: { pos: Vec3Mm | null } = { pos: null };
  const midA = aSamples[Math.floor(aSamples.length / 2)] as Vec3Mm;
  const midB = bSamples[Math.floor(bSamples.length / 2)] as Vec3Mm;
  const endA = aSamples[aSamples.length - 1] as Vec3Mm;
  const startA = aSamples[0] as Vec3Mm;
  const stepVec: Vec3Mm =
    input.direction === 'along'
      ? { x: midB.x - midA.x, y: midB.y - midA.y, z: 0 }
      : { x: endA.x - startA.x, y: endA.y - startA.y, z: 0 };

  for (let p = 0; p < passCount; p += 1) {
    if (hooks?.isCancelled()) break;
    const pts = sampleMorphedPass({
      aSamples,
      bSamples,
      passIdx: p,
      passCount,
      direction: input.direction,
      sampleSteps: marchSamples,
      bvh,
      tool: input.tool,
      stockToLeaveMm: input.stockToLeaveMm,
      minStockZ: input.stock.min.z,
    });
    if (shouldReverseForClimb(pts, stepVec, input.climb)) pts.reverse();
    if (pts.length >= 2) pushPolylineWithRapid(segments, pts, safeZ, cursor);
    hooks?.onProgress(p + 1, passCount);
  }
  if (cursor.pos) {
    segments.push({ start: cursor.pos, end: { ...cursor.pos, z: safeZ }, kind: 'rapid' });
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, passCount);
}
