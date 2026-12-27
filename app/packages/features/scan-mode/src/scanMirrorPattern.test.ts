import { createDocument } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  buildCircularPatternMeshes,
  buildLinearPatternMeshes,
  buildScanCircularPatternCommands,
  buildScanLinearPatternCommands,
  buildScanMirrorCommands,
  collectMirrorPlaneChoices,
  collectPatternAxisChoices,
  mirrorMeshAcrossPlane,
} from './scanMirrorPattern';
import type { ScanMeshData } from './scanTypes';

function makeOffsetBox(): ScanMeshData {
  // 10x10x10 cube centered at (15, 0, 5)
  const positions = new Float32Array([
    10, -5, 0, 20, -5, 0, 20, 5, 0, 10, 5, 0, 10, -5, 10, 20, -5, 10, 20, 5, 10, 10, 5, 10,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { positions, indices };
}

describe('scanMirrorPattern (F5.9)', () => {
  it('mirrors a mesh across a plane with positive outward volume and reflected centroid', () => {
    const box = makeOffsetBox();
    const res = mirrorMeshAcrossPlane(box, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    expect(res.volumeMm3).toBeCloseTo(1000, 1);
    expect(res.centroidMm.x).toBeCloseTo(-15, 3);
    expect(res.centroidMm.y).toBeCloseTo(0, 3);
    expect(res.centroidMm.z).toBeCloseTo(5, 3);
  });

  it('builds linear and circular pattern mesh copies and ghost centroids', () => {
    const box = makeOffsetBox();
    const lin = buildLinearPatternMeshes(box, { x: 0, y: 1, z: 0 }, 4, 20);
    expect(lin.meshes).toHaveLength(3);
    expect(lin.ghostCentroidsMm[2]?.y).toBeCloseTo(60, 2);

    const circ = buildCircularPatternMeshes(
      box,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      4,
      360,
    );
    expect(circ.meshes).toHaveLength(3);
    expect(circ.ghostCentroidsMm[0]?.x).toBeCloseTo(0, 2);
    expect(circ.ghostCentroidsMm[0]?.y).toBeCloseTo(15, 2);
    expect(circ.ghostCentroidsMm[1]?.x).toBeCloseTo(-15, 2);
  });

  it('collects base planes/axes and emits native Parts Mirror/Pattern commands', () => {
    const doc = createDocument();
    expect(collectMirrorPlaneChoices(doc).length).toBeGreaterThanOrEqual(3);
    expect(collectPatternAxisChoices(doc).length).toBeGreaterThanOrEqual(3);
    let seq = 0;
    const nextId = () => `id_${String((seq += 1))}`;
    const mir = buildScanMirrorCommands(
      doc,
      {
        bodyFeatureId: 'ext_1',
        plane: { kind: 'base', plane: 'YZ' },
        result: 'new-body',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(mir.commands.some((c) => c.id === 'feature.add')).toBe(true);
    expect(mir.commands.some((c) => c.id === 'tree.addNode')).toBe(true);

    const lin = buildScanLinearPatternCommands(
      doc,
      {
        bodyFeatureId: 'ext_1',
        direction: { kind: 'base', axis: 'x' },
        count: 3,
        spacingMm: 25,
        result: 'new-bodies',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(lin.commands.filter((c) => c.id === 'tree.addNode')).toHaveLength(2);

    const circ = buildScanCircularPatternCommands(
      doc,
      {
        bodyFeatureId: 'ext_1',
        axis: { kind: 'base', axis: 'z' },
        count: 4,
        totalAngleDeg: 360,
        result: 'new-bodies',
        scanId: 'scan_1',
      },
      nextId,
    );
    expect(circ.commands.filter((c) => c.id === 'tree.addNode')).toHaveLength(3);
  });
});
