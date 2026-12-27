import { createDocument, createDocumentStore } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { buildPointCloudData } from './scanParsers';
import {
  buildSliceSketchCommands,
  buildUpdateLinkedSliceSketchCommands,
  computeMultiScanSectionSlice,
  computeSectionSlice,
} from './scanSlice';
import type { ScanMeshData } from './scanTypes';

/** Builds a hollow open-bore collar mesh (outer radius 15, inner bore radius 8, height 20). */
function makeHollowCollarMesh(rOut = 15, rIn = 8, height = 20, segs = 24): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  const addWall = (r: number, outward: boolean) => {
    const base = pos.length / 3;
    for (let i = 0; i < segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      pos.push(Math.cos(a) * r, Math.sin(a) * r, height);
    }
    for (let i = 0; i < segs; i += 1) {
      const i0 = base + i * 2;
      const i1 = base + ((i + 1) % segs) * 2;
      if (outward) {
        idx.push(i0, i1, i1 + 1, i0, i1 + 1, i0 + 1);
      } else {
        idx.push(i0, i1 + 1, i1, i0, i0 + 1, i1 + 1);
      }
    }
  };
  addWall(rOut, true);
  addWall(rIn, false);
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** Builds a single open curved ribbon sheet so slicing produces an open chain (not a closed loop). */
function makeOpenSheetMesh(): ScanMeshData {
  const positions = new Float32Array([0, 0, 0, 0, 0, 10, 10, 5, 0, 10, 5, 10, 20, 0, 0, 20, 0, 10]);
  const indices = new Uint32Array([0, 2, 3, 0, 3, 1, 2, 4, 5, 2, 5, 3]);
  return { positions, indices };
}

describe('scanSlice (F3.1 transform-aware, arbitrary plane, open chains & linked sketch)', () => {
  it('slices a transformed hollow collar into 2 closed concentric loops (outer + inner bore)', () => {
    const mesh = makeHollowCollarMesh(15, 8, 20, 48);
    const cloud = buildPointCloudData(mesh.positions, undefined, undefined, mesh);
    const slice = computeSectionSlice(
      cloud,
      { plane: 'XY', offsetMm: 20, flip: false, simplifyTolMm: 0.05 },
      {
        positionMm: { x: 0, y: 0, z: 10 },
        rotationDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    );
    expect(slice.loops2D).toHaveLength(2);
    expect(slice.openChains2D ?? []).toHaveLength(0);
    const radii = slice.loops2D
      .map((l) => Math.hypot(l[0]?.x ?? 0, l[0]?.y ?? 0))
      .sort((a, b) => a - b);
    expect(Math.abs((radii[0] ?? 0) - 8)).toBeLessThan(0.1);
    expect(Math.abs((radii[1] ?? 0) - 15)).toBeLessThan(0.1);
  });

  it('preserves open chains when slicing an open surface sheet', () => {
    const mesh = makeOpenSheetMesh();
    const cloud = buildPointCloudData(mesh.positions, undefined, undefined, mesh);
    const slice = computeSectionSlice(cloud, {
      plane: 'XY',
      offsetMm: 5,
      flip: false,
      simplifyTolMm: 0.01,
    });
    expect(slice.loops2D).toHaveLength(0);
    expect(slice.openChains2D?.length).toBe(1);
    expect(slice.openChains2D?.[0]?.length).toBeGreaterThanOrEqual(3);
  });

  it('slices multiple visible scans and supports linked sketch creation and update', () => {
    const collar = makeHollowCollarMesh(15, 8, 20, 20);
    const sheet = makeOpenSheetMesh();
    const c1 = buildPointCloudData(collar.positions, undefined, undefined, collar);
    const c2 = buildPointCloudData(sheet.positions, undefined, undefined, sheet);

    const multi = computeMultiScanSectionSlice(
      [
        { scanId: 'scan-1', cloud: c1 },
        { scanId: 'scan-2', cloud: c2 },
      ],
      {
        plane: 'XY',
        offsetMm: 5,
        flip: false,
        sourceMode: 'picked-normal',
        customOriginMm: { x: 0, y: 0, z: 0 },
        customNormal: { x: 0, y: 0, z: 1 },
        includeAllVisibleScans: true,
      },
    );
    expect(multi.loops2D.length).toBe(2);
    expect(multi.openChains2D?.length).toBe(1);
    expect(multi.scanContours).toHaveLength(2);

    const store = createDocumentStore(createDocument({ name: 'LinkedSliceTest' }));
    let seq = 0;
    const nextId = () => `ls-${String(++seq)}`;
    const built = buildSliceSketchCommands(store.getDocument(), multi, nextId, 'Linked Slice', {
      scanId: 'scan-1',
    });
    store.dispatchBatch('Create linked slice', built.commands);
    const rec = store.getDocument().scanRe?.features?.find((f) => f.kind === 'scan-section-slice');
    expect(rec).toBeDefined();
    expect(rec?.params.sketchId).toBe(built.sketchId);

    const updatedSlice = computeSectionSlice(c1, { plane: 'XY', offsetMm: 12, flip: false });
    if (!rec) throw new Error('Expected linked slice feature record.');
    const updCmds = buildUpdateLinkedSliceSketchCommands(
      store.getDocument(),
      rec.id,
      'scan-1',
      built.planeId,
      built.sketchId,
      updatedSlice,
      nextId,
    );
    store.dispatchBatch('Update linked slice', updCmds);
    const plane = store.getDocument().nodes[built.planeId];
    expect(plane?.kind).toBe('plane');
    if (plane?.kind === 'plane') {
      expect(plane.originMm.z).toBeCloseTo(12, 4);
    }
  });
});
