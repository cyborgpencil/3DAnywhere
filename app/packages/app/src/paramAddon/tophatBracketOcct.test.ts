import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import {
  layFlatForPrint,
  meshFromTessellation,
  parseStl,
  parseThreeMf,
  writeBinaryStl,
  writeThreeMf,
} from '@3da/io';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  TOPHAT_BRACKET_DEFINITION,
  buildParametricPlan,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function badEdgeCount(positions: Float32Array, indices: Uint32Array, weld: boolean): number {
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  if (weld) {
    const map = new Map<string, number>();
    let next = 0;
    for (let i = 0; i < remap.length; i += 1) {
      const key = [0, 1, 2]
        .map((k) => String(Math.round((positions[i * 3 + k] ?? 0) * 1e3)))
        .join(',');
      let id = map.get(key);
      if (id === undefined) {
        id = next;
        next += 1;
        map.set(key, id);
      }
      remap[i] = id;
    }
  } else {
    for (let i = 0; i < remap.length; i += 1) remap[i] = i;
  }
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) =>
      weld ? (remap[indices[t + k] ?? 0] ?? 0) : (indices[t + k] ?? 0),
    );
    for (const [u, v] of [
      [ids[0] ?? 0, ids[1] ?? 0],
      [ids[1] ?? 0, ids[2] ?? 0],
      [ids[2] ?? 0, ids[0] ?? 0],
    ] as const) {
      const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const c of edges.values()) if (c !== 2) bad += 1;
  return bad;
}

function bounds(p: Float32Array) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < p.length; i += 3) {
    minX = Math.min(minX, p[i] ?? 0);
    maxX = Math.max(maxX, p[i] ?? 0);
    minY = Math.min(minY, p[i + 1] ?? 0);
    maxY = Math.max(maxY, p[i + 1] ?? 0);
    minZ = Math.min(minZ, p[i + 2] ?? 0);
    maxZ = Math.max(maxZ, p[i + 2] ?? 0);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/** Smallest radius of any vertex within a z band (detects a closed bore floor). */
function minRadiusInBand(p: Float32Array, z0: number, z1: number): number {
  let m = Infinity;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const z = p[i + 2] ?? 0;
    if (z >= z0 && z <= z1) m = Math.min(m, Math.hypot(p[i] ?? 0, p[i + 1] ?? 0));
  }
  return m;
}

type Overrides = Record<string, number | string | boolean>;

