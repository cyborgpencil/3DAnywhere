import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore } from '@3da/core';
import { buildSampleScanPly, parseScanBytes } from './scanParsers';
import { cropPointCloud } from './scanOps';
import { estimatePointNormals, reconstructSurface } from './scanReconstruct';
import { buildSliceSketchCommands, computeSectionSlice } from './scanSlice';
import { decodeScanBinary, encodeScanBinary } from './scanTypes';

describe('scanReconstruct, scanSlice, and scan binary codec', () => {
  it('estimates outward normals and reconstructs a non-empty Surface Nets mesh', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const cropped = cropPointCloud(sample.positions, sample.normals, sample.colors, {
      minX: -30,
      minY: -30,
      minZ: -5,
      maxX: 30,
      maxY: 30,
      maxZ: 35,
    }).cloud;

    const estNormals = estimatePointNormals(cropped.positions, cropped.boundsMm);
    expect(estNormals.length).toBe(cropped.positions.length);

    const recon = reconstructSurface(
      cropped.positions,
      cropped.normals,
      cropped.colors,
      cropped.boundsMm,
      { method: 'sdf', targetFaces: 2000, depth: 5 },
    );
    expect(recon.mesh).toBeDefined();
    expect((recon.mesh?.indices.length ?? 0) / 3).toBeGreaterThan(20);
  });

  it('extracts closed XY slice loops and creates an offset plane + sketch in one undo step', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const recon = reconstructSurface(
      sample.positions,
      sample.normals,
      sample.colors,
      sample.boundsMm,
      { method: 'sdf', targetFaces: 2000, depth: 5 },
    );
    const slice = computeSectionSlice(recon, { plane: 'XY', offsetMm: 15, flip: false });
    expect(slice.loops2D.length).toBeGreaterThanOrEqual(1);
    expect((slice.loops2D[0] ?? []).length).toBeGreaterThanOrEqual(3);

    const doc = createDocument({ name: 'SliceTest' });
    const store = createDocumentStore(doc);
    let seq = 0;
    const nextId = () => `slice-${String(++seq)}`;
    const { commands, sketchId } = buildSliceSketchCommands(store.getDocument(), slice, nextId);
    store.dispatchBatch('Slice scan to sketch', commands);

    const after = store.getDocument();
    expect(after.activeSketchId).toBe(sketchId);
    const sk = after.nodes[sketchId];
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      expect(Object.keys(sk.entities).length).toBeGreaterThanOrEqual(6);
    }

    store.undo();
    expect(store.getDocument().nodes[sketchId]).toBeUndefined();
  });

  it('round-trips point cloud + normals + colors + mesh through encodeScanBinary/decodeScanBinary', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const recon = reconstructSurface(
      sample.positions,
      sample.normals,
      sample.colors,
      sample.boundsMm,
      { method: 'sdf', targetFaces: 800, depth: 4 },
    );
    const encoded = encodeScanBinary(recon);
    const decoded = decodeScanBinary(encoded);
    expect(decoded.positions.length / 3).toBe(recon.pointCount);
    expect(decoded.positions[0]).toBeCloseTo(recon.positions[0] ?? 0, 5);
    expect(decoded.colors?.length).toBe(recon.colors?.length);
    expect(decoded.normals?.length).toBe(recon.normals?.length);
    expect(decoded.mesh?.indices.length).toBe(recon.mesh?.indices.length);
  });
});
