import type { CamStockSetup, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import type { IndexedMeshData } from './camDefaults';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';
import type { CamEngineHooks } from './computeEngine';

export const CARVERA_AIR_4AXIS_MM = {
  maxDiameterMm: 92,
  maxLengthMm: 200,
  unitDimsMm: { x: 379, y: 91, z: 104 },
  spindleNoseDiaMm: 16,
  defaultChuckKeepOutMm: 35,
  defaultTailstockKeepOutMm: 25,
  harmonicResolutionDeg: 0.01,
} as const;

export type CamCylinderStockSpec = {
  readonly diameterMm: number;
  readonly lengthMm: number;
  readonly chuckKeepOutMm: number;
  readonly tailstockEnabled: boolean;
  readonly tailstockKeepOutMm: number;
};

export type CamRotaryToolpathInput = {
  readonly mode: '3plus1' | 'wrap-g93';
  readonly meshes: readonly IndexedMeshData[];
  readonly cylinder: CamCylinderStockSpec;
  readonly tool: CamTool;
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly safeZMm: number;
  readonly indexAnglesDeg?: readonly number[] | undefined;
  readonly rotaryStartDeg?: number | undefined;
  readonly rotaryEndDeg?: number | undefined;
};

export type RotaryCollisionWarning = {
  readonly kind: 'chuck-keepout' | 'tailstock-keepout' | 'envelope-exceeded';
  readonly segmentIndex: number;
  readonly message: string;
};

export type CamRotaryToolpathResult = CamToolpathResult & {
  readonly collisions: readonly RotaryCollisionWarning[];
};

/** Resolves rotary cylinder dimensions + keep-outs from `CamStockSetup` with Carvera Air defaults. */
export function resolveCylinderStockSpec(setup: CamStockSetup): CamCylinderStockSpec {
  const diameterMm = Math.min(
    CARVERA_AIR_4AXIS_MM.maxDiameterMm,
    Math.max(10, setup.cylinderDiameterMm ?? 60),
  );
  const lengthMm = Math.min(
    CARVERA_AIR_4AXIS_MM.maxLengthMm,
    Math.max(20, setup.cylinderLengthMm ?? 140),
  );
  return {
    diameterMm,
    lengthMm,
    chuckKeepOutMm: Math.max(0, setup.chuckKeepOutMm ?? CARVERA_AIR_4AXIS_MM.defaultChuckKeepOutMm),
    tailstockEnabled: setup.tailstockEnabled ?? true,
    tailstockKeepOutMm: Math.max(
      0,
      setup.tailstockKeepOutMm ?? CARVERA_AIR_4AXIS_MM.defaultTailstockKeepOutMm,
    ),
  };
}

/**
 * Computes `G93` inverse-time feed rate (`F = feedMmMin / L_combined`, in min^-1)
 * using combined linear XYZ displacement plus tangential rotary arc distance `R * dTheta`.
 */
export function computeG93InverseTimeFeed(
  feedMmMin: number,
  dx: number,
  dy: number,
  dz: number,
  dAngleDeg: number,
  radiusMm: number,
): number {
  const arcMm = Math.max(0.5, radiusMm) * ((Math.abs(dAngleDeg) * Math.PI) / 180);
  const combinedLen = Math.hypot(dx, dy, dz, arcMm);
  const invTime = Math.max(1, feedMmMin) / Math.max(combinedLen, 1e-3);
  return Number(Math.min(99_999, Math.max(0.1, invTime)).toFixed(2));
}

/** Checks rotary segments against Carvera Air chuck/tailstock keep-outs & envelope limits. */
export function checkRotaryKeepOutCollisions(
  segments: readonly CamToolpathSegment[],
  spec: CamCylinderStockSpec,
  toolRadiusMm = 0,
): RotaryCollisionWarning[] {
  const warnings: RotaryCollisionWarning[] = [];
  const halfLen = spec.lengthMm / 2;
  const maxR = spec.diameterMm / 2 + 2;
  const minSafeX = -halfLen + spec.chuckKeepOutMm;
  const maxSafeX = spec.tailstockEnabled ? halfLen - spec.tailstockKeepOutMm : halfLen;

  segments.forEach((seg, idx) => {
    if (seg.kind === 'rapid' && Math.hypot(seg.end.y, seg.end.z) > maxR) return;
    const minX = Math.min(seg.start.x, seg.end.x) - toolRadiusMm;
    const maxX = Math.max(seg.start.x, seg.end.x) + toolRadiusMm;
    if (minX < minSafeX - 1e-3) {
      warnings.push({
        kind: 'chuck-keepout',
        segmentIndex: idx,
        message: `X=${minX.toFixed(1)} enters chuck keep-out (< ${minSafeX.toFixed(1)} mm)`,
      });
    } else if (maxX > maxSafeX + 1e-3 && spec.tailstockEnabled) {
      warnings.push({
        kind: 'tailstock-keepout',
        segmentIndex: idx,
        message: `X=${maxX.toFixed(1)} enters tailstock keep-out (> ${maxSafeX.toFixed(1)} mm)`,
      });
    } else if (
      spec.diameterMm > CARVERA_AIR_4AXIS_MM.maxDiameterMm ||
      spec.lengthMm > CARVERA_AIR_4AXIS_MM.maxLengthMm
    ) {
      warnings.push({
        kind: 'envelope-exceeded',
        segmentIndex: idx,
        message: 'Rotary stock exceeds Carvera Air Ø92 x 200 mm envelope',
      });
    }
  });
  return warnings;
}

function sampleMaxRadiusNearX(
  meshes: readonly IndexedMeshData[],
  x: number,
  xTolMm: number,
  fallbackRadiusMm: number,
): number {
  let maxR = fallbackRadiusMm;
  let found = false;
  for (const m of meshes) {
    const p = m.positions;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const vx = p[i] ?? 0;
      if (Math.abs(vx - x) > xTolMm) continue;
      const r = Math.hypot(p[i + 1] ?? 0, p[i + 2] ?? 0);
      if (r > maxR || !found) {
        maxR = r;
        found = true;
      }
    }
  }
  return maxR;
}

