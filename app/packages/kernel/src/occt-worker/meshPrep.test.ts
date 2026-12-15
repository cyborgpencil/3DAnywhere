import { describe, expect, it } from 'vitest';
import type { KernelMeshData } from '../protocol/types';
import { transferablesOf } from './kernelDispatch';
import { prepareWorkerMesh } from './meshPrep';

describe('prepareWorkerMesh', () => {
  it('fills -1 vertexFaceIds and preserves valid normals without copying buffers when faceGroups are absent', () => {
    const positionsMm = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const indices = new Uint32Array([0, 1, 2]);
    const out = prepareWorkerMesh({ positionsMm, normals, indices });
    expect(out.positionsMm).toBe(positionsMm);
    expect(out.normals).toBe(normals);
    expect(out.indices).toBe(indices);
    expect([...out.vertexFaceIds]).toEqual([-1, -1, -1]);
  });

  it('computes unit smooth normals when input normals are empty or zeroed', () => {
    const positionsMm = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    const normals = new Float32Array(0);
    const indices = new Uint32Array([0, 1, 2]);
    const out = prepareWorkerMesh({ positionsMm, normals, indices });
    expect([...out.normals]).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    expect([...out.vertexFaceIds]).toEqual([-1, -1, -1]);
  });

  it('splits shared seam vertices across faceGroups and assigns exact per-vertex faceIds', () => {
    const positionsMm = new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]);
    const normals = new Float32Array(12);
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const faceGroups = [
      { start: 0, count: 1, faceId: 1 },
      { start: 1, count: 1, faceId: 2 },
    ];
    const out = prepareWorkerMesh({ positionsMm, normals, indices, faceGroups });
    expect(out.positionsMm.length / 3).toBe(6);
    expect(out.vertexFaceIds.length).toBe(6);
    expect([...out.indices]).toEqual([0, 1, 2, 4, 5, 3]);
    expect(out.vertexFaceIds[out.indices[0] ?? 0]).toBe(1);
    expect(out.vertexFaceIds[out.indices[1] ?? 0]).toBe(1);
    expect(out.vertexFaceIds[out.indices[2] ?? 0]).toBe(1);
    expect(out.vertexFaceIds[out.indices[3] ?? 0]).toBe(2);
    expect(out.vertexFaceIds[out.indices[4] ?? 0]).toBe(2);
    expect(out.vertexFaceIds[out.indices[5] ?? 0]).toBe(2);
    expect(out.normals.slice(0, 3)).toEqual(new Float32Array([0, 0, 1]));
  });

  it('includes vertexFaceIds buffer in transferablesOf without duplicate ArrayBuffers', () => {
    const prepared = prepareWorkerMesh({
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      faceGroups: [{ start: 0, count: 1, faceId: 3 }],
    });
    const mesh: KernelMeshData = {
      handleId: 'h1',
      positionsMm: prepared.positionsMm,
      normals: prepared.normals,
      indices: prepared.indices,
      triangleCount: 1,
      boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 10, z: 0 } },
      faceGroups: [{ start: 0, count: 1, faceId: 3 }],
      vertexFaceIds: prepared.vertexFaceIds,
      edgePositionsMm: new Float32Array([0, 0, 0, 10, 0, 0]),
    };
    const buffers = transferablesOf({
      kind: 'result',
      requestId: 'r1',
      op: 'tessellate',
      payload: { mesh },
    });
    expect(buffers).toContain(prepared.positionsMm.buffer);
    expect(buffers).toContain(prepared.normals.buffer);
    expect(buffers).toContain(prepared.indices.buffer);
    expect(buffers).toContain(prepared.vertexFaceIds.buffer);
    expect(buffers).toContain(mesh.edgePositionsMm?.buffer);
    expect(new Set(buffers).size).toBe(buffers.length);
  });
});
