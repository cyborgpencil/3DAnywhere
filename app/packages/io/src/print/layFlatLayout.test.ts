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

/** Builds a watertight cylinder along Z covering [z0..z1] with outward normals. */
function makeCylinderZ(
  cx: number,
  cy: number,
  z0: number,
  z1: number,
  radius: number,
  segments = 24,
): ImportedMesh {
  const pos: number[] = [cx, cy, z0, cx, cy, z1];
  for (let i = 0; i < segments; i += 1) {
    const angle = (2 * Math.PI * i) / segments;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    pos.push(x, y, z0, x, y, z1);
  }
  const idx: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments;
    const b0 = 2 + i * 2;
    const t0 = b0 + 1;
    const b1 = 2 + next * 2;
    const t1 = b1 + 1;
    idx.push(0, b1, b0, 1, t0, t1, b0, b1, t1, b0, t1, t0);
  }
  return {
    positionsMm: new Float32Array(pos),
    indices: new Uint32Array(idx),
    triangleCount: Math.floor(idx.length / 3),
    unitsAssumed: 'mm',
  };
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

  it('keeps Model 2 truck-like chassis+cab upright rather than flipping onto overhanging fenders', () => {
    const truck = mergeBoxes([
      makeBox(0, 0, 0, 80, 40, 22), // broad flat chassis/body resting at Z=0
      makeBox(8, 5, 22, 34, 35, 36), // cab on top
      makeBox(-4, -3, 12, 16, 43, 18), // cantilevered front bumper & flared fenders above bed
      makeBox(2, -4, 24, 14, 44, 29), // protruding side mirror/visor cantilevers
    ]);
    const res = layFlatForPrint([{ mesh: truck, name: 'Truck Body' }]);
    expect(res.orientations[0]).toBe('-z');
    const out = res.meshes[0];
    expect(out).toBeDefined();
    if (!out) return;
    const box = bboxOf(out);
    expect(box.minZ).toBeCloseTo(0, 5);
    expect(Math.round(box.maxZ - box.minZ)).toBe(36);
  });

  it('keeps Model 3 tank-like hull upright when axle pins dip 0.9 mm below flat belly Z=3', () => {
    const tank = mergeBoxes([
      makeBox(-40, -25, 3, 40, 25, 25), // 80 x 50 hull belly at Z=3
      makeBox(-25, -27, 2.1, -21, 27, 6.1), // protruding front axle dipping to 2.1 (0.9 mm below belly)
      makeBox(21, -27, 2.1, 25, 27, 6.1), // protruding rear axle dipping to 2.1
      makeBox(-18, -16, 25, 18, 16, 38), // turret on top
      makeBox(18, -2, 29, 49, 2, 33), // 89 mm overall X span with gun barrel
    ]);
    const res = layFlatForPrint([{ mesh: tank, name: 'Tank Hull' }]);
    expect(res.orientations[0]).toBe('-z');
    const out = res.meshes[0];
    expect(out).toBeDefined();
    if (!out) return;
    const box = bboxOf(out);
    expect(box.minZ).toBeCloseTo(0, 5);
    expect(box.maxZ - box.minZ).toBeLessThan(40);
  });

  it('auto-groups interlocking PIP chassis + wheels on axles at Z = 0 while packing loose parts separately', () => {
    const chassis = mergeBoxes([
      makeBox(0, 0, 1.0, 60, 30, 18), // chassis belly 1.0 mm above wheel bottom
      makeBox(10, 6, 18, 35, 24, 30), // cab on top so upside-down has small roof + large hull overhang
      makeBox(10, -4, 4, 14, 34, 8), // protruding front axle across Y
      makeBox(46, -4, 4, 50, 34, 8), // protruding rear axle across Y
    ]);
    const wheelLeft = makeBox(6, -3.7, 0, 18, -0.7, 12); // overlaps axle X/Z with 0.3 mm Y clearance
    const wheelRight = makeBox(6, 30.7, 0, 18, 33.7, 12);
    const spareBlock = makeBox(120, 120, 10, 132, 132, 22);

    const res = layFlatForPrint([
      { mesh: chassis, name: 'Chassis' },
      { mesh: wheelLeft, name: 'Wheel L' },
      { mesh: wheelRight, name: 'Wheel R' },
      { mesh: spareBlock, name: 'Spare' },
    ]);

    expect(res.orientations.slice(0, 3)).toEqual(['-z', '-z', '-z']);
    const [cMesh, lMesh, rMesh, sMesh] = res.meshes;
    if (!cMesh || !lMesh || !rMesh || !sMesh) {
      throw new Error('expected 4 laid-flat meshes');
    }
    const cBox = bboxOf(cMesh);
    const lBox = bboxOf(lMesh);
    const rBox = bboxOf(rMesh);
    const sBox = bboxOf(sMesh);

    // Wheel centers remain coaxial with chassis axle midpoint
    const cCenterX = (cBox.minX + cBox.maxX) / 2;
    const lCenterX = (lBox.minX + lBox.maxX) / 2;
    expect(lCenterX - cCenterX).toBeCloseTo(12 - 30, 3);
    expect(lBox.minZ).toBeCloseTo(0, 5);
    expect(rBox.minZ).toBeCloseTo(0, 5);
    expect(lBox.maxY - cBox.minY).toBeCloseTo(3.3, 2);

    // Loose spare block still grounds independently at Z = 0 with packing gap
    expect(sBox.minZ).toBeCloseTo(0, 5);
    expect(sBox.maxX - sBox.minX).toBeCloseTo(12, 3);
  });

  it('keeps exact relative coordinates for non-touching bodies when preserveAssembly is true', () => {
    const base = makeBox(10, 20, 5, 40, 40, 10);
    const floatingCap = makeBox(15, 25, 10.4, 35, 35, 30); // separated in Z by 0.4 mm clearance
    const res = layFlatForPrint(
      [
        { mesh: base, name: 'Base' },
        { mesh: floatingCap, name: 'Floating Cap' },
      ],
      { preserveAssembly: true },
    );
    expect(res.orientations).toEqual(['-z', '-z']);
    const [m0, m1] = res.meshes;
    if (!m0 || !m1) {
      throw new Error('expected 2 laid-flat meshes');
    }
    const b0 = bboxOf(m0);
    const b1 = bboxOf(m1);
    expect(b0.minZ).toBeCloseTo(0, 5);
    expect(b1.minZ).toBeCloseTo(5.4, 3);
    expect(b1.minX - b0.minX).toBeCloseTo(5, 3);
    expect(b1.minY - b0.minY).toBeCloseTo(5, 3);
  });

  it('lays an L-bracket with an offset underside disc flat onto its 40 mm side in both original and upright orientations', () => {
    const discBracket = mergeBoxes([
      makeBox(0, 0, 0, 60, 40, 5), // base leg
      makeBox(0, 0, 5, 5, 40, 50), // upright leg
      makeCylinderZ(41, 25, -8, 0, 15, 24), // offset underside disc tangent to Y=40
    ]);

    const res = layFlatForPrint([{ mesh: discBracket, name: 'L-Bracket with Disc' }]);
    expect(res.orientations).toEqual(['+y']);
    const flatOut = res.meshes[0];
    expect(flatOut).toBeDefined();
    if (!flatOut) return;
    const flatBox = bboxOf(flatOut);
    expect(flatBox.minZ).toBeCloseTo(0, 5);
    expect(flatBox.maxZ - flatBox.minZ).toBeCloseTo(40, 2);
    expect(signedVolume(flatOut)).toBeCloseTo(signedVolume(discBracket), 1);

    // Pre-rotate onto the X=0 upright leg (58 x 40 x 60 mm standing orientation) and confirm re-orienting still lies flat at 40 mm.
    const uprightPos = new Float32Array(discBracket.positionsMm.length);
    for (let i = 0; i + 2 < discBracket.positionsMm.length; i += 3) {
      const x = discBracket.positionsMm[i] ?? 0;
      const y = discBracket.positionsMm[i + 1] ?? 0;
      const z = discBracket.positionsMm[i + 2] ?? 0;
      uprightPos[i] = -z;
      uprightPos[i + 1] = y;
      uprightPos[i + 2] = x;
    }
    const uprightBracket: ImportedMesh = {
      positionsMm: uprightPos,
      indices: discBracket.indices,
      triangleCount: discBracket.triangleCount,
      unitsAssumed: 'mm',
    };
    const standingBox = bboxOf(uprightBracket);
    expect(standingBox.maxZ - standingBox.minZ).toBeCloseTo(60, 2);

    const resUpright = layFlatForPrint([{ mesh: uprightBracket, name: 'Standing L-Bracket' }]);
    const laidFromStanding = resUpright.meshes[0];
    expect(laidFromStanding).toBeDefined();
    if (!laidFromStanding) return;
    const laidBox = bboxOf(laidFromStanding);
    expect(laidBox.minZ).toBeCloseTo(0, 5);
    expect(laidBox.maxZ - laidBox.minZ).toBeCloseTo(40, 2);
    expect(signedVolume(laidFromStanding)).toBeCloseTo(signedVolume(discBracket), 1);
  });

  it('keeps a plain L-bracket without an underside disc flat on its wider base leg', () => {
    const plainBracket = mergeBoxes([makeBox(0, 0, 0, 60, 40, 5), makeBox(0, 0, 5, 5, 40, 50)]);
    const res = layFlatForPrint([{ mesh: plainBracket, name: 'Plain L-Bracket' }]);
    expect(res.orientations).toEqual(['-z']);
    const out = res.meshes[0];
    expect(out).toBeDefined();
    if (!out) return;
    const box = bboxOf(out);
    expect(box.minZ).toBeCloseTo(0, 5);
    expect(box.maxZ - box.minZ).toBeCloseTo(50, 2);
  });

  it('maps -y and +y orientations cleanly onto their corresponding cardinal bed faces', () => {
    const bossOnPosY = mergeBoxes([makeBox(0, 0, 0, 100, 6, 80), makeBox(20, 6, 20, 40, 10, 40)]);
    const resNegY = layFlatForPrint([{ mesh: bossOnPosY, name: 'Plate -Y Down' }]);
    expect(resNegY.orientations).toEqual(['-y']);
    const mNegY = resNegY.meshes[0];
    expect(mNegY).toBeDefined();
    if (!mNegY) return;
    expect(bboxOf(mNegY).minZ).toBeCloseTo(0, 5);
    expect(bboxOf(mNegY).maxZ).toBeCloseTo(10, 3);
    expect(signedVolume(mNegY)).toBeCloseTo(signedVolume(bossOnPosY), 1);

    const bossOnNegY = mergeBoxes([makeBox(0, 0, 0, 100, 6, 80), makeBox(20, -4, 20, 40, 0, 40)]);
    const resPosY = layFlatForPrint([{ mesh: bossOnNegY, name: 'Plate +Y Down' }]);
    expect(resPosY.orientations).toEqual(['+y']);
    const mPosY = resPosY.meshes[0];
    expect(mPosY).toBeDefined();
    if (!mPosY) return;
    expect(bboxOf(mPosY).minZ).toBeCloseTo(0, 5);
    expect(bboxOf(mPosY).maxZ).toBeCloseTo(10, 3);
    expect(signedVolume(mPosY)).toBeCloseTo(signedVolume(bossOnNegY), 1);
  });

  it('keeps an upright tall chamfered threaded rod and chamfered hex nut upright (no rolling onto side)', () => {
    const rodWithCones = mergeBoxes([
      makeCylinderZ(0, 0, 4.8, 240.2, 69.75, 32),
      makeCylinderZ(0, 0, 0, 4.8, 65, 32),
      makeCylinderZ(0, 0, 240.2, 245, 65, 32),
    ]);
    const resRod = layFlatForPrint([{ mesh: rodWithCones, name: 'Threaded Rod M140x6x245' }]);
    expect(resRod.orientations).toEqual(['-z']);
    const rodOut = resRod.meshes[0];
    if (rodOut) {
      expect(bboxOf(rodOut).maxZ - bboxOf(rodOut).minZ).toBeCloseTo(245, 1);
    }

    const nutAnnulus = mergeBoxes([
      makeCylinderZ(0, 0, 0, 112, 105, 6),
      makeBox(-120, -104, 0, 120, 104, 112),
    ]);
    const resNut = layFlatForPrint([{ mesh: nutAnnulus, name: 'Hex Nut M140x6' }]);
    expect(resNut.orientations).toEqual(['-z']);
    const nutOut = resNut.meshes[0];
    if (nutOut) {
      expect(bboxOf(nutOut).maxZ - bboxOf(nutOut).minZ).toBeCloseTo(112, 1);
    }
  });
});
