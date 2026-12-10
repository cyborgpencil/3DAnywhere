import { describe, expect, it } from 'vitest';
import { buildSampleScanPly, parseScanBytes } from './scanParsers';
import { cropPointCloud, removeOutliers } from './scanOps';

describe('scanOps', () => {
  it('crops point clouds to an axis-aligned box and reports trimmed count', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const cropped = cropPointCloud(sample.positions, sample.normals, sample.colors, {
      minX: -30,
      minY: -30,
      minZ: -5,
      maxX: 30,
      maxY: 30,
      maxZ: 35,
    });
    expect(cropped.trimmedCount).toBe(4);
    expect(cropped.cloud.pointCount).toBe(sample.pointCount - 4);
    expect(cropped.cloud.boundsMm.maxX).toBeLessThanOrEqual(24.01);
    expect(cropped.cloud.boundsMm.maxZ).toBeCloseTo(30, 3);
  });

  it('removes distant statistical outliers while preserving the main cylinder cluster', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const cleaned = removeOutliers(
      sample.positions,
      sample.normals,
      sample.colors,
      sample.boundsMm,
      2.0,
    );
    expect(cleaned.removedCount).toBeGreaterThanOrEqual(4);
    expect(cleaned.cloud.pointCount).toBeLessThanOrEqual(sample.pointCount - 4);
    expect(cleaned.cloud.boundsMm.maxX).toBeLessThan(40);
    expect(() =>
      cropPointCloud(sample.positions, sample.normals, sample.colors, {
        minX: 500,
        minY: 500,
        minZ: 500,
        maxX: 600,
        maxY: 600,
        maxZ: 600,
      }),
    ).toThrow(/zero points/i);
  });
});
