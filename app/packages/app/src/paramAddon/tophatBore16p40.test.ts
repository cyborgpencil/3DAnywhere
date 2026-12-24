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
  computeTophatGeometry,
  readTophatDims,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

/**
 * Regression guard for the custom 16.40 mm bore Tophat Bracket export (Q-334 pre-flight).
 * Every value mirrors the live-export recipe: round 44 x 5 mm base with a 0.5 mm edge fillet,
 * four 3 mm through holes on a 35 mm circle starting at 45 deg, 26 x 12 mm straight hub with a
 * 1.5 mm neck fillet, two 3 mm through side holes at mid hub, and a smooth open 16.40 mm bore.
 */
const Q334: Record<string, number | string | boolean> = {
  bottomShape: 'round',
  bottomDiameter: 44,
  bottomThickness: 5,
  bottomEdgeFillet: 0.5,
  bottomHoleType: 'through',
  bottomHoleCount: 4,
  bottomHoleDia: 3,
  bottomBoltCircle: 35,
  bottomHoleStartAngle: 45,
  topOuterDiameter: 26,
  topHeight: 12,
  topTaper: 0,
  topNeckFillet: 1.5,
  topSideHoleType: 'through',
  topSideHoleCount: 2,
  topSideHoleDia: 3,
  topSideHoleHeight: 6,
  topSideHoleStartAngle: 0,
  boreMode: 'smooth',
  boreThrough: 'open',
  boreDiameter: 16.4,
};

const BORE_R = 16.4 / 2;
const TOTAL_H = 17;