/** Generates 3+1 indexed multi-face rotary passes at specified `indexAnglesDeg`. */
export function generateRotaryIndexedToolpath(
  input: CamRotaryToolpathInput,
  hooks?: CamEngineHooks,
): CamRotaryToolpathResult {
  const angles = input.indexAnglesDeg?.length ? input.indexAnglesDeg : [0, 90, 180, 270];
  const { cylinder, tool } = input;
  const toolRad = tool.diameterMm / 2;
  const rStock = cylinder.diameterMm / 2;
  const safeR = rStock + input.safeZMm;
  const minX = -cylinder.lengthMm / 2 + cylinder.chuckKeepOutMm + toolRad + 1;
  const maxX =
    cylinder.lengthMm / 2 -
    (cylinder.tailstockEnabled ? cylinder.tailstockKeepOutMm : 0) -
    toolRad -
    1;
  const usableSpan = Math.max(4, maxX - minX);
  const stepY = Math.max(0.5, input.stepoverMm);
  const rows = Math.max(2, Math.min(8, Math.floor((rStock * 0.8) / stepY)));
  const cutZ = Math.max(2, rStock - Math.max(0.5, input.stepdownMm) + input.stockToLeaveMm);

  const segments: CamToolpathSegment[] = [];
  let cursor: Vec3Mm = { x: minX, y: 0, z: safeR };
  angles.forEach((aDeg, idx) => {
    if (hooks?.isCancelled()) return;
    segments.push({
      start: cursor,
      end: { x: minX, y: -rStock * 0.35, z: safeR },
      kind: 'rapid',
      aDeg,
      feedMode: 'G94',
    });
    cursor = { x: minX, y: -rStock * 0.35, z: safeR };
    for (let r = 0; r < rows; r += 1) {
      const y = -rStock * 0.35 + (r / Math.max(1, rows - 1)) * (rStock * 0.7);
      const xStart = r % 2 === 0 ? minX : minX + usableSpan;
      const xEnd = r % 2 === 0 ? minX + usableSpan : minX;
      if (r === 0) {
        segments.push({
          start: cursor,
          end: { x: xStart, y, z: cutZ },
          kind: 'plunge',
          aDeg,
          feedMode: 'G94',
        });
      } else {
        segments.push({
          start: cursor,
          end: { x: xStart, y, z: cutZ },
          kind: 'feed',
          aDeg,
          feedMode: 'G94',
        });
      }
      segments.push({
        start: { x: xStart, y, z: cutZ },
        end: { x: xEnd, y, z: cutZ },
        kind: 'feed',
        aDeg,
        feedMode: 'G94',
      });
      cursor = { x: xEnd, y, z: cutZ };
    }
    const retract = { ...cursor, z: safeR };
    segments.push({ start: cursor, end: retract, kind: 'rapid', aDeg, feedMode: 'G94' });
    cursor = retract;
    hooks?.onProgress(idx + 1, angles.length);
  });

  const collisions = checkRotaryKeepOutCollisions(segments, cylinder, tool.diameterMm / 2);
  return {
    ...summarizeCamSegments(segments, tool.feedMmMin, angles.length),
    collisions,
  };
}

function emitWrapArcLoop(args: {
  readonly rev: boolean;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly aSteps: number;
  readonly x: number;
  readonly targetZ: number;
  readonly feedMmMin: number;
  readonly segments: CamToolpathSegment[];
  readonly cursor: Vec3Mm;
  readonly curA: number;
}): { readonly cursor: Vec3Mm; readonly curA: number } {
  let { cursor, curA } = args;
  for (let s = 1; s <= args.aSteps; s += 1) {
    const t = args.rev ? 1 - s / args.aSteps : s / args.aSteps;
    const nextA = args.startDeg + t * (args.endDeg - args.startDeg);
    const nextPt = { x: args.x, y: 0, z: args.targetZ };
    args.segments.push({
      start: cursor,
      end: nextPt,
      kind: 'feed',
      aDeg: nextA,
      feedMode: 'G93',
      inverseTimeFeed: computeG93InverseTimeFeed(
        args.feedMmMin,
        0,
        0,
        0,
        nextA - curA,
        args.targetZ,
      ),
    });
    cursor = nextPt;
    curA = nextA;
  }
  return { cursor, curA };
}

