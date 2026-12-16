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
  GRIP_CYLINDER_DEFINITION,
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

async function rebuildGripInOcct(overrides: Record<string, number | string | boolean>) {
  const doc = createDocument({ name: 'OcctGripTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(GRIP_CYLINDER_DEFINITION, overrides, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid plan: ${built.errors.join('; ')}`);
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
    const handleId = res.shapes[0]?.handleId;
    const mesh = handleId ? tessellateStoredShape(session, handleId, 'standard') : null;
    return { res, rebuildMs, mesh };
  } finally {
    disposeSolidSession(session);
  }
}

describe('Grip Pattern Cylinder OCCT watertight solids & exports', () => {
  it('builds default 56 mm raised diamond, ridges, dots, and cut diamond as watertight solids within timing budget', async () => {
    const cases: readonly {
      readonly label: string;
      readonly overrides: Record<string, number | string | boolean>;
      readonly maxRebuildMs?: number;
    }[] = [
      { label: '56mm raised diamond', overrides: {}, maxRebuildMs: 15_000 },
      { label: '56mm raised hearts', overrides: { gripPattern: 'heart', gripHelixDeg: 0 } },
      { label: 'helical ridges', overrides: { gripPattern: 'ridges', gripHelixDeg: 30 } },
      {
        label: 'raised dots',
        overrides: { gripPattern: 'dots', gripPitchAround: 3, gripPitchAlong: 3 },
      },
      {
        label: 'cut diamond',
        overrides: { gripPattern: 'diamond', gripRelief: 'cut', gripPitchAround: 3 },
      },
    ];

    for (const tc of cases) {
      const { res, rebuildMs, mesh } = await rebuildGripInOcct(tc.overrides);
      expect(res.status, `${tc.label}: ${res.error?.message ?? ''}`).toBe('ok');
      expect(res.shapes, tc.label).toHaveLength(1);
      expect(res.shapes[0]?.volumeMm3 ?? 0, tc.label).toBeGreaterThan(80_000);
      if (tc.maxRebuildMs !== undefined) {
        expect(rebuildMs, `${tc.label} took ${rebuildMs.toFixed(0)}ms`).toBeLessThan(
          tc.maxRebuildMs,
        );
      }
      expect(mesh, tc.label).not.toBeNull();
      if (!mesh) return;
      expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices), tc.label).toBe(0);

      const imported = meshFromTessellation(mesh.positionsMm, mesh.indices);
      const laid = layFlatForPrint([{ mesh: imported }]);
      expect(laid.meshes).toHaveLength(1);
      const laidMesh = laid.meshes[0];
      expect(laidMesh).toBeDefined();
      if (!laidMesh) return;
      const stl = parseStl(writeBinaryStl(laid.meshes, 'grip-cylinder'));
      expect(stl.triangleCount).toBe(laidMesh.triangleCount);
      const mf = parseThreeMf(writeThreeMf(laid.meshes, 'grip-cylinder'));
      expect(mf.triangleCount).toBe(laidMesh.triangleCount);
    }
  }, 120_000);
});
