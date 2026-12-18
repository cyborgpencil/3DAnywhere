import type { CamStockSetup, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import type { IndexedMeshData } from './camDefaults';
import {
  prepareRotaryMeshSampler,
  rotaryBlankRadiusAt,
  sampleRotaryRadiusAt,
  type RotaryMeshPrep,
} from './cam4AxisSampler';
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
  readonly squareStock?: boolean | undefined;
};

export type CamRotaryToolpathInput = {
  readonly mode: '3plus1' | 'wrap-g93';
  readonly passKind?: 'rough' | 'finish' | undefined;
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
    squareStock: setup.squareRotaryBlank ?? false,
  };
}

function resolveRotaryClearance(
  spec: CamCylinderStockSpec,
  safeZMm: number,
): { readonly rStock: number; readonly cornerR: number; readonly safeR: number } {
  const rStock = spec.diameterMm / 2;
  const cornerR = spec.squareStock ? rStock * Math.SQRT2 : rStock;
  return { rStock, cornerR, safeR: cornerR + safeZMm };
}

function effectiveRotaryToolRadius(tool: CamTool): number {
  if (tool.kind === 'vbit' || tool.kind === 'engrave') {
    return Math.max(0.1, (tool.tipDiameterMm ?? 0.2) * 0.5);
  }
  return Math.max(0.15, tool.diameterMm * 0.5);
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
  const cornerR = spec.squareStock ? (spec.diameterMm / 2) * Math.SQRT2 : spec.diameterMm / 2;
  const maxR = cornerR + 2;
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

/** Generates 3+1 indexed multi-face rotary passes at specified `indexAnglesDeg`. */
export function generateRotaryIndexedToolpath(
  input: CamRotaryToolpathInput,
  hooks?: CamEngineHooks,
): CamRotaryToolpathResult {
  const angles = input.indexAnglesDeg?.length ? input.indexAnglesDeg : [0, 90, 180, 270];
  const { cylinder, tool } = input;
  const toolRad = tool.diameterMm / 2;
  const cutRad = effectiveRotaryToolRadius(tool);
  const { rStock, safeR } = resolveRotaryClearance(cylinder, input.safeZMm);
  const minX = -cylinder.lengthMm / 2 + cylinder.chuckKeepOutMm + toolRad + 1;
  const maxX =
    cylinder.lengthMm / 2 -
    (cylinder.tailstockEnabled ? cylinder.tailstockKeepOutMm : 0) -
    toolRad -
    1;
  const usableSpan = Math.max(4, maxX - minX);
  const stepY = Math.max(0.5, input.stepoverMm);
  const rows = Math.max(2, Math.min(8, Math.floor((rStock * 0.8) / stepY)));
  const fallbackZ = Math.max(2, rStock - Math.max(0.5, input.stepdownMm) + input.stockToLeaveMm);
  const prep = prepareRotaryMeshSampler(input.meshes, minX, maxX, toolRad);

  const segments: CamToolpathSegment[] = [];
  let cursor: Vec3Mm = { x: minX, y: 0, z: safeR };
  angles.forEach((aDeg, idx) => {
    if (hooks?.isCancelled()) return;
    const thetaRad = (aDeg * Math.PI) / 180;
    const outerR = rotaryBlankRadiusAt(cylinder.diameterMm, thetaRad, cylinder.squareStock);
    const sampled = prep.hasTriangles
      ? Math.min(
          outerR,
          Math.max(
            2,
            sampleRotaryRadiusAt(prep, (minX + maxX) * 0.5, thetaRad, cutRad, fallbackZ) +
              input.stockToLeaveMm,
          ),
        )
      : fallbackZ;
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
      segments.push({
        start: cursor,
        end: { x: xStart, y, z: sampled },
        kind: r === 0 ? 'plunge' : 'feed',
        aDeg,
        feedMode: 'G94',
      });
      segments.push({
        start: { x: xStart, y, z: sampled },
        end: { x: xEnd, y, z: sampled },
        kind: 'feed',
        aDeg,
        feedMode: 'G94',
      });
      cursor = { x: xEnd, y, z: sampled };
    }
    const retract = { ...cursor, z: safeR };
    segments.push({ start: cursor, end: retract, kind: 'rapid', aDeg, feedMode: 'G94' });
    cursor = retract;
    hooks?.onProgress(idx + 1, angles.length);
  });

  const collisions = checkRotaryKeepOutCollisions(segments, cylinder, toolRad);
  return {
    ...summarizeCamSegments(segments, tool.feedMmMin, angles.length),
    collisions,
  };
}

