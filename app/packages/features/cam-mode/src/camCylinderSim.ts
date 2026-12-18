import type { CamStockMesh, CamTool, CamToolpathSegment } from '@3da/core';
import {
  checkRotaryKeepOutCollisions,
  type CamCylinderStockSpec,
  type RotaryCollisionWarning,
} from './cam4Axis';
import { rotaryBlankRadiusAt } from './cam4AxisSampler';

export type CylinderSimOpPass = {
  readonly tool: CamTool;
  readonly segments: readonly CamToolpathSegment[];
};

export type CylinderSimulationInput = {
  readonly cylinder: CamCylinderStockSpec;
  readonly tool: CamTool;
  readonly segments: readonly CamToolpathSegment[];
  readonly opPasses?: readonly CylinderSimOpPass[] | undefined;
  readonly progress01: number;
  readonly nTheta?: number | undefined;
  readonly nX?: number | undefined;
};

export type CylinderSimulationResult = {
  readonly stockMesh: CamStockMesh;
  readonly radialHeightsMm: Float32Array;
  readonly nTheta: number;
  readonly nX: number;
  readonly removedPct: number;
  readonly stepsSimulated: number;
  readonly keepOutCollisions: number;
  readonly warnings: readonly RotaryCollisionWarning[];
};

function effectiveSimCutRadius(tool: CamTool): number {
  if (tool.kind === 'vbit' || tool.kind === 'engrave') {
    return Math.max(0.1, (tool.tipDiameterMm ?? 0.2) * 0.5);
  }
  return Math.max(0.25, tool.diameterMm * 0.5);
}

function buildCylinderMesh(
  radialHeights: Float32Array,
  nTheta: number,
  nX: number,
  lengthMm: number,
): CamStockMesh {
  const minX = -lengthMm / 2;
  const maxX = lengthMm / 2;
  const dx = lengthMm / Math.max(1, nX - 1);
  const sideVerts = nTheta * nX;
  const positions = new Float32Array((sideVerts + 2) * 3);
  for (let it = 0; it < nTheta; it += 1) {
    const theta = (it / nTheta) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    for (let ix = 0; ix < nX; ix += 1) {
      const idx = it * nX + ix;
      const r = radialHeights[idx] ?? 0;
      positions[idx * 3] = minX + ix * dx;
      positions[idx * 3 + 1] = r * sinT;
      positions[idx * 3 + 2] = r * cosT;
    }
  }
  const cMin = sideVerts;
  const cMax = sideVerts + 1;
  positions[cMin * 3] = minX;
  positions[cMax * 3] = maxX;
  const indices = new Uint32Array(nTheta * (nX - 1) * 6 + nTheta * 6);
  let k = 0;
  for (let it = 0; it < nTheta; it += 1) {
    const nextT = (it + 1) % nTheta;
    for (let ix = 0; ix < nX - 1; ix += 1) {
      const a = it * nX + ix;
      const b = it * nX + ix + 1;
      const c = nextT * nX + ix + 1;
      const d = nextT * nX + ix;
      indices[k++] = a;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = d;
    }
    indices[k++] = cMin;
    indices[k++] = it * nX;
    indices[k++] = nextT * nX;
    indices[k++] = cMax;
    indices[k++] = nextT * nX + (nX - 1);
    indices[k++] = it * nX + (nX - 1);
  }
  return { positions, indices };
}

function carveRotaryPoint(
  grid: Float32Array,
  nTheta: number,
  nX: number,
  minX: number,
  dx: number,
  x: number,
  aDeg: number,
  cutRadiusMm: number,
  toolRadiusMm: number,
): void {
  const normDeg = ((aDeg % 360) + 360) % 360;
  const thetaCenter = Math.round((normDeg / 360) * nTheta) % nTheta;
  const ixCenter = Math.round((x - minX) / dx);
  const rx = Math.max(0, Math.round(toolRadiusMm / dx));
  const circumference = Math.max(1, 2 * Math.PI * Math.max(cutRadiusMm, 2));
  const dThetaMm = circumference / nTheta;
  const rt = Math.max(0, Math.round(toolRadiusMm / Math.max(0.25, dThetaMm)));

  for (let dt = -rt; dt <= rt; dt += 1) {
    const it = (((thetaCenter + dt) % nTheta) + nTheta) % nTheta;
    for (let dxIdx = -rx; dxIdx <= rx; dxIdx += 1) {
      const ix = ixCenter + dxIdx;
      if (ix < 0 || ix >= nX) continue;
      const cell = it * nX + ix;
      if (cutRadiusMm < (grid[cell] ?? 0)) {
        grid[cell] = cutRadiusMm;
      }
    }
  }
}