function weldedBadEdges(positions: Float32Array, indices: Uint32Array): number {
  const ids = new Map<string, number>();
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  for (let i = 0; i < remap.length; i += 1) {
    const key = [0, 1, 2]
      .map((k) => String(Math.round((positions[i * 3 + k] ?? 0) * 1e3)))
      .join(',');
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    remap[i] = id;
  }
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => remap[indices[t + k] ?? 0] ?? 0);
    for (const [a, b] of [
      [v[0] ?? 0, v[1] ?? 0],
      [v[1] ?? 0, v[2] ?? 0],
      [v[2] ?? 0, v[0] ?? 0],
    ] as const) {
      const k = a < b ? `${String(a)}|${String(b)}` : `${String(b)}|${String(a)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const c of edges.values()) if (c !== 2) bad += 1;
  return bad;
}

function zRange(p: Float32Array) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxR = 0;
  for (let i = 0; i + 2 < p.length; i += 3) {
    minZ = Math.min(minZ, p[i + 2] ?? 0);
    maxZ = Math.max(maxZ, p[i + 2] ?? 0);
    maxR = Math.max(maxR, Math.hypot(p[i] ?? 0, p[i + 1] ?? 0));
  }
  return { minZ, maxZ, maxR };
}

/** Area of flat (Z-facing) triangles lying entirely inside radius r: a cap across the bore. */
function capAreaInside(p: Float32Array, idx: Uint32Array, r: number): number {
  let area = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = (idx[t] ?? 0) * 3;
    const b = (idx[t + 1] ?? 0) * 3;
    const c = (idx[t + 2] ?? 0) * 3;
    const inside = [a, b, c].every((o) => Math.hypot(p[o] ?? 0, p[o + 1] ?? 0) < r);
    if (!inside) continue;
    const ux = (p[b] ?? 0) - (p[a] ?? 0);
    const uy = (p[b + 1] ?? 0) - (p[a + 1] ?? 0);
    const uz = (p[b + 2] ?? 0) - (p[a + 2] ?? 0);
    const vx = (p[c] ?? 0) - (p[a] ?? 0);
    const vy = (p[c + 1] ?? 0) - (p[a + 1] ?? 0);
    const vz = (p[c + 2] ?? 0) - (p[a + 2] ?? 0);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    // only count triangles whose normal is (almost) along Z
    if (len > 0 && Math.abs(nz) / len > 0.99) area += len / 2;
  }
  return area;
}

/** Smallest radius of any vertex between two heights (the bore wall, away from the end faces). */
function minRadiusBetween(p: Float32Array, z0: number, z1: number): number {
  let m = Infinity;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const z = p[i + 2] ?? 0;
    if (z >= z0 && z <= z1) m = Math.min(m, Math.hypot(p[i] ?? 0, p[i + 1] ?? 0));
  }
  return m;
}

async function buildSolid() {
  const doc = createDocument({ name: 'Q334Tophat16p40' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(TOPHAT_BRACKET_DEFINITION, Q334, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) throw new Error(`Invalid plan: ${built.errors.join('; ')}`);
  store.dispatch(applyParametricObjectCommand(built.input));
  const next = store.getDocument();
  const comp = getComponentNode(next, next.activeComponentId);
  const input = prepareKernelInput(next, comp?.features ?? [], null);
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

describe('Tophat Bracket 16.40 mm bore export recipe (Q-334 pre-flight)', () => {
  it('plans with 0 validation warnings, the requested 35 mm bolt circle and a 16.40 mm open bore', () => {
    const plan = buildParametricPlan(TOPHAT_BRACKET_DEFINITION, Q334, { componentId: 'comp-1' });
    expect(plan.errors).toEqual([]);
    expect(plan.valid).toBe(true);
    expect(plan.warnings).toEqual([]);
    const dims = readTophatDims(Q334);
    const g = computeTophatGeometry(dims);
    expect(g.boltRadius * 2).toBeCloseTo(35, 3);
    expect(g.zTotal).toBeCloseTo(TOTAL_H, 6);
    expect(g.bore.rBottom).toBeCloseTo(BORE_R, 6);
    expect(g.bore.rTop).toBeCloseTo(BORE_R, 6);
    expect(plan.summaryLines).toHaveLength(2);
    expect(plan.summaryLines.join(' ')).toContain('(open)');
  });

  it('auto bolt circle (0) also plans with 0 warnings and lands inside the flange', () => {
    const plan = buildParametricPlan(
      TOPHAT_BRACKET_DEFINITION,
      { ...Q334, bottomBoltCircle: 0 },
      { componentId: 'comp-1' },
    );
    expect(plan.valid).toBe(true);
    expect(plan.warnings).toEqual([]);
    const g = computeTophatGeometry(readTophatDims({ ...Q334, bottomBoltCircle: 0 }));
    // holes (r 1.5) stay between the hub neck and the 22 mm flange edge
    expect(g.boltRadius - 1.5).toBeGreaterThan(13 + 1.5);
    expect(g.boltRadius + 1.5).toBeLessThan(22);
  });

  it('builds one watertight open-bore solid (0 non-manifold edges) with sane size and volume', async () => {
    const { res, mesh, volume } = await buildSolid();
    expect(res.status, res.error?.message ?? '').toBe('ok');
    expect(res.shapes).toHaveLength(1);
    expect(mesh).not.toBeNull();
    if (!mesh) return;
    expect(weldedBadEdges(mesh.positionsMm, mesh.indices)).toBe(0);
    const r = zRange(mesh.positionsMm);
    expect(r.minZ).toBeCloseTo(0, 2);
    expect(r.maxZ).toBeCloseTo(TOTAL_H, 2);
    expect(r.maxR).toBeCloseTo(22, 1);
    // flange 7603 + hub 6371 + neck fillet ~44 - bore 3547 - Z holes 141 - side holes ~70 - edge fillet ~7
    expect(volume).toBeGreaterThan(10_000);
    expect(volume).toBeLessThan(10_600);
  }, 240_000);

  it('R23: the bore is open at both ends and is 16.40 mm wide along its whole wall', async () => {
    const { mesh } = await buildSolid();
    expect(mesh).not.toBeNull();
    if (!mesh) return;
    const p = mesh.positionsMm;
    // looking down the bore from the top and up from the underside: no flat cap anywhere inside it
    expect(capAreaInside(p, mesh.indices, BORE_R - 0.05)).toBe(0);
    // nothing in the whole solid reaches closer to the axis than the 16.40 mm bore wall
    const rMin = minRadiusBetween(p, -1, TOTAL_H + 1);
    expect(rMin).toBeGreaterThan(BORE_R - 0.05);
    expect(rMin).toBeLessThan(BORE_R + 0.05);
    // both end faces start at the bore radius, so the opening is the full 16.40 mm at z = 0 and z = 17
    expect(minRadiusBetween(p, -0.01, 0.01)).toBeGreaterThan(BORE_R - 0.05);
    expect(minRadiusBetween(p, TOTAL_H - 0.01, TOTAL_H + 0.01)).toBeGreaterThan(BORE_R - 0.05);
  }, 240_000);

  it('lays flat upright and round-trips STL and 3MF with the same triangle count and 0 bad edges', async () => {
    const { mesh } = await buildSolid();
    expect(mesh).not.toBeNull();
    if (!mesh) return;
    const imported = meshFromTessellation(mesh.positionsMm, mesh.indices);
    const laid = layFlatForPrint([{ mesh: imported, name: 'tophat-16p40mm' }]);
    const first = laid.meshes[0];
    expect(first).toBeDefined();
    if (!first) return;
    const lr = zRange(first.positionsMm);
    // upright on the 44 mm flange: the 17 mm height stays along Z
    expect(lr.minZ).toBeCloseTo(0, 2);
    expect(lr.maxZ).toBeCloseTo(TOTAL_H, 2);
    const stl = parseStl(writeBinaryStl(laid.meshes, 'tophat-16p40mm'));
    expect(stl.triangleCount).toBe(imported.triangleCount);
    const mf = parseThreeMf(writeThreeMf(laid.meshes, 'tophat-16p40mm'));
    expect(mf.triangleCount).toBe(imported.triangleCount);
    expect(weldedBadEdges(first.positionsMm, first.indices)).toBe(0);
  }, 240_000);
});