async function rebuild(overrides: Overrides) {
  const doc = createDocument({ name: 'OcctTophatBracketTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(TOPHAT_BRACKET_DEFINITION, overrides, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid tophat plan: ${built.errors.join('; ')}`);
  }
  store.dispatch(applyParametricObjectCommand(built.input));
  const nextDoc = store.getDocument();
  const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
  const input = prepareKernelInput(nextDoc, comp?.features ?? [], null);
  setOC(await initOpenCascade());
  const session = createSolidSession();
  try {
    const res = runRebuild(session, {
      features: input.features,
      profiles: input.profiles,
      planes: input.planes,
      axes: input.axes,
      points: input.points,
    });
    const first = res.shapes[0];
    const mesh = first?.handleId
      ? tessellateStoredShape(session, first.handleId, 'standard')
      : null;
    return { res, mesh, volume: first?.volumeMm3 ?? 0 };
  } finally {
    disposeSolidSession(session);
  }
}

async function expectWatertight(overrides: Overrides, label: string) {
  const out = await rebuild(overrides);
  expect(out.res.status, `${label}: ${out.res.error?.message ?? ''}`).toBe('ok');
  expect(out.res.shapes, label).toHaveLength(1);
  expect(out.mesh, label).not.toBeNull();
  if (!out.mesh) throw new Error('no mesh');
  expect(badEdgeCount(out.mesh.positionsMm, out.mesh.indices, true), `${label} welded`).toBe(0);
  return { ...out, mesh: out.mesh };
}

describe('Tophat Bracket real OCCT watertight solids & export', () => {
  it('builds the default 1-1/2in NPT flange upright, open bore, 0 bad edges, and exports STL/3MF', async () => {
    const { mesh, volume } = await expectWatertight({}, 'default');
    const b = bounds(mesh.positionsMm);
    expect(b.maxX - b.minX).toBeCloseTo(114.3, 0);
    expect(b.maxY - b.minY).toBeCloseTo(114.3, 0);
    expect(b.minZ).toBeCloseTo(0, 1);
    expect(b.maxZ).toBeCloseTo(30, 1);
    expect(minRadiusInBand(mesh.positionsMm, -0.01, 0.01)).toBeGreaterThan(20);
    expect(volume).toBeGreaterThan(90_000);
    expect(volume).toBeLessThan(140_000);

    const imported = meshFromTessellation(mesh.positionsMm, mesh.indices);
    const laid = layFlatForPrint([{ mesh: imported, name: 'tophat-bracket' }]);
    const first = laid.meshes[0];
    expect(first).toBeDefined();
    if (!first) return;
    const lb = bounds(first.positionsMm);
    expect(lb.minZ).toBeCloseTo(0, 2);
    expect(lb.maxZ).toBeCloseTo(30, 1);
    const stl = parseStl(writeBinaryStl(laid.meshes, 'tophat-bracket'));
    expect(stl.triangleCount).toBe(imported.triangleCount);
    const mf = parseThreeMf(writeThreeMf(laid.meshes, 'tophat-bracket'));
    expect(mf.triangleCount).toBe(imported.triangleCount);
    expect(badEdgeCount(new Float32Array(0), mf.indices, false)).toBe(0);
  }, 240_000);

  it('removes volume for Z holes, side holes and the helical bore thread', async () => {
    const solid = await expectWatertight(
      { bottomHoleType: 'none', topSideHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
      'plain',
    );
    const zHoles = await expectWatertight(
      { bottomHoleType: 'through', topSideHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
      'z through',
    );
    const zVol = solid.volume - zHoles.volume;
    // 4 x pi/4 x 8^2 x 12 = 2413 mm3
    expect(zVol).toBeGreaterThan(2300);
    expect(zVol).toBeLessThan(2500);
    const side = await expectWatertight(
      { bottomHoleType: 'none', topSideHoleType: 'through', boreMode: 'smooth', boreDiameter: 45 },
      'side through',
    );
    expect(solid.volume - side.volume).toBeGreaterThan(300);
    expect(solid.volume - side.volume).toBeLessThan(700);
    const threaded = await expectWatertight(
      { bottomHoleType: 'none', topSideHoleType: 'none' },
      'bore thread',
    );
    expect(threaded.volume).toBeLessThan(solid.volume);
  }, 360_000);

  it.each([
    ['countersunk', { bottomHoleType: 'countersunk' }],
    ['counterbore', { bottomHoleType: 'counterbore' }],
    ['slotted', { bottomHoleType: 'slotted' }],
    ['keyhole', { bottomHoleType: 'keyhole', bottomCboreDia: 14 }],
  ])(
    'Z-hole type %s stays watertight with a smooth bore',
    async (_n, o) => {
      const plain = await expectWatertight(
        { bottomHoleType: 'none', topSideHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
        'plain',
      );
      const out = await expectWatertight(
        { ...o, topSideHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
        `z ${_n}`,
      );
      expect(out.volume).toBeLessThan(plain.volume - 500);
    },
    240_000,
  );

  it.each([
    ['countersunk', { topSideHoleType: 'countersunk' }],
    ['counterbore', { topSideHoleType: 'counterbore' }],
    ['slotted', { topSideHoleType: 'slotted' }],
    ['threaded', { topSideHoleType: 'threaded', topSideThread: 'M6' }],
  ])(
    'side-hole type %s stays watertight with a smooth bore',
    async (_n, o) => {
      const plain = await expectWatertight(
        { bottomHoleType: 'none', topSideHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
        'plain',
      );
      const out = await expectWatertight(
        { ...o, bottomHoleType: 'none', boreMode: 'smooth', boreDiameter: 45 },
        `side ${_n}`,
      );
      expect(out.volume).toBeLessThan(plain.volume - 100);
    },
    240_000,
  );

  it('builds square, rounded-square, blind and Metric/UNC bore variants watertight', async () => {
    const sq = await expectWatertight({ bottomShape: 'square' }, 'square');
    const sb = bounds(sq.mesh.positionsMm);
    expect(sb.maxX - sb.minX).toBeCloseTo(114.3, 0);
    await expectWatertight({ bottomShape: 'rounded-square' }, 'rounded square');
    const open = await expectWatertight({ boreMode: 'smooth', boreDiameter: 45 }, 'smooth open');
    const blind = await expectWatertight(
      { boreMode: 'smooth', boreDiameter: 45, boreThrough: 'blind', boreFloor: 5 },
      'blind',
    );
    // closed floor adds pi x 22.5^2 x 5 = 7952 mm3 of solid
    expect(blind.volume - open.volume).toBeGreaterThan(7000);
    expect(blind.volume - open.volume).toBeLessThan(9000);
    await expectWatertight({ boreThreadStandard: 'metric', boreMetricSize: 'M24' }, 'metric');
    await expectWatertight({ boreThreadStandard: 'unc', boreUncSize: '3/4-10' }, 'unc');
  }, 480_000);

  it('builds the 1in Mini and X1C Max presets within the 256 mm plate', async () => {
    const mini = await expectWatertight(
      { ...(TOPHAT_BRACKET_DEFINITION.presets?.[3]?.values ?? {}) },
      'mini',
    );
    const mb = bounds(mini.mesh.positionsMm);
    expect(mb.maxX - mb.minX).toBeCloseTo(25.4, 0);
    expect(mb.maxZ).toBeCloseTo(9, 1);
    const max = await expectWatertight(
      { ...(TOPHAT_BRACKET_DEFINITION.presets?.[4]?.values ?? {}) },
      'x1c max',
    );
    const xb = bounds(max.mesh.positionsMm);
    expect(xb.maxX - xb.minX).toBeCloseTo(254, 0);
    expect(xb.maxX - xb.minX).toBeLessThanOrEqual(256);
    expect(xb.maxZ).toBeCloseTo(42, 1);
  }, 360_000);
});
