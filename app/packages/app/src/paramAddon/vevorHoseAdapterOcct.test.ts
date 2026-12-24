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
  VEVOR_HOSE_ADAPTER_DEFINITION,
  buildParametricPlan,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function countOpenBoundaryEdges(positions: Float32Array, indices: Uint32Array): number {
  const vertexMap = new Map<string, number>();
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  let nextId = 0;
  for (let i = 0; i < remap.length; i += 1) {
    const key = `${String(Math.round((positions[i * 3] ?? 0) * 1e3))},${String(
      Math.round((positions[i * 3 + 1] ?? 0) * 1e3),
    )},${String(Math.round((positions[i * 3 + 2] ?? 0) * 1e3))}`;
    let mapped = vertexMap.get(key);
    if (mapped === undefined) {
      mapped = nextId;
      nextId += 1;
      vertexMap.set(key, mapped);
    }
    remap[i] = mapped;
  }
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = remap[indices[t] ?? 0] ?? 0;
    const b = remap[indices[t + 1] ?? 0] ?? 0;
    const c = remap[indices[t + 2] ?? 0] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const count of edges.values()) {
    if (count !== 2) open += 1;
  }
  return open;
}

function countRawIndexNonManifoldEdges(indices: Uint32Array): number {
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] ?? 0;
    const b = indices[t + 1] ?? 0;
    const c = indices[t + 2] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const count of edges.values()) {
    if (count !== 2) bad += 1;
  }
  return bad;
}

function measureBounds(positions: Float32Array) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function maxRadiusInZBand(positions: Float32Array, zMin: number, zMax: number): number {
  let maxR = 0;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const z = positions[i + 2] ?? 0;
    if (z >= zMin && z <= zMax) {
      const r = Math.hypot(positions[i] ?? 0, positions[i + 1] ?? 0);
      if (r > maxR) maxR = r;
    }
  }
  return maxR;
}

