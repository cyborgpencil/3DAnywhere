import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import {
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

describe('Tophat Bracket 50 x 15 x 4 mm recessed-hole solid (OCCT)', () => {
  const COMMON = {
    bottomShape: 'round',
    bottomDiameter: 50,
    bottomThickness: 5,
    bottomEdgeFillet: 0.5,
    bottomHoleCount: 4,
    bottomHoleDia: 4,
    bottomBoltCircle: 39,
    bottomHoleStartAngle: 45,
    topOuterDiameter: 26,
    topHeight: 15,
    topTaper: 0,
    topNeckFillet: 1.5,
    topSideHoleCount: 2,
    topSideHoleDia: 4,
    topSideHoleHeight: 7.5,
    topSideHoleStartAngle: 0,
    boreMode: 'smooth',
    boreThrough: 'open',
    boreDiameter: 16.45,
  };

  it('counterbored 7 x 3 mm holes: 50 x 50 x 20, open bore at both ends, 0 bad edges, correct recess volume', async () => {
    const plainThrough = await expectWatertight(
      { ...COMMON, bottomHoleType: 'through', topSideHoleType: 'through' },
      'through',
    );
    const cbore = await expectWatertight(
      {
        ...COMMON,
        bottomHoleType: 'counterbore',
        bottomCboreDia: 7,
        bottomCboreDepth: 3,
        topSideHoleType: 'counterbore',
        topSideCboreDia: 7,
        topSideCboreDepth: 3,
      },
      'counterbore',
    );
    const b = bounds(cbore.mesh.positionsMm);
    expect(b.maxX - b.minX).toBeCloseTo(50, 0);
    expect(b.maxY - b.minY).toBeCloseTo(50, 0);
    expect(b.minZ).toBeCloseTo(0, 1);
    expect(b.maxZ).toBeCloseTo(20, 1);
    // R23: look into the bore from the top and from the underside - no cap at either end.
    const top = minRadiusInBand(cbore.mesh.positionsMm, 19.99, 20.01);
    const bottom = minRadiusInBand(cbore.mesh.positionsMm, -0.01, 0.01);
    expect(top).toBeGreaterThan(8.0);
    expect(top).toBeLessThan(8.5);
    expect(bottom).toBeGreaterThan(8.0);
    expect(bottom).toBeLessThan(8.5);
    // 4 flange recesses: pi x (3.5^2 - 2^2) x 3 each = 77.8 mm3 x 4 = 311 mm3 (cylinder only).
    const removed = plainThrough.volume - cbore.volume;
    expect(removed).toBeGreaterThan(300);
    expect(removed).toBeLessThan(700);

    const imported = meshFromTessellation(cbore.mesh.positionsMm, cbore.mesh.indices);
    const stl = parseStl(writeBinaryStl([imported], 'tophat-50x15-4mm'));
    expect(stl.triangleCount).toBe(imported.triangleCount);
    const mf = parseThreeMf(writeThreeMf([imported], 'tophat-50x15-4mm'));
    expect(mf.triangleCount).toBe(imported.triangleCount);
    expect(badEdgeCount(new Float32Array(0), mf.indices, false)).toBe(0);
  }, 360_000);

  it('a 7 mm countersink at 90 degrees removes only a 1.5 mm cone, far less than the 3 mm counterbore', async () => {
    const csk = await expectWatertight(
      {
        ...COMMON,
        bottomHoleType: 'countersunk',
        bottomCskDia: 7,
        topSideHoleType: 'none',
      },
      'countersink',
    );
    const cbore = await expectWatertight(
      {
        ...COMMON,
        bottomHoleType: 'counterbore',
        bottomCboreDia: 7,
        bottomCboreDepth: 3,
        topSideHoleType: 'none',
      },
      'counterbore only',
    );
    expect(cbore.volume).toBeLessThan(csk.volume - 100);
  }, 360_000);
});

