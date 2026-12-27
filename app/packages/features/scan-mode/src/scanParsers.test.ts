import { describe, expect, it } from 'vitest';
import {
  buildPointCloudData,
  buildSampleScanPly,
  computeScanBounds,
  parseScanBytes,
} from './scanParsers';

function encodeAscii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('scanParsers', () => {
  it('parses ASCII PLY with normals and colors in inches -> mm and strips NaN rows', () => {
    const ply = [
      'ply',
      'format ascii 1.0',
      'comment unit test',
      'element vertex 3',
      'property float x',
      'property float y',
      'property float z',
      'property float nx',
      'property float ny',
      'property float nz',
      'property uchar red',
      'property uchar green',
      'property uchar blue',
      'end_header',
      '1 0 0 0 0 1 10 20 30',
      'NaN 1 2 0 0 1 0 0 0',
      '2 1 0.5 1 0 0 255 128 64',
    ].join('\n');

    const res = parseScanBytes('part.ply', encodeAscii(ply), 'in');
    expect(res.format).toBe('ply');
    expect(res.sourceUnits).toBe('in');
    expect(res.cloud.pointCount).toBe(2);
    expect(res.cloud.positions[0]).toBeCloseTo(25.4, 3);
    expect(res.cloud.positions[3]).toBeCloseTo(50.8, 3);
    expect(res.cloud.colors?.[0]).toBe(10);
    expect(res.cloud.colors?.[5]).toBe(64);
    expect(res.cloud.boundsMm.minX).toBeCloseTo(25.4, 3);
    expect(res.cloud.boundsMm.maxX).toBeCloseTo(50.8, 3);
  });

  it('parses binary little-endian and big-endian PLY files accurately', () => {
    const headerLe =
      'ply\nformat binary_little_endian 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n';
    const headerLeBytes = encodeAscii(headerLe);
    const bufLe = new Uint8Array(headerLeBytes.length + 2 * 15);
    bufLe.set(headerLeBytes, 0);
    const dvLe = new DataView(bufLe.buffer, headerLeBytes.length);
    dvLe.setFloat32(0, 1, true);
    dvLe.setFloat32(4, 2, true);
    dvLe.setFloat32(8, 3, true);
    dvLe.setUint8(12, 200);
    dvLe.setUint8(13, 100);
    dvLe.setUint8(14, 50);
    dvLe.setFloat32(15, 4, true);
    dvLe.setFloat32(19, 5, true);
    dvLe.setFloat32(23, 6, true);
    dvLe.setUint8(27, 10);
    dvLe.setUint8(28, 20);
    dvLe.setUint8(29, 30);

    const parsedLe = parseScanBytes('bin-le.ply', bufLe, 'cm');
    expect(parsedLe.cloud.pointCount).toBe(2);
    expect(parsedLe.cloud.positions[0]).toBeCloseTo(10, 4);
    expect(parsedLe.cloud.positions[4]).toBeCloseTo(50, 4);
    expect(parsedLe.cloud.colors?.[0]).toBe(200);

    const headerBe =
      'ply\nformat binary_big_endian 1.0\nelement vertex 1\nproperty double x\nproperty double y\nproperty double z\nend_header\n';
    const headerBeBytes = encodeAscii(headerBe);
    const bufBe = new Uint8Array(headerBeBytes.length + 24);
    bufBe.set(headerBeBytes, 0);
    const dvBe = new DataView(bufBe.buffer, headerBeBytes.length);
    dvBe.setFloat64(0, 0.5, false);
    dvBe.setFloat64(8, 1.25, false);
    dvBe.setFloat64(16, -2.0, false);

    const parsedBe = parseScanBytes('bin-be.ply', bufBe, 'm');
    expect(parsedBe.cloud.pointCount).toBe(1);
    expect(parsedBe.cloud.positions[0]).toBeCloseTo(500, 3);
    expect(parsedBe.cloud.positions[1]).toBeCloseTo(1250, 3);
    expect(parsedBe.cloud.positions[2]).toBeCloseTo(-2000, 3);
  });

  it('parses OBJ vertices + quad faces and XYZ/CSV clouds', () => {
    const obj = [
      '# cube quad',
      'v 0 0 0 1 0 0',
      'v 10 0 0 0 1 0',
      'v 10 10 0 0 0 1',
      'v 0 10 0 1 1 1',
      'f 1 2 3 4',
    ].join('\n');
    const objRes = parseScanBytes('quad.obj', encodeAscii(obj), 'mm');
    expect(objRes.format).toBe('obj');
    expect(objRes.cloud.pointCount).toBe(4);
    expect(objRes.cloud.mesh?.indices).toEqual(new Uint32Array([0, 1, 2, 0, 2, 3]));
    expect(objRes.cloud.colors?.[0]).toBe(255);

    const xyz = ['0,0,0,10,20,30', '10;0;5;40;50;60', '# skip', 'bad row'].join('\n');
    const xyzRes = parseScanBytes('cloud.csv', encodeAscii(xyz), 'mm');
    expect(xyzRes.format).toBe('xyz');
    expect(xyzRes.cloud.pointCount).toBe(2);
    expect(xyzRes.cloud.boundsMm.maxZ).toBeCloseTo(5, 4);
  });

  it('generates deterministic sample PLY and rejects malformed or oversized inputs', () => {
    const sample = parseScanBytes('sample-scan.ply', buildSampleScanPly(), 'mm');
    expect(sample.cloud.pointCount).toBe(300);
    expect(sample.cloud.boundsMm.maxZ).toBeCloseTo(65, 3);

    expect(() => parseScanBytes('bad.ply', encodeAscii('not a ply\nend_header\n'))).toThrow(
      /Invalid PLY/i,
    );
    expect(() =>
      parseScanBytes(
        'huge.ply',
        encodeAscii(
          'ply\nformat ascii 1.0\nelement vertex 25000000\nproperty float x\nproperty float y\nproperty float z\nend_header\n',
        ),
      ),
    ).toThrow(/limit/i);
    expect(() => parseScanBytes('model.unknown', encodeAscii('hello'))).toThrow(/Unsupported/i);
    expect(computeScanBounds(new Float32Array(0))).toEqual({
      minX: 0,
      minY: 0,
      minZ: 0,
      maxX: 0,
      maxY: 0,
      maxZ: 0,
    });
    const built = buildPointCloudData(new Float32Array([0, 0, 0, 1, 2, 3]));
    expect(built.displayedPositions.length / 3).toBe(2);
  });
});