async function rebuildAdapterInOcct(overrides: Record<string, number | string | boolean>) {
  const doc = createDocument({ name: 'OcctVevorHoseAdapterTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(VEVOR_HOSE_ADAPTER_DEFINITION, overrides, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid hose adapter plan: ${built.errors.join('; ')}`);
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
    return { res, mesh };
  } finally {
    disposeSolidSession(session);
  }
}

describe('VEVOR 6in Hose Adapter real OCCT watertight solids & STL/3MF export', () => {
  it('builds default rectangular adapter watertight (250×200×194 mm) and exports STL/3MF in mm', async () => {
    const { res, mesh } = await rebuildAdapterInOcct({});
    expect(res.status, res.error?.message ?? '').toBe('ok');
    expect(res.shapes).toHaveLength(1);
    expect(mesh).not.toBeNull();
    if (!mesh) return;

    const bounds = measureBounds(mesh.positionsMm);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(250.0, 0);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(200.0, 0);
    expect(bounds.minZ).toBeCloseTo(0.0, 1);
    expect(bounds.maxZ).toBeCloseTo(194.0, 0);
    expect(maxRadiusInZBand(mesh.positionsMm, 174, 178)).toBeGreaterThan(76.4);
    expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices)).toBe(0);

    const imported = meshFromTessellation(mesh.positionsMm, mesh.indices);
    const laid = layFlatForPrint([{ mesh: imported, name: 'vevor-hose-adapter-6in' }]);
    expect(laid.meshes).toHaveLength(1);
    expect(laid.orientations[0]).toBe('-z');
    const firstLaid = laid.meshes[0];
    expect(firstLaid).toBeDefined();
    if (!firstLaid) return;
    const laidBounds = measureBounds(firstLaid.positionsMm);
    expect(laidBounds.minZ).toBeCloseTo(0, 2);
    expect(laidBounds.maxZ).toBeCloseTo(194.0, 0);

    const stl = parseStl(writeBinaryStl(laid.meshes, 'vevor-hose-adapter-6in'));
    expect(stl.triangleCount).toBe(imported.triangleCount);
    const mf = parseThreeMf(writeThreeMf(laid.meshes, 'vevor-hose-adapter-6in'));
    expect(mf.triangleCount).toBe(imported.triangleCount);
    expect(countRawIndexNonManifoldEdges(mf.indices)).toBe(0);

    const withHoles = await rebuildAdapterInOcct({ mountingHoles: true });
    expect(withHoles.res.status, withHoles.res.error?.message ?? '').toBe('ok');
    expect(withHoles.mesh).not.toBeNull();
    if (!withHoles.mesh) return;
    expect(countOpenBoundaryEdges(withHoles.mesh.positionsMm, withHoles.mesh.indices)).toBe(0);
    const volDiff = (res.shapes[0]?.volumeMm3 ?? 0) - (withHoles.res.shapes[0]?.volumeMm3 ?? 0);
    expect(volDiff).toBeGreaterThan(340);
    expect(volDiff).toBeLessThan(420);
  }, 120_000);

  it('builds round bellmouth (Ø257×194 mm) with and without M5 holes, bead=0, and flange=0 watertight', async () => {
    const roundPlain = await rebuildAdapterInOcct({ endShape: 'round', mountingHoles: false });
    expect(roundPlain.res.status, roundPlain.res.error?.message ?? '').toBe('ok');
    expect(roundPlain.mesh).not.toBeNull();
    if (!roundPlain.mesh) return;
    const rb = measureBounds(roundPlain.mesh.positionsMm);
    expect(rb.maxX - rb.minX).toBeCloseTo(257.0, 0);
    expect(rb.maxY - rb.minY).toBeCloseTo(257.0, 0);
    expect(rb.maxZ - rb.minZ).toBeCloseTo(194.0, 0);
    expect(countOpenBoundaryEdges(roundPlain.mesh.positionsMm, roundPlain.mesh.indices)).toBe(0);
    const roundImported = meshFromTessellation(
      roundPlain.mesh.positionsMm,
      roundPlain.mesh.indices,
    );
    const laidRound = layFlatForPrint([
      { mesh: roundImported, name: 'vevor-hose-adapter-6in-round' },
    ]);
    const roundMf = parseThreeMf(writeThreeMf(laidRound.meshes, 'vevor-hose-adapter-6in-round'));
    expect(roundMf.triangleCount).toBe(roundImported.triangleCount);
    expect(countRawIndexNonManifoldEdges(roundMf.indices)).toBe(0);

    const roundHoles = await rebuildAdapterInOcct({ endShape: 'round', mountingHoles: true });
    expect(roundHoles.res.status, roundHoles.res.error?.message ?? '').toBe('ok');
    expect(roundHoles.mesh).not.toBeNull();
    if (!roundHoles.mesh) return;
    expect(countOpenBoundaryEdges(roundHoles.mesh.positionsMm, roundHoles.mesh.indices)).toBe(0);
    const volDiff =
      (roundPlain.res.shapes[0]?.volumeMm3 ?? 0) - (roundHoles.res.shapes[0]?.volumeMm3 ?? 0);
    expect(volDiff).toBeGreaterThan(340);
    expect(volDiff).toBeLessThan(420);

    const noBead = await rebuildAdapterInOcct({ endShape: 'round', clampBeadHeight: 0 });
    expect(noBead.res.status, noBead.res.error?.message ?? '').toBe('ok');
    expect(noBead.mesh).not.toBeNull();
    if (!noBead.mesh) return;
    expect(countOpenBoundaryEdges(noBead.mesh.positionsMm, noBead.mesh.indices)).toBe(0);
    expect(maxRadiusInZBand(noBead.mesh.positionsMm, 174, 178)).toBeLessThanOrEqual(75.15);

    const noFlange = await rebuildAdapterInOcct({ endShape: 'rectangular', flangeWidth: 0 });
    expect(noFlange.res.status, noFlange.res.error?.message ?? '').toBe('ok');
    expect(noFlange.mesh).not.toBeNull();
    if (!noFlange.mesh) return;
    expect(countOpenBoundaryEdges(noFlange.mesh.positionsMm, noFlange.mesh.indices)).toBe(0);
  }, 120_000);
});
