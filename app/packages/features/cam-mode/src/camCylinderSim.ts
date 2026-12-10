import type { CamStockMesh, CamTool, CamToolpathSegment } from '@3da/core';
import {
  checkRotaryKeepOutCollisions,
  type CamCylinderStockSpec,
  type RotaryCollisionWarning,
} from './cam4Axis';

export type CylinderSimulationInput = {
  readonly cylinder: CamCylinderStockSpec;
  readonly tool: CamTool;
  readonly segments: readonly CamToolpathSegment[];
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

function buildCylinderMesh(
  radialHeights: Float32Array,
  nTheta: number,
  nX: number,
  lengthMm: number,
): CamStockMesh {
  const minX = -lengthMm / 2;
  const dx = lengthMm / Math.max(1, nX - 1);
  const positions = new Float32Array(nTheta * nX * 3);
  for (let it = 0; it < nTheta; it += 1) {
    const theta = (it / nTheta) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    for (let ix = 0; ix < nX; ix += 1) {
      const idx = it * nX + ix;
      const r = radialHeights[idx] ?? 0;
      const x = minX + ix * dx;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = r * sinT;
      positions[idx * 3 + 2] = r * cosT;
    }
  }
  const indices = new Uint32Array(nTheta * (nX - 1) * 6);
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
  const thetaCenter = Math.floor((normDeg / 360) * nTheta) % nTheta;
  const ixCenter = Math.round((x - minX) / dx);
  const rx = Math.max(1, Math.ceil(toolRadiusMm / dx));
  const circumference = Math.max(1, 2 * Math.PI * Math.max(cutRadiusMm, 2));
  const dThetaMm = circumference / nTheta;
  const rt = Math.max(1, Math.ceil(toolRadiusMm / Math.max(0.25, dThetaMm)));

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

/** Cylindrical polar radial heightmap (`R(theta, x)`) simulation seam for CAM 4-Axis. */
export function simulateCylinderStockRemoval(
  input: CylinderSimulationInput,
): CylinderSimulationResult {
  const nTheta = Math.max(24, Math.min(180, input.nTheta ?? 72));
  const nX = Math.max(12, Math.min(96, input.nX ?? 48));
  const initialR = input.cylinder.diameterMm / 2;
  const radialHeightsMm = new Float32Array(nTheta * nX).fill(initialR);
  const minX = -input.cylinder.lengthMm / 2;
  const dx = input.cylinder.lengthMm / Math.max(1, nX - 1);
  const p = Math.max(0, Math.min(1, input.progress01));
  const count = Math.ceil(input.segments.length * p);
  const toolRadius = Math.max(0.5, input.tool.diameterMm / 2);

  for (let i = 0; i < count; i += 1) {
    const seg = input.segments[i];
    if (!seg || seg.kind === 'rapid') continue;
    const dist = Math.hypot(
      seg.end.x - seg.start.x,
      seg.end.y - seg.start.y,
      seg.end.z - seg.start.z,
    );
    const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, toolRadius)));
    const aDeg = seg.aDeg ?? 0;
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps;
      const x = seg.start.x + u * (seg.end.x - seg.start.x);
      const y = seg.start.y + u * (seg.end.y - seg.start.y);
      const z = seg.start.z + u * (seg.end.z - seg.start.z);
      const r = Math.min(initialR, Math.max(0, Math.hypot(y, z)));
      carveRotaryPoint(radialHeightsMm, nTheta, nX, minX, dx, x, aDeg, r, toolRadius);
    }
  }

  let originalVol = 0;
  let remainingVol = 0;
  const initialSq = initialR * initialR;
  for (let i = 0; i < radialHeightsMm.length; i += 1) {
    const r = radialHeightsMm[i] ?? initialR;
    originalVol += initialSq;
    remainingVol += r * r;
  }
  const removedPct =
    originalVol > 0 ? Math.max(0, ((originalVol - remainingVol) / originalVol) * 100) : 0;
  const simulatedSegs = input.segments.slice(0, count);
  const warnings = checkRotaryKeepOutCollisions(simulatedSegs, input.cylinder, toolRadius);
  return {
    stockMesh: buildCylinderMesh(radialHeightsMm, nTheta, nX, input.cylinder.lengthMm),
    radialHeightsMm,
    nTheta,
    nX,
    removedPct,
    stepsSimulated: count,
    keepOutCollisions: warnings.length,
    warnings,
  };
}
