import {
  importSTEP,
  makeBaseBox,
  makeBox,
  makeCylinder,
  measureVolume,
  type Shape3D,
} from 'replicad';
import type { SpikeStepRoundTripResult } from '../protocol/spikeTypes';

export type BenchmarkPartResult = {
  readonly shape: Shape3D;
  readonly volumeMm3: number;
  readonly featureCount: 10;
};

function replaceShape(current: Shape3D, next: Shape3D): Shape3D {
  current.delete();
  return next;
}

function cutCylinder(
  current: Shape3D,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
): Shape3D {
  const cutter = makeCylinder(radius, height, [x, y, z]);
  try {
    return replaceShape(current, current.cut(cutter));
  } finally {
    cutter.delete();
  }
}

/**
 * Builds a deterministic 10-feature solid from scratch in millimetres and disposes
 * intermediate OCCT shapes so repeated rebuilds keep WASM heap bounded.
 */
export function buildBenchmarkPart10(): BenchmarkPartResult {
  // Feature 1: 80 x 60 x 12 base plate centered in XY on z = 0..12.
  let shape: Shape3D = makeBaseBox(80, 60, 12);

  // Feature 2: Central cylindrical boss fused into base (z = 10..30 overlaps base).
  const boss = makeCylinder(14, 20, [0, 0, 10]);
  try {
    shape = replaceShape(shape, shape.fuse(boss));
  } finally {
    boss.delete();
  }

  // Feature 3: Central through-hole cut.
  shape = cutCylinder(shape, 7, 40, 0, 0, -5);

  // Features 4-7: Four corner mounting holes.
  shape = cutCylinder(shape, 3.5, 20, -28, -20, -4);
  shape = cutCylinder(shape, 3.5, 20, 28, -20, -4);
  shape = cutCylinder(shape, 3.5, 20, -28, 20, -4);
  shape = cutCylinder(shape, 3.5, 20, 28, 20, -4);

  // Feature 8: Secondary rectangular side boss fused onto top face.
  const sideBoss = makeBox([18, -10, 10], [34, 10, 22]);
  try {
    shape = replaceShape(shape, shape.fuse(sideBoss));
  } finally {
    sideBoss.delete();
  }

  // Feature 9: Fillet the four outer vertical edges of the 80 x 60 x 12 base plate.
  shape = replaceShape(
    shape,
    shape.fillet(3, (edge) =>
      edge.inDirection('Z').when(({ element }) => {
        const mid = element.pointAt(0.5);
        return Math.abs(mid.x) > 35 && Math.abs(mid.y) > 25;
      }),
    ),
  );

  // Feature 10: Chamfer the top rim edges of the central boss at z = 30.
  shape = replaceShape(
    shape,
    shape.chamfer(1, (edge) => edge.inPlane('XY', 30)),
  );

  const volumeMm3 = measureVolume(shape);
  if (!Number.isFinite(volumeMm3) || volumeMm3 <= 0) {
    shape.delete();
    throw new Error(`Invalid benchmark part volume: ${String(volumeMm3)}`);
  }

  return {
    shape,
    volumeMm3,
    featureCount: 10,
  };
}

/**
 * Exports a solid to STEP and re-imports it, comparing volumes before and after.
 */
export async function runStepRoundTrip(shape: Shape3D): Promise<SpikeStepRoundTripResult> {
  const originalVolumeMm3 = measureVolume(shape);
  const startTotal = performance.now();

  const startExport = performance.now();
  const stepBlob = shape.blobSTEP();
  const exportMs = performance.now() - startExport;

  const startImport = performance.now();
  const importedAny = await importSTEP(stepBlob);
  try {
    const importedShape = importedAny.asShape3D();
    const importedVolumeMm3 = measureVolume(importedShape);
    const importMs = performance.now() - startImport;
    const totalMs = performance.now() - startTotal;

    const denom = Math.max(Math.abs(originalVolumeMm3), 1e-12);
    const relativeDifference = Math.abs(importedVolumeMm3 - originalVolumeMm3) / denom;

    return {
      originalVolumeMm3,
      importedVolumeMm3,
      relativeDifference,
      stepByteSize: stepBlob.size,
      exportMs,
      importMs,
      totalMs,
    };
  } finally {
    importedAny.delete();
  }
}