function sampleWrapSliceRadii(args: {
  readonly prep: RotaryMeshPrep;
  readonly cylinder: CamCylinderStockSpec;
  readonly x: number;
  readonly cutRad: number;
  readonly rStock: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly aSteps: number;
}): { readonly targets: number[]; readonly outers: number[]; readonly minTarget: number } {
  const fallback = Math.max(2, args.rStock - args.stepdownMm);
  const targets: number[] = [];
  const outers: number[] = [];
  let minTarget = args.rStock;
  for (let s = 0; s <= args.aSteps; s += 1) {
    const aDeg = args.startDeg + (s / args.aSteps) * (args.endDeg - args.startDeg);
    const thetaRad = (aDeg * Math.PI) / 180;
    const outerR = rotaryBlankRadiusAt(
      args.cylinder.diameterMm,
      thetaRad,
      args.cylinder.squareStock,
    );
    const modelR = sampleRotaryRadiusAt(args.prep, args.x, thetaRad, args.cutRad, fallback);
    const target = Math.min(outerR, Math.max(2, modelR + args.stockToLeaveMm));
    outers.push(outerR);
    targets.push(target);
    if (target < minTarget) minTarget = target;
  }
  return { targets, outers, minTarget };
}

function emitWrapApproach(args: {
  readonly segments: CamToolpathSegment[];
  readonly cursor: Vec3Mm;
  readonly curA: number;
  readonly entryA: number;
  readonly approachPt: Vec3Mm;
  readonly isFirstApproach: boolean;
  readonly safeR: number;
  readonly feedMmMin: number;
}): void {
  const { segments, cursor, curA, entryA, approachPt, isFirstApproach, safeR, feedMmMin } = args;
  if (isFirstApproach) {
    segments.push({
      start: cursor,
      end: { x: approachPt.x, y: 0, z: safeR },
      kind: 'rapid',
      aDeg: entryA,
      feedMode: 'G94',
    });
    segments.push({
      start: { x: approachPt.x, y: 0, z: safeR },
      end: approachPt,
      kind: 'plunge',
      aDeg: entryA,
      feedMode: 'G94',
    });
    return;
  }
  segments.push({
    start: cursor,
    end: approachPt,
    kind: 'feed',
    aDeg: entryA,
    feedMode: 'G93',
    inverseTimeFeed: computeG93InverseTimeFeed(
      feedMmMin,
      approachPt.x - cursor.x,
      0,
      approachPt.z - cursor.z,
      entryA - curA,
      (cursor.z + approachPt.z) * 0.5,
    ),
  });
}

