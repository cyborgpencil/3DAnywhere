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
  T_TRACK_DEFINITION,
  buildParametricPlan,
  resolveDefinitionValues,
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

async function rebuildTTrackInOcct(overrides: Record<string, number | string | boolean>) {
  const doc = createDocument({ name: 'OcctTTrackTest' });
  const store = createDocumentStore(doc);
  const vals = resolveDefinitionValues(T_TRACK_DEFINITION, overrides);
  const built = buildParametricPlan(T_TRACK_DEFINITION, vals, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid T-Track plan: ${built.errors.join('; ')}`);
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
    const shape = res.shapes[0];
    const mesh = shape?.handleId
      ? tessellateStoredShape(session, shape.handleId, 'standard')
      : null;
    return { res, rebuildMs, shape, mesh };
  } finally {
    disposeSolidSession(session);
  }
}

describe('Parametric T-Track real-OCCT watertight solids & exports', () => {
  it('builds default 300 mm Universal 3/4 in T-Track with 4 countersunk mounting holes watertight and export-clean', async () => {
    const noHoles = await rebuildTTrackInOcct({ mountHoles: false });
    expect(noHoles.res.status, noHoles.res.error?.message ?? '').toBe('ok');
    expect(noHoles.shape?.volumeMm3 ?? 0).toBeGreaterThan(20_000);

    const { res, rebuildMs, shape, mesh } = await rebuildTTrackInOcct({});
    expect(res.status, res.error?.message ?? '').toBe('ok');
    expect(res.shapes).toHaveLength(1);
    expect(mesh).not.toBeNull();
    if (!shape || !mesh) return;

    // Bounding box should match 300 x 19.05 x 9.5 mm
    const bb = shape.boundingBoxMm;
    expect(bb.max.x - bb.min.x).toBeCloseTo(300, 1);
    expect(bb.max.y - bb.min.y).toBeCloseTo(19.05, 1);
    expect(bb.max.z - bb.min.z).toBeCloseTo(9.5, 1);
    // Countersunk mounting holes strictly remove volume compared with an un-holed track
    expect(shape.volumeMm3).toBeLessThan((noHoles.shape?.volumeMm3 ?? 0) - 80);
    expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices)).toBe(0);

    const laid = layFlatForPrint([{ mesh: meshFromTessellation(mesh.positionsMm, mesh.indices) }]);
    const totalTris = laid.meshes[0]?.triangleCount ?? 0;
    expect(totalTris).toBeGreaterThan(100);
    const stlBytes = writeBinaryStl(laid.meshes, 't-track-universal');
    expect(parseStl(stlBytes).triangleCount).toBe(totalTris);
    expect(parseThreeMf(writeThreeMf(laid.meshes, 't-track-universal')).triangleCount).toBe(
      totalTris,
    );
    console.info(
      `[tTrackOcct universal] rebuildMs=${rebuildMs.toFixed(1)} tris=${String(totalTris)} stlBytes=${String(stlBytes.byteLength)}`,
    );
  }, 60_000);

  it('builds Miter 3/4 in track and negative Groove Cutter mode as watertight solids', async () => {
    for (const tc of [
      { label: 'miter-34', ov: { profilePreset: 'miter-34', length: 200 } },
      { label: 'groove-cutter', ov: { mode: 'cutter', length: 180, cutterClearance: 0.25 } },
    ] as const) {
      const { res, shape, mesh } = await rebuildTTrackInOcct(tc.ov);
      expect(res.status, `${tc.label}: ${res.error?.message ?? ''}`).toBe('ok');
      expect(shape?.volumeMm3 ?? 0, tc.label).toBeGreaterThan(5_000);
      expect(mesh, tc.label).not.toBeNull();
      if (!mesh) continue;
      expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices), tc.label).toBe(0);
    }
  }, 60_000);
});
