import { DoubleSide, Ray, Vector3 } from 'three';
import { createDocument } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { buildScanMeshBvh } from './scanSketch3dSnap';
import {
  buildMeshShell,
  buildScanShellCommands,
  buildScanSplitCommands,
  splitMeshByPlaneWithCap,
} from './scanShellSplit';
import { buildScanPipeMesh } from './scanSweepPipe';
import type { ScanMeshData } from './scanTypes';

function makeBoxMesh(sx: number, sy: number, sz: number): ScanMeshData {
  const x = sx * 0.5;
  const y = sy * 0.5;
  const z = sz;
  const positions = new Float32Array([
    -x,
    -y,
    0,
    x,
    -y,
    0,
    x,
    y,
    0,
    -x,
    y,
    0,
    -x,
    -y,
    z,
    x,
    -y,
    z,
    x,
    y,
    z,
    -x,
    y,
    z,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { positions, indices };
}

describe('scanShellSplit (F5.8)', () => {
  it('hollows a box with open top & bottom faces into a watertight open tube (R23)', () => {
    const box = makeBoxMesh(20, 20, 20);
    const shelled = buildMeshShell(box, {
      thicknessMm: 2,
      direction: 'inside',
      openFacesMode: 'both',
    });
    expect(shelled.watertight).toBe(true);
    expect(shelled.boundaryEdgeCount).toBe(0);
    expect(shelled.nonManifoldEdgeCount).toBe(0);
    expect(shelled.volumeMm3).toBeGreaterThan(0);

    const handle = buildScanMeshBvh(shelled.mesh);
    expect(
      handle.bvh.raycastFirst(new Ray(new Vector3(0, 0, 40), new Vector3(0, 0, -1)), DoubleSide),
    ).toBeNull();
  });

  it('splits a solid box into two watertight halves preserving total volume', () => {
    const box = makeBoxMesh(20, 20, 20);
    const split = splitMeshByPlaneWithCap(box, { x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 1 });
    expect(split.positive?.watertight).toBe(true);
    expect(split.negative?.watertight).toBe(true);
    const total = (split.positive?.volumeMm3 ?? 0) + (split.negative?.volumeMm3 ?? 0);
    expect(total).toBeCloseTo(20 * 20 * 20, 0);
  });

  it('splits a hollow collar while preserving the open bore in both watertight halves (R23)', () => {
    const collar = buildScanPipeMesh({
      pathPointsMm: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 20 },
      ],
      outerDiameterMm: 20,
      innerDiameterMm: 10,
      segments: 20,
    }).mesh;
    const split = splitMeshByPlaneWithCap(collar, { x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 1 });
    expect(split.positive?.watertight).toBe(true);
    expect(split.negative?.watertight).toBe(true);

    // Bore must remain open through both halves.
    for (const half of [split.positive, split.negative]) {
      if (!half) throw new Error('Expected non-null split half.');
      const h = buildScanMeshBvh(half.mesh);
      expect(
        h.bvh.raycastFirst(new Ray(new Vector3(0, 0, 30), new Vector3(0, 0, -1)), DoubleSide),
      ).toBeNull();
    }
  });

  it('emits native Parts ShellFeature and SplitFeature commands', () => {
    const doc = createDocument();
    let seq = 0;
    const nextId = () => `id_${String((seq += 1))}`;
    const sh = buildScanShellCommands(
      doc,
      {
        bodyFeatureId: 'ext_1',
        thicknessMm: 2,
        direction: 'inside',
        openFacesMode: 'top',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(sh.commands[0]?.id).toBe('feature.add');
    const sp = buildScanSplitCommands(
      doc,
      {
        bodyFeatureId: 'ext_1',
        plane: 'XY',
        offsetMm: 10,
        keep: 'both',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(sp.commands.some((c) => c.id === 'feature.add')).toBe(true);
    expect(sp.commands.filter((c) => c.id === 'tree.addNode')).toHaveLength(2);
  });
});
