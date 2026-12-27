import { DoubleSide, Ray, Vector3 } from 'three';
import { createDocument } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { buildScanMeshBvh } from './scanSketch3dSnap';
import {
  buildScan3DSweepMesh,
  buildScanPipeMesh,
  buildScanSweepCommands,
  computeRmfFrames,
} from './scanSweepPipe';

describe('scanSweepPipe (F5.7)', () => {
  it('computes orthonormal rotation-minimizing frames along a 3D curve', () => {
    const path = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 10 },
      { x: 5, y: 0, z: 18 },
      { x: 12, y: 4, z: 22 },
      { x: 20, y: 10, z: 22 },
    ];
    const frames = computeRmfFrames(path);
    expect(frames).toHaveLength(path.length);
    for (const f of frames) {
      const tn = f.tangent.x * f.normal.x + f.tangent.y * f.normal.y + f.tangent.z * f.normal.z;
      expect(Math.abs(tn)).toBeLessThan(1e-6);
      const nl = Math.hypot(f.normal.x, f.normal.y, f.normal.z);
      expect(nl).toBeCloseTo(1, 5);
    }
  });

  it('builds a watertight hollow pipe with genuinely open bores on both ends (R23)', () => {
    const res = buildScanPipeMesh({
      pathPointsMm: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 15 },
        { x: 0, y: 0, z: 30 },
      ],
      outerDiameterMm: 16,
      innerDiameterMm: 10,
      segments: 24,
    });
    expect(res.hollow).toBe(true);
    expect(res.watertight).toBe(true);
    expect(res.boundaryEdgeCount).toBe(0);
    expect(res.nonManifoldEdgeCount).toBe(0);
    expect(res.volumeMm3).toBeGreaterThan(2500);
    expect(res.tightBendWarning).toBeNull();

    // Axial rays straight down/up the bore center must hit 0 triangles.
    const handle = buildScanMeshBvh(res.mesh);
    const downHit = handle.bvh.raycastFirst(
      new Ray(new Vector3(0, 0, 50), new Vector3(0, 0, -1)),
      DoubleSide,
    );
    const upHit = handle.bvh.raycastFirst(
      new Ray(new Vector3(0, 0, -20), new Vector3(0, 0, 1)),
      DoubleSide,
    );
    expect(downHit).toBeNull();
    expect(upHit).toBeNull();
  });

  it('flags tight bend risk on sharp elbows and sweeps custom 2D profiles in 3D', () => {
    const pipe = buildScanPipeMesh({
      pathPointsMm: [
        { x: 0, y: 0, z: 0 },
        { x: 5, y: 0, z: 0 },
        { x: 5, y: 5, z: 0 },
      ],
      outerDiameterMm: 18,
      innerDiameterMm: 0,
      segments: 16,
    });
    expect(pipe.watertight).toBe(true);
    expect(pipe.tightBendWarning).toMatch(/Tight bend/i);

    const sweep = buildScan3DSweepMesh({
      profile2D: [
        { x: -2, y: -2 },
        { x: 2, y: -2 },
        { x: 2, y: 2 },
        { x: -2, y: 2 },
      ],
      pathPointsMm: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 20 },
      ],
    });
    expect(sweep.watertight).toBe(true);
    expect(sweep.volumeMm3).toBeCloseTo(4 * 4 * 20, -1);
  });

  it('emits native Parts SweepFeature + Scan RE history commands', () => {
    const doc = createDocument();
    let seq = 0;
    const nextId = () => `id_${String((seq += 1))}`;
    const out = buildScanSweepCommands(
      doc,
      {
        profileSketchId: 'sk_prof',
        pathSketchId: 'sk_path',
        operation: 'new-body',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(out.commands).toHaveLength(2);
    expect(out.commands[0]?.id).toBe('feature.add');
    expect(out.commands[1]?.id).toBe('scanRe.feature.upsert');
  });
});
