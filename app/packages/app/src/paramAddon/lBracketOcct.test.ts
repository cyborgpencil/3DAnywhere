import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import { L_BRACKET_DEFINITION, buildParametricPlan } from '../../../features/param-addon/src/index';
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
      const k = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const count of edges.values()) {
    if (count !== 2) bad += 1;
  }
  return bad;
}

async function rebuildBracketInOcct(values: Record<string, number | string | boolean>) {
  const doc = createDocument({ name: 'OcctLBracketHolesTest' });
  const store = createDocumentStore(doc);
  const built = buildParametricPlan(L_BRACKET_DEFINITION, values, {
    componentId: doc.activeComponentId,
  });
  if (!built.valid || !built.input) {
    throw new Error(`Invalid L-Bracket plan: ${built.errors.join('; ')}`);
  }
  store.dispatch(applyParametricObjectCommand(built.input));
  const nextDoc = store.getDocument();
  const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
  const features = comp?.features ?? [];
  const input = prepareKernelInput(nextDoc, features, null);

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
    const mesh = first ? tessellateStoredShape(session, first.handleId, 'standard') : null;
    return { res, mesh };
  } finally {
    disposeSolidSession(session);
  }
}

describe('Parametric L-Bracket holes real OCCT regression', () => {
  it('cuts accurate watertight holes on both legs (0, 1, 2+, counterbore/counterdrill, and mounting disc)', async () => {
    const { res: baseRes, mesh: baseMesh } = await rebuildBracketInOcct({
      legAHoles: 0,
      legBHoles: 0,
    });
    expect(baseRes.status).toBe('ok');
    expect(baseRes.shapes).toHaveLength(1);
    const baseShape = baseRes.shapes[0];
    expect(baseShape).toBeDefined();
    expect(baseMesh).not.toBeNull();
    if (!baseShape || !baseMesh) return;
    expect(countOpenBoundaryEdges(baseMesh.positionsMm, baseMesh.indices)).toBe(0);

    const cylVol = Math.PI * (9.525 / 2) ** 2 * 6.35;

    const { res: oneEachRes, mesh: oneEachMesh } = await rebuildBracketInOcct({
      legAHoles: 1,
      legBHoles: 1,
    });
    expect(oneEachRes.status).toBe('ok');
    expect(oneEachRes.shapes).toHaveLength(1);
    const oneEachShape = oneEachRes.shapes[0];
    expect(oneEachShape).toBeDefined();
    expect(oneEachMesh).not.toBeNull();
    if (!oneEachShape || !oneEachMesh) return;
    expect(countOpenBoundaryEdges(oneEachMesh.positionsMm, oneEachMesh.indices)).toBe(0);
    expect(Math.abs(baseShape.volumeMm3 - oneEachShape.volumeMm3 - 2 * cylVol)).toBeLessThan(15);

    const { res: twoEachRes, mesh: twoEachMesh } = await rebuildBracketInOcct({
      legAHoles: 2,
      legBHoles: 2,
    });
    expect(twoEachRes.status).toBe('ok');
    expect(twoEachRes.shapes).toHaveLength(1);
    const twoEachShape = twoEachRes.shapes[0];
    expect(twoEachShape).toBeDefined();
    expect(twoEachMesh).not.toBeNull();
    if (!twoEachShape || !twoEachMesh) return;
    expect(countOpenBoundaryEdges(twoEachMesh.positionsMm, twoEachMesh.indices)).toBe(0);
    expect(Math.abs(baseShape.volumeMm3 - twoEachShape.volumeMm3 - 4 * cylVol)).toBeLessThan(20);

    const { res: shapedRes, mesh: shapedMesh } = await rebuildBracketInOcct({
      legA: 130,
      legAHoles: 3,
      legAHoleType: 'counterbore',
      legAHoleCbDia: 15,
      legAHoleCbDepth: 2.5,
      legB: 100,
      legBHoles: 2,
      legBHoleType: 'counterdrill',
      legBHoleCbDia: 14,
      legBHoleCbDepth: 2,
      legBHoleCsAnglePreset: '90',
      mountingDisc: true,
      discJoinMode: 'bridge',
    });
    expect(shapedRes.status).toBe('ok');
    expect(shapedRes.shapes).toHaveLength(1);
    expect(shapedMesh).not.toBeNull();
    if (!shapedMesh) return;
    expect(countOpenBoundaryEdges(shapedMesh.positionsMm, shapedMesh.indices)).toBe(0);
  }, 120_000);
});