function emitWrapLayerPass(args: {
  readonly rev: boolean;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly aSteps: number;
  readonly x: number;
  readonly layerFloor: number;
  readonly targets: readonly number[];
  readonly outers: readonly number[];
  readonly feedMmMin: number;
  readonly segments: CamToolpathSegment[];
  readonly cursor: Vec3Mm;
  readonly curA: number;
  readonly isFirstApproach: boolean;
  readonly safeR: number;
}): { readonly cursor: Vec3Mm; readonly curA: number } {
  const entryIdx = args.rev ? args.aSteps : 0;
  const entryA = args.rev ? args.endDeg : args.startDeg;
  const entryZ = Math.min(
    (args.outers[entryIdx] ?? args.layerFloor) + 0.05,
    Math.max(args.targets[entryIdx] ?? args.layerFloor, args.layerFloor),
  );
  const approachPt = { x: args.x, y: 0, z: entryZ };
  emitWrapApproach({ ...args, entryA, approachPt });
  let cursor = approachPt;
  let curA = entryA;
  for (let s = 1; s <= args.aSteps; s += 1) {
    const idx = args.rev ? args.aSteps - s : s;
    const nextA = args.startDeg + (idx / args.aSteps) * (args.endDeg - args.startDeg);
    const nextZ = Math.min(
      (args.outers[idx] ?? args.layerFloor) + 0.05,
      Math.max(args.targets[idx] ?? args.layerFloor, args.layerFloor),
    );
    const nextPt = { x: args.x, y: 0, z: nextZ };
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
        nextZ - cursor.z,
        nextA - curA,
        (cursor.z + nextZ) * 0.5,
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
  readonly cornerR: number;
  readonly safeR: number;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly aSteps: number;
  readonly cutRad: number;
  readonly prep: RotaryMeshPrep;
  readonly input: CamRotaryToolpathInput;
  readonly segments: CamToolpathSegment[];
  readonly cursor: Vec3Mm;
  readonly curA: number;
}): { readonly cursor: Vec3Mm; readonly curA: number } {
  const { ix, slicesX, minX, maxX, rStock, cornerR, safeR, startDeg, endDeg, aSteps, input } = args;
  const x = minX + (ix / slicesX) * Math.max(4, maxX - minX);
  const { targets, outers, minTarget } = sampleWrapSliceRadii({
    prep: args.prep,
    cylinder: input.cylinder,
    x,
    cutRad: args.cutRad,
    rStock,
    stepdownMm: input.stepdownMm,
    stockToLeaveMm: input.stockToLeaveMm,
    startDeg,
    endDeg,
    aSteps,
  });
  const maxDepth = Math.max(0, cornerR - minTarget);
  const nLayers =
    input.passKind === 'rough'
      ? Math.max(1, Math.min(6, Math.ceil(maxDepth / Math.max(0.5, input.stepdownMm))))
      : 1;
  let state = { cursor: args.cursor, curA: args.curA };
  for (let p = 1; p <= nLayers; p += 1) {
    const layerFloor =
      p === nLayers
        ? minTarget
        : Math.max(minTarget, cornerR - p * Math.max(0.5, input.stepdownMm));
    const rev = (ix + p - 1) % 2 === 1;
    state = emitWrapLayerPass({
      rev,
      startDeg,
      endDeg,
      aSteps,
      x,
      layerFloor,
      targets,
      outers,
      feedMmMin: input.tool.feedMmMin,
      segments: args.segments,
      cursor: state.cursor,
      curA: state.curA,
      isFirstApproach: ix === 0 && p === 1,
      safeR,
    });
  }
  return state;
}

/** Generates continuous rotary wrap (`G93` inverse-time feed) relief passes along cylinder axis X. */
export function generateRotaryWrapToolpath(
  input: CamRotaryToolpathInput,
  hooks?: CamEngineHooks,
): CamRotaryToolpathResult {
  const { cylinder, tool } = input;
  const toolRad = tool.diameterMm / 2;
  const cutRad = effectiveRotaryToolRadius(tool);
  const { rStock, cornerR, safeR } = resolveRotaryClearance(cylinder, input.safeZMm);
  const startDeg = input.rotaryStartDeg ?? 0;
  const endDeg = input.rotaryEndDeg ?? 360;
  const minX = -cylinder.lengthMm / 2 + cylinder.chuckKeepOutMm + toolRad + 1;
  const maxX =
    cylinder.lengthMm / 2 -
    (cylinder.tailstockEnabled ? cylinder.tailstockKeepOutMm : 0) -
    toolRad -
    1;
  const stepX = Math.max(0.5, input.stepoverMm);
  const slicesX = Math.max(2, Math.min(96, Math.ceil(Math.max(4, maxX - minX) / stepX)));
  const aSteps = Math.max(2, Math.min(72, Math.ceil(Math.abs(endDeg - startDeg) / 8)));
  const prep = prepareRotaryMeshSampler(input.meshes, minX, maxX, toolRad);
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
      cornerR,
      safeR,
      startDeg,
      endDeg,
      aSteps,
      cutRad,
      prep,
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

  const collisions = checkRotaryKeepOutCollisions(segments, cylinder, toolRad);
  return {
    ...summarizeCamSegments(segments, tool.feedMmMin, slicesX + 1),
    collisions,
  };
}