function appendWrapSlice(args: {
  readonly ix: number;
  readonly slicesX: number;
  readonly minX: number;
  readonly maxX: number;
  readonly rStock: number;
  readonly safeR: number;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly aSteps: number;
  readonly stepX: number;
  readonly input: CamRotaryToolpathInput;
  readonly segments: CamToolpathSegment[];
  readonly cursor: Vec3Mm;
  readonly curA: number;
}): { readonly cursor: Vec3Mm; readonly curA: number } {
  const { ix, slicesX, minX, maxX, rStock, safeR, startDeg, endDeg, aSteps, input, segments } =
    args;
  const x = minX + (ix / slicesX) * Math.max(4, maxX - minX);
  const sampledR = Math.min(
    rStock,
    Math.max(4, sampleMaxRadiusNearX(input.meshes, x, args.stepX, rStock - input.stepdownMm)),
  );
  const targetZ = Math.max(3, sampledR + input.stockToLeaveMm);
  const rev = ix % 2 === 1;
  const entryA = rev ? endDeg : startDeg;
  const approachPt = { x, y: 0, z: targetZ };
  if (ix === 0) {
    segments.push({
      start: args.cursor,
      end: { x, y: 0, z: safeR },
      kind: 'rapid',
      aDeg: entryA,
      feedMode: 'G94',
    });
    segments.push({
      start: { x, y: 0, z: safeR },
      end: approachPt,
      kind: 'plunge',
      aDeg: entryA,
      feedMode: 'G94',
    });
  } else {
    segments.push({
      start: args.cursor,
      end: approachPt,
      kind: 'feed',
      aDeg: entryA,
      feedMode: 'G93',
      inverseTimeFeed: computeG93InverseTimeFeed(
        input.tool.feedMmMin,
        approachPt.x - args.cursor.x,
        0,
        approachPt.z - args.cursor.z,
        entryA - args.curA,
        targetZ,
      ),
    });
  }
  return emitWrapArcLoop({
    rev,
    startDeg,
    endDeg,
    aSteps,
    x,
    targetZ,
    feedMmMin: input.tool.feedMmMin,
    segments,
    cursor: approachPt,
    curA: entryA,
  });
}

/** Generates continuous rotary wrap (`G93` inverse-time feed) relief passes along cylinder axis X. */
export function generateRotaryWrapToolpath(
  input: CamRotaryToolpathInput,
  hooks?: CamEngineHooks,
): CamRotaryToolpathResult {
  const { cylinder, tool } = input;
  const toolRad = tool.diameterMm / 2;
  const rStock = cylinder.diameterMm / 2;
  const safeR = rStock + input.safeZMm;
  const startDeg = input.rotaryStartDeg ?? 0;
  const endDeg = input.rotaryEndDeg ?? 360;
  const minX = -cylinder.lengthMm / 2 + cylinder.chuckKeepOutMm + toolRad + 1;
  const maxX =
    cylinder.lengthMm / 2 -
    (cylinder.tailstockEnabled ? cylinder.tailstockKeepOutMm : 0) -
    toolRad -
    1;
  const stepX = Math.max(0.5, input.stepoverMm);
  const slicesX = Math.max(2, Math.min(48, Math.ceil(Math.max(4, maxX - minX) / stepX)));
  const aSteps = Math.max(2, Math.ceil(Math.abs(endDeg - startDeg) / 15));
  const segments: CamToolpathSegment[] = [];
  let state = { cursor: { x: minX, y: 0, z: safeR } as Vec3Mm, curA: startDeg };

  for (let ix = 0; ix <= slicesX; ix += 1) {
    if (hooks?.isCancelled()) break;
    state = appendWrapSlice({
      ix,
      slicesX,
      minX,
      maxX,
      rStock,
      safeR,
      startDeg,
      endDeg,
      aSteps,
      stepX,
      input,
      segments,
      cursor: state.cursor,
      curA: state.curA,
    });
    hooks?.onProgress(ix + 1, slicesX + 1);
  }
  segments.push({
    start: state.cursor,
    end: { ...state.cursor, z: safeR },
    kind: 'rapid',
    aDeg: state.curA,
    feedMode: 'G94',
  });

  const collisions = checkRotaryKeepOutCollisions(segments, cylinder, tool.diameterMm / 2);
  return {
    ...summarizeCamSegments(segments, tool.feedMmMin, slicesX + 1),
    collisions,
  };
}
