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
  RUGGED_JAR_DEFINITION,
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

async function rebuildRuggedJarInOcct(overrides: Record<string, number | string | boolean>) {
  const doc = createDocument({ name: 'OcctRuggedJarTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(RUGGED_JAR_DEFINITION, overrides, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid Rugged Jar plan: ${built.errors.join('; ')}`);
  }
  store.dispatch(applyParametricObjectCommand(built.input));
  const nextDoc = store.getDocument();
  const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
  const input = prepareKernelInput(nextDoc, comp?.features ?? [], null);

  setOC(await initOpenCascade());
  const session = createSolidSession();
  try {
    const t0 = performance.now();
    const res = runRebuild(session, {
      features: input.features,
      profiles: input.profiles,
      planes: input.planes,
      axes: input.axes,
      points: input.points,
    });
    const rebuildMs = performance.now() - t0;
    const meshes = res.shapes
      .map((s) => (s.handleId ? tessellateStoredShape(session, s.handleId, 'standard') : null))
      .filter((m): m is NonNullable<typeof m> => m !== null);
    return { res, rebuildMs, meshes };
  } finally {
    disposeSolidSession(session);
  }
}

describe('Rugged Jar Phase 1B OCCT watertight solids & exports', () => {
  it('builds default 3-body Small 56 mm diamond-knurled jar + lid + TPU gasket watertight and export-clean', async () => {
    const { res, rebuildMs, meshes } = await rebuildRuggedJarInOcct({});
    expect(res.status, res.error?.message ?? '').toBe('ok');
    expect(res.shapes).toHaveLength(3);
    expect(meshes).toHaveLength(3);
    expect(rebuildMs, `3-body Rugged Jar rebuild took ${rebuildMs.toFixed(0)}ms`).toBeLessThan(
      45_000,
    );

    const imported = meshes.map((m, idx) => {
      expect(res.shapes[idx]?.volumeMm3 ?? 0, `body ${String(idx)} volume`).toBeGreaterThan(500);
      expect(
        countOpenBoundaryEdges(m.positionsMm, m.indices),
        `body ${String(idx)} open edges`,
      ).toBe(0);
      return { mesh: meshFromTessellation(m.positionsMm, m.indices) };
    });

    const laid = layFlatForPrint(imported);
    expect(laid.meshes).toHaveLength(3);
    const totalTris = laid.meshes.reduce((acc, m) => acc + m.triangleCount, 0);
    const stl = parseStl(writeBinaryStl(laid.meshes, 'rugged-jar-plate'));
    expect(stl.triangleCount).toBe(totalTris);
    const mf = parseThreeMf(writeThreeMf(laid.meshes, 'rugged-jar-plate'));
    expect(mf.triangleCount).toBe(totalTris);
  }, 120_000);

  it('builds smooth jar without gasket as 2 watertight bodies and assembled 3-body layout cleanly', async () => {
    const smoothTwo = await rebuildRuggedJarInOcct({
      gripPattern: 'none',
      includeGasket: false,
    });
    expect(smoothTwo.res.status, smoothTwo.res.error?.message ?? '').toBe('ok');
    expect(smoothTwo.res.shapes).toHaveLength(2);
    for (let i = 0; i < smoothTwo.meshes.length; i += 1) {
      const m = smoothTwo.meshes[i];
      if (!m) continue;
      expect(countOpenBoundaryEdges(m.positionsMm, m.indices), `smooth body ${String(i)}`).toBe(0);
    }

    const assembledThree = await rebuildRuggedJarInOcct({
      gripPattern: 'none',
      layout: 'assembled',
    });
    expect(assembledThree.res.status, assembledThree.res.error?.message ?? '').toBe('ok');
    expect(assembledThree.res.shapes).toHaveLength(3);
  }, 120_000);

  it('builds 3-body Small 56 mm raised-hearts jar + lid + TPU gasket watertight and export-clean', async () => {
    const heartHelix = await rebuildRuggedJarInOcct({
      gripPattern: 'heart',
      includeGasket: true,
    });
    expect(heartHelix.res.status, heartHelix.res.error?.message ?? '').toBe('ok');
    expect(heartHelix.res.shapes).toHaveLength(3);
    for (let i = 0; i < heartHelix.meshes.length; i += 1) {
      const m = heartHelix.meshes[i];
      if (!m) continue;
      expect(countOpenBoundaryEdges(m.positionsMm, m.indices), `heart-35 body ${String(i)}`).toBe(
        0,
      );
    }

    const { res, rebuildMs, meshes } = await rebuildRuggedJarInOcct({
      gripPattern: 'heart',
      gripHelixDeg: 0,
      includeGasket: true,
    });
    expect(res.status, res.error?.message ?? '').toBe('ok');
    expect(res.shapes).toHaveLength(3);
    expect(meshes).toHaveLength(3);
    expect(
      rebuildMs,
      `3-body Heart Rugged Jar rebuild took ${rebuildMs.toFixed(0)}ms`,
    ).toBeLessThan(60_000);

    const imported = meshes.map((m, idx) => {
      expect(res.shapes[idx]?.volumeMm3 ?? 0, `heart body ${String(idx)} volume`).toBeGreaterThan(
        500,
      );
      expect(
        countOpenBoundaryEdges(m.positionsMm, m.indices),
        `heart body ${String(idx)} open edges`,
      ).toBe(0);
      return { mesh: meshFromTessellation(m.positionsMm, m.indices) };
    });

    const laid = layFlatForPrint(imported);
    expect(laid.meshes).toHaveLength(3);
    const totalTris = laid.meshes.reduce((acc, m) => acc + m.triangleCount, 0);
    const stlBytes = writeBinaryStl(laid.meshes, 'rugged-jar-hearts-plate');
    const stl = parseStl(stlBytes);
    expect(stl.triangleCount).toBe(totalTris);
    const mf = parseThreeMf(writeThreeMf(laid.meshes, 'rugged-jar-hearts-plate'));
    expect(mf.triangleCount).toBe(totalTris);
    console.info(
      `[ruggedJarOcct hearts] rebuildMs=${rebuildMs.toFixed(1)} totalTris=${String(totalTris)} stlBytes=${String(stlBytes.byteLength)}`,
    );
  }, 120_000);
});
