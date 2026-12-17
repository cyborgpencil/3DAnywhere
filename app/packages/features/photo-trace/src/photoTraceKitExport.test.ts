import { describe, expect, it } from 'vitest';
import { BUILT_IN_CALIBRATION_KITS, normalizeCalibrationKit } from './photoTraceCalibrationKits';
import { buildCalibrationKitStl, buildCalibrationKitSvg } from './photoTraceKitExport';

function parseStlVertices(stl: Uint8Array) {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const triCount = view.getUint32(80, true);
  expect(stl.byteLength).toBe(84 + triCount * 50);

  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  const edgeCounts = new Map<string, number>();
  const keyPt = (x: number, y: number, z: number) =>
    `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;

  for (let i = 0; i < triCount; i += 1) {
    const off = 84 + i * 50;
    const pts: string[] = [];
    for (let k = 0; k < 3; k += 1) {
      const x = view.getFloat32(off + 12 + k * 12, true);
      const y = view.getFloat32(off + 16 + k * 12, true);
      const z = view.getFloat32(off + 20 + k * 12, true);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      pts.push(keyPt(x, y, z));
    }
    for (let k = 0; k < 3; k += 1) {
      const a = pts[k] ?? '';
      const b = pts[(k + 1) % 3] ?? '';
      const edgeKey = a < b ? `${a}|${b}` : `${b}|${a}`;
      edgeCounts.set(edgeKey, (edgeCounts.get(edgeKey) ?? 0) + 1);
    }
  }
  const openOrNonManifold = [...edgeCounts.values()].filter((c) => c % 2 !== 0).length;
  return { triCount, minZ, maxX, maxY, maxZ, openOrNonManifold };
}

describe('photoTraceKitExport', () => {
  it('generates 1:1 mm printable SVG sheets for scale-bar, corner-tiles, and multi-shot grids', () => {
    for (const kit of BUILT_IN_CALIBRATION_KITS) {
      const out = buildCalibrationKitSvg(kit);
      expect(out.filename).toMatch(/\.svg$/);
      expect(out.svg).toContain(
        `width="${String(kit.kind === 'scale-bar' ? kit.barLengthMm : kit.widthMm)}mm"`,
      );
      expect(out.svg).toContain('kit-marker-0');
      expect(out.svg).toContain('Verify 100%');
    }
  });

  it('exports watertight lay-flat (Z=0) binary STL meshes with exact caliper length and zero open edges', () => {
    const caliperKit = normalizeCalibrationKit({
      name: '150.12mm Caliper Bar',
      kind: 'scale-bar',
      barLengthMm: 150.12,
      barWidthMm: 28,
      barThicknessMm: 4,
      markerSizeMm: 20,
    });
    const barOut = buildCalibrationKitStl(caliperKit);
    expect(barOut.filename).toContain('layflat.stl');
    const barMesh = parseStlVertices(barOut.stl);
    expect(barMesh.minZ).toBeCloseTo(0, 4);
    expect(barMesh.maxZ).toBeCloseTo(4.6, 2);
    expect(barMesh.maxX).toBeCloseTo(150.12, 2);
    expect(barMesh.openOrNonManifold).toBe(0);

    const tilesKit = BUILT_IN_CALIBRATION_KITS.find((k) => k.kind === 'corner-tiles');
    if (!tilesKit) throw new Error('missing corner-tiles kit');
    const tilesOut = buildCalibrationKitStl(tilesKit);
    const tilesMesh = parseStlVertices(tilesOut.stl);
    expect(tilesMesh.minZ).toBeCloseTo(0, 4);
    expect(tilesMesh.maxZ).toBeCloseTo(3.4, 2);
    expect(tilesMesh.openOrNonManifold).toBe(0);
  });
});