function initBlankGrid(
  cylinder: CamCylinderStockSpec,
  nTheta: number,
  nX: number,
): { readonly heights: Float32Array; readonly initialSqSum: number } {
  const heights = new Float32Array(nTheta * nX);
  let initialSqSum = 0;
  for (let it = 0; it < nTheta; it += 1) {
    const theta = (it / nTheta) * Math.PI * 2;
    const blankR = rotaryBlankRadiusAt(cylinder.diameterMm, theta, cylinder.squareStock);
    const sq = blankR * blankR;
    for (let ix = 0; ix < nX; ix += 1) {
      heights[it * nX + ix] = blankR;
      initialSqSum += sq;
    }
  }
  return { heights, initialSqSum };
}

function simulatePassSegments(args: {
  readonly heights: Float32Array;
  readonly segments: readonly CamToolpathSegment[];
  readonly limitCount: number;
  readonly nTheta: number;
  readonly nX: number;
  readonly minX: number;
  readonly dx: number;
  readonly maxR: number;
  readonly cutRad: number;
}): void {
  const { heights, segments, limitCount, nTheta, nX, minX, dx, maxR, cutRad } = args;
  let prevA = segments[0]?.aDeg ?? 0;
  for (let i = 0; i < limitCount; i += 1) {
    const seg = segments[i];
    if (!seg) break;
    const endA = seg.aDeg ?? prevA;
    if (seg.kind !== 'rapid') {
      const linDist = Math.hypot(
        seg.end.x - seg.start.x,
        seg.end.y - seg.start.y,
        seg.end.z - seg.start.z,
      );
      const avgR = Math.max(
        4,
        (Math.hypot(seg.start.y, seg.start.z) + Math.hypot(seg.end.y, seg.end.z)) * 0.5,
      );
      const arcDist = Math.abs(endA - prevA) * (Math.PI / 180) * avgR;
      const steps = Math.max(1, Math.ceil(Math.max(linDist, arcDist) / Math.max(0.35, cutRad)));
      for (let s = 0; s <= steps; s += 1) {
        const u = s / steps;
        const x = seg.start.x + u * (seg.end.x - seg.start.x);
        const y = seg.start.y + u * (seg.end.y - seg.start.y);
        const z = seg.start.z + u * (seg.end.z - seg.start.z);
        const aDeg = prevA + u * (endA - prevA);
        const r = Math.min(maxR, Math.max(0, Math.hypot(y, z)));
        carveRotaryPoint(heights, nTheta, nX, minX, dx, x, aDeg, r, cutRad);
      }
    }
    prevA = endA;
  }
}

/** Cylindrical polar radial heightmap (`R(theta, x)`) simulation seam for CAM 4-Axis. */
export function simulateCylinderStockRemoval(
  input: CylinderSimulationInput,
): CylinderSimulationResult {
  const nTheta = Math.max(24, Math.min(180, input.nTheta ?? 120));
  const nX = Math.max(12, Math.min(140, input.nX ?? 80));
  const { heights, initialSqSum } = initBlankGrid(input.cylinder, nTheta, nX);
  const minX = -input.cylinder.lengthMm / 2;
  const dx = input.cylinder.lengthMm / Math.max(1, nX - 1);
  const maxR = (input.cylinder.diameterMm / 2) * (input.cylinder.squareStock ? Math.SQRT2 : 1);
  const passes =
    input.opPasses && input.opPasses.length > 0
      ? input.opPasses
      : [{ tool: input.tool, segments: input.segments }];
  const totalSegs = passes.reduce((acc, pass) => acc + pass.segments.length, 0);
  const p = Math.max(0, Math.min(1, input.progress01));
  let budget = Math.ceil(totalSegs * p);
  let stepsSimulated = 0;
  const simulatedSegs: CamToolpathSegment[] = [];

  for (const pass of passes) {
    if (budget <= 0) break;
    const take = Math.min(budget, pass.segments.length);
    simulatePassSegments({
      heights,
      segments: pass.segments,
      limitCount: take,
      nTheta,
      nX,
      minX,
      dx,
      maxR,
      cutRad: effectiveSimCutRadius(pass.tool),
    });
    for (let i = 0; i < take; i += 1) {
      const seg = pass.segments[i];
      if (seg) simulatedSegs.push(seg);
    }
    stepsSimulated += take;
    budget -= take;
  }

  let remainingSqSum = 0;
  for (let i = 0; i < heights.length; i += 1) {
    const r = heights[i] ?? 0;
    remainingSqSum += r * r;
  }
  const removedPct =
    initialSqSum > 0 ? Math.max(0, ((initialSqSum - remainingSqSum) / initialSqSum) * 100) : 0;
  const warnings = checkRotaryKeepOutCollisions(
    simulatedSegs,
    input.cylinder,
    input.tool.diameterMm / 2,
  );
  return {
    stockMesh: buildCylinderMesh(heights, nTheta, nX, input.cylinder.lengthMm),
    radialHeightsMm: heights,
    nTheta,
    nX,
    removedPct,
    stepsSimulated,
    keepOutCollisions: warnings.length,
    warnings,
  };
}
