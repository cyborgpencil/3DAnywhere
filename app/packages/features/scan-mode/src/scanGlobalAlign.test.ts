import { describe, expect, it } from 'vitest';
import { buildPointCloudData } from './scanParsers';
import { buildGlobalAlignCommands, runGlobalMultiScanAlignment } from './scanGlobalAlign';

function makeBoxPatchCloud(offsetX = 0, offsetY = 0, offsetZ = 0) {
  const pos: number[] = [];
  const idx: number[] = [];
  const segs = 12;
  const r = 10;
  const h = 10;
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(r * Math.cos(a) + offsetX, r * Math.sin(a) + offsetY, offsetZ);
    pos.push(r * Math.cos(a) + offsetX, r * Math.sin(a) + offsetY, h + offsetZ);
  }
  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = ((i + 1) % segs) * 2;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  return buildPointCloudData(new Float32Array(pos), undefined, undefined, {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  });
}

const ID_T = {
  positionMm: { x: 0, y: 0, z: 0 },
  rotationDeg: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
};

describe('scanGlobalAlign (F2.4)', () => {
  it('aligns 3 overlapping scans keeping fixed anchor immutable and preserving scale', () => {
    const cloud = makeBoxPatchCloud();
    const entries = [
      { scanId: 's1', name: 'Scan A', cloud, transform: ID_T },
      {
        scanId: 's2',
        name: 'Scan B',
        cloud,
        transform: { ...ID_T, positionMm: { x: 1.5, y: -0.8, z: 0.4 } },
      },
      {
        scanId: 's3',
        name: 'Scan C',
        cloud,
        transform: { ...ID_T, positionMm: { x: -1.2, y: 1.0, z: -0.5 } },
      },
    ];
    const res = runGlobalMultiScanAlignment(entries, {
      fixedScanId: 's1',
      maxDistanceMm: 6,
      minOverlapPct: 20,
      maxOuterIterations: 4,
      icpIterationsPerPair: 8,
    });
    expect(res.transforms.s1).toEqual(ID_T);
    expect(res.pairwiseMatrix).toHaveLength(3);
    expect(res.activeEdgeCount).toBe(3);
    expect(res.finalMeanRmsMm).toBeLessThanOrEqual(res.initialMeanRmsMm + 0.05);
    expect(res.finalMeanRmsMm).toBeLessThan(0.8);
    expect(res.transforms.s2?.scale).toEqual({ x: 1, y: 1, z: 1 });

    let seq = 1;
    const cmds = buildGlobalAlignCommands(entries, res, () => `g-${String(seq++)}`);
    expect(cmds).toHaveLength(3); // 2 moved scans + 1 history record
  });

  it('prunes distant non-overlapping scan edges cleanly', () => {
    const c1 = makeBoxPatchCloud(0, 0, 0);
    const cFar = makeBoxPatchCloud(200, 0, 0);
    const res = runGlobalMultiScanAlignment(
      [
        { scanId: 's1', name: 'A', cloud: c1, transform: ID_T },
        {
          scanId: 's2',
          name: 'B',
          cloud: c1,
          transform: { ...ID_T, positionMm: { x: 0.5, y: 0, z: 0 } },
        },
        { scanId: 's3', name: 'Far', cloud: cFar, transform: ID_T },
      ],
      { fixedScanId: 's1', maxDistanceMm: 5, minOverlapPct: 20 },
    );
    expect(res.prunedEdgeCount).toBeGreaterThanOrEqual(2);
    expect(res.activeEdgeCount).toBe(1);
    expect(res.warning).toMatch(/Pruned/i);
  });
});
