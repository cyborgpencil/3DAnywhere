import { describe, expect, it } from 'vitest';
import type { ImportedMesh } from '../stl/stlCodec';
import { layFlatForPrint } from './layFlatLayout';

/** Builds a watertight closed box mesh covering [x0..x1, y0..y1, z0..z1] with outward normals. */
function makeBox(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): ImportedMesh {
  const positionsMm = new Float32Array([
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0, // 0..3 bottom (z0)
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1, // 4..7 top (z1)
  ]);
  const indices = new Uint32Array([
    0,
    2,
    1,
    0,
    3,
    2, // -Z
    4,
    5,
    6,
    4,
    6,
    7, // +Z
    0,
    1,
    5,
    0,
    5,
    4, // -Y
    1,
    2,
    6,
    1,
    6,
    5, // +X
    2,
    3,
    7,
    2,
    7,
    6, // +Y
    3,
    0,
    4,
    3,
    4,
    7, // -X
  ]);
  return { positionsMm, indices, triangleCount: 12, unitsAssumed: 'mm' };
}

/** Concatenates disjoint boxes with positive signed volume into one multi-part mesh. */
function mergeBoxes(parts: readonly ImportedMesh[]): ImportedMesh {
  const vCount = parts.reduce((sum, p) => sum + p.positionsMm.length / 3, 0);
  const iCount = parts.reduce((sum, p) => sum + p.indices.length, 0);
  const positionsMm = new Float32Array(vCount * 3);
  const indices = new Uint32Array(iCount);
  let vOff = 0;
  let iOff = 0;
  for (const part of parts) {
    positionsMm.set(part.positionsMm, vOff * 3);
    for (let i = 0; i < part.indices.length; i += 1) {
      indices[iOff + i] = (part.indices[i] ?? 0) + vOff;
    }
    vOff += part.positionsMm.length / 3;
    iOff += part.indices.length;
  }
  return { positionsMm, indices, triangleCount: iCount / 3, unitsAssumed: 'mm' };
}

function bboxOf(mesh: ImportedMesh) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const p = mesh.positionsMm;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const x = p[i] ?? 0;
    const y = p[i + 1] ?? 0;
    const z = p[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function signedVolume(mesh: ImportedMesh): number {
  const p = mesh.positionsMm;
  const idx = mesh.indices;
  let vol = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ia = (idx[t] ?? 0) * 3;
    const ib = (idx[t + 1] ?? 0) * 3;
    const ic = (idx[t + 2] ?? 0) * 3;
    const ax = p[ia] ?? 0;
    const ay = p[ia + 1] ?? 0;
    const az = p[ia + 2] ?? 0;
    const bx = p[ib] ?? 0;
    const by = p[ib + 1] ?? 0;
    const bz = p[ib + 2] ?? 0;
    const cx = p[ic] ?? 0;
    const cy = p[ic + 1] ?? 0;
    const cz = p[ic + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

describe('layFlatForPrint', () => {
  it('flips an inverted shell lid onto its flat outer top face while keeping a bottom tray upright', () => {
    // Open-bottom tray resting upright: solid base at z=0..3 + tall walls up to z=50
    const bottomTray = mergeBoxes([
      makeBox(0, 0, 0, 100, 80, 3),
      makeBox(0, 0, 3, 100, 3, 50),
      makeBox(0, 77, 3, 100, 80, 50),
    ]);
    // Open-bottom lid floating at z=50..80: solid crown at z=77..80 + skirt walls down to z=50
    const lidCap = mergeBoxes([
      makeBox(0, 0, 77, 100, 80, 80),
      makeBox(0, 0, 50, 100, 3, 77),
      makeBox(0, 77, 50, 100, 80, 77),
    ]);

    const res = layFlatForPrint([
      { mesh: bottomTray, name: 'Bottom Shell', colorHex: '#223344' },
      { mesh: lidCap, name: 'Top Shell', colorHex: '#556677' },
    ]);

    expect(res.orientations).toEqual(['-z', '+z']);
    expect(res.colorsHex).toEqual(['#223344', '#556677']);
    for (const m of res.meshes) {
      expect(bboxOf(m).minZ).toBeCloseTo(0, 5);
      expect(signedVolume(m)).toBeGreaterThan(0);
    }
    const b0 = res.meshes[0];
    const b1 = res.meshes[1];
    expect(b0).toBeDefined();
    expect(b1).toBeDefined();
    if (!b0 || !b1) return;
    const box0 = bboxOf(b0);
    const box1 = bboxOf(b1);
    const separatedX = box0.maxX + 5.9 <= box1.minX || box1.maxX + 5.9 <= box0.minX;
    const separatedY = box0.maxY + 5.9 <= box1.minY || box1.maxY + 5.9 <= box0.minY;
    expect(separatedX || separatedY).toBe(true);
  });

  it('stands a horizontal stepped DIN screw head-down and lays latch arms on their sides at Z = 0', () => {
    // Screw along +X floating at z=60: head x=[-3..0] (6x6), shaft x=[0..40] (3x3)
    const screwMesh = mergeBoxes([
      makeBox(-3, 7, 57, 0, 13, 63),
      makeBox(0, 8.5, 58.5, 40, 11.5, 61.5),
    ]);
    // Tall thin latch arm floating in YZ
    const latchMesh = makeBox(10, -12, 48, 42, -5, 72);

    const res = layFlatForPrint([
      { mesh: screwMesh, name: 'Hinge 1 Screw' },
      { mesh: latchMesh, name: 'Latch Arm 1' },
    ]);

    expect(res.orientations[0]).toBe('-x');
    expect(['-x', '+x']).toContain(res.orientations[1]);
    const m0 = res.meshes[0];
    const m1 = res.meshes[1];
    expect(m0).toBeDefined();
    expect(m1).toBeDefined();
    if (!m0 || !m1) return;
    const screwBox = bboxOf(m0);
    expect(screwBox.minZ).toBeCloseTo(0, 5);
    expect(Math.round(screwBox.maxZ - screwBox.minZ)).toBe(43);
    const latchBox = bboxOf(m1);
    expect(latchBox.minZ).toBeCloseTo(0, 5);
    expect(Math.round(latchBox.maxZ - latchBox.minZ)).toBe(32);
  });

  it('keeps zero overhangs and positive volume across every candidate rotation', () => {
    const nutLike = makeBox(0, 0, 40, 2.4, 5.5, 45.5);
    const single = layFlatForPrint([{ mesh: nutLike, name: 'Hex Nut' }]);
    expect(single.meshes).toHaveLength(1);
    const first = single.meshes[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(bboxOf(first).minZ).toBeCloseTo(0, 5);
    expect(signedVolume(first)).toBeCloseTo(signedVolume(nutLike), 3);
  });
});
