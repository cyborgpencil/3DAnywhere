import { describe, expect, it } from 'vitest';
import { ComputeJobCancelledError, type ComputeWorkerJobContext } from '@3da/compute';
import { createCubeMesh, createPlaneMesh, createPolygonMesh, meshBounds } from '@3da/mesh';
import { runMeshBooleanJob } from './meshBooleanJob';

function translateMesh(
  mesh: ReturnType<typeof createCubeMesh>,
  dx: number,
  dy: number,
  dz: number,
) {
  const pos = new Float32Array(mesh.positionsMm.length);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (mesh.positionsMm[i] ?? 0) + dx;
    pos[i + 1] = (mesh.positionsMm[i + 1] ?? 0) + dy;
    pos[i + 2] = (mesh.positionsMm[i + 2] ?? 0) + dz;
  }
  return createPolygonMesh(pos, mesh.faceOffsets, mesh.faceIndices);
}

function makeCtx(cancelled = false): ComputeWorkerJobContext {
  return {
    id: 1,
    jobKind: 'mesh-mode.boolean',
    isCancelled: () => cancelled,
    onProgress: () => undefined,
  };
}

describe('runMeshBooleanJob (manifold-3d)', () => {
  it('computes union, subtract and intersect of two overlapping cubes', async () => {
    const a = createCubeMesh(20, 20, 20);
    const b = translateMesh(createCubeMesh(20, 20, 20), 10, 0, 0);
    const baseInput = {
      targetPositionsMm: a.positionsMm,
      targetFaceOffsets: a.faceOffsets,
      targetFaceIndices: a.faceIndices,
      toolPositionsMm: b.positionsMm,
      toolFaceOffsets: b.faceOffsets,
      toolFaceIndices: b.faceIndices,
    };

    const union = await runMeshBooleanJob({ op: 'union', ...baseInput }, makeCtx());
    expect(union.triangleCount).toBeGreaterThanOrEqual(12);
    const uPoly = createPolygonMesh(
      union.positionsMm,
      Uint32Array.from({ length: union.triangleCount + 1 }, (_, i) => i * 3),
      union.indices,
    );
    expect(meshBounds(uPoly)?.min[0]).toBeCloseTo(-10, 3);
    expect(meshBounds(uPoly)?.max[0]).toBeCloseTo(20, 3);

    const sub = await runMeshBooleanJob({ op: 'subtract', ...baseInput }, makeCtx());
    const sPoly = createPolygonMesh(
      sub.positionsMm,
      Uint32Array.from({ length: sub.triangleCount + 1 }, (_, i) => i * 3),
      sub.indices,
    );
    expect(meshBounds(sPoly)?.max[0]).toBeCloseTo(0, 3);

    const inter = await runMeshBooleanJob({ op: 'intersect', ...baseInput }, makeCtx());
    const iPoly = createPolygonMesh(
      inter.positionsMm,
      Uint32Array.from({ length: inter.triangleCount + 1 }, (_, i) => i * 3),
      inter.indices,
    );
    expect(meshBounds(iPoly)?.min[0]).toBeCloseTo(0, 3);
    expect(meshBounds(iPoly)?.max[0]).toBeCloseTo(10, 3);
  });

  it('rejects non-manifold or open-shell inputs with an actionable warning', async () => {
    const a = createPlaneMesh(20, 1);
    const b = createCubeMesh(10, 10, 10);
    await expect(
      runMeshBooleanJob(
        {
          op: 'union',
          targetPositionsMm: a.positionsMm,
          targetFaceOffsets: a.faceOffsets,
          targetFaceIndices: a.faceIndices,
          toolPositionsMm: b.positionsMm,
          toolFaceOffsets: b.faceOffsets,
          toolFaceIndices: b.faceIndices,
        },
        makeCtx(),
      ),
    ).rejects.toThrow(/Non-manifold input/);
  });

  it('throws ComputeJobCancelledError when cancelled', async () => {
    const a = createCubeMesh(10, 10, 10);
    const b = createCubeMesh(10, 10, 10);
    await expect(
      runMeshBooleanJob(
        {
          op: 'union',
          targetPositionsMm: a.positionsMm,
          targetFaceOffsets: a.faceOffsets,
          targetFaceIndices: a.faceIndices,
          toolPositionsMm: b.positionsMm,
          toolFaceOffsets: b.faceOffsets,
          toolFaceIndices: b.faceIndices,
        },
        makeCtx(true),
      ),
    ).rejects.toThrow(ComputeJobCancelledError);
  });
});
