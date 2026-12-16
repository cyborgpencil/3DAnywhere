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
import { measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  buildParametricPlan,
  resolveDefinitionValues,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
  requireShape,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function countOpenEdges(positions: Float32Array, indices: Uint32Array): number {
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
  for (const c of edges.values()) {
    if (c !== 2) open += 1;
  }
  return open;
}

function buildScenario(
  session: ReturnType<typeof createSolidSession>,
  name: string,
  ov: Readonly<Record<string, number | string | boolean>>,
) {
  const doc = createDocument({ name });
  const store = createDocumentStore(doc);
  const vals = resolveDefinitionValues(GEAR_DEFINITION, ov);
  const built = buildParametricPlan(GEAR_DEFINITION, vals, { componentId: doc.activeComponentId });
  expect(built.valid, `${name}: ${built.errors.join('; ')}`).toBe(true);
  if (!built.input) throw new Error(`Null plan for ${name}`);
  store.dispatch(applyParametricObjectCommand(built.input));
  const nextDoc = store.getDocument();
  const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
  const input = prepareKernelInput(nextDoc, comp?.features ?? [], null);
  return runRebuild(session, {
    features: input.features,
    profiles: input.profiles,
    planes: input.planes,
    axes: input.axes,
    points: input.points,
  });
}

function assertZeroPairwiseOverlap(
  session: ReturnType<typeof createSolidSession>,
  handleIds: readonly string[],
  label: string,
): number {
  let maxOverlap = 0;
  for (let i = 0; i < handleIds.length; i += 1) {
    for (let j = i + 1; j < handleIds.length; j += 1) {
      const sa = requireShape(session, handleIds[i] ?? '', `${label}-${String(i)}`);
      const sb = requireShape(session, handleIds[j] ?? '', `${label}-${String(j)}`);
      const inter = sa.clone().intersect(sb);
      const vol = measureVolume(inter);
      maxOverlap = Math.max(maxOverlap, vol);
      expect(vol, `${label} body[${String(i)}] vs body[${String(j)}]`).toBeLessThan(1e-3);
    }
  }
  return maxOverlap;
}

function assertCleanExports(
  session: ReturnType<typeof createSolidSession>,
  handleIds: readonly string[],
  label: string,
) {
  const inputs = handleIds.map((id) => {
    const m = tessellateStoredShape(session, id, 'standard');
    expect(countOpenEdges(m.positionsMm, m.indices), `${label}:${id}`).toBe(0);
    return { mesh: meshFromTessellation(m.positionsMm, m.indices) };
  });
  const totalTris = inputs.reduce((acc, item) => acc + item.mesh.triangleCount, 0);
  const laid = layFlatForPrint(inputs);
  const stlBytes = writeBinaryStl(laid.meshes, label);
  const threeMfBytes = writeThreeMf(laid.meshes, label);
  expect(parseStl(stlBytes).triangleCount).toBe(totalTris);
  expect(parseThreeMf(threeMfBytes).triangleCount).toBe(totalTris);
  return { totalTris, stlBytes: stlBytes.byteLength };
}

describe('Parametric Rack & Mating-Pair real-OCCT zero-overlap solids', () => {
  it('builds 20T:40T m1.5 spur mating pair at 45.15 mm center distance + shaft plate with zero overlap', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const t0 = performance.now();
      const res = buildScenario(session, 'Pair20_40_Spur_Plate', {
        gearType: 'spur',
        pairEnabled: true,
        pairTeeth2: 40,
        pairIncludePlate: true,
        pairPlateThickness: 4,
        module: 1.5,
        teeth: 20,
        easeBacklash: 0.15,
        boreType: 'round',
        boreDia: 5,
      });
      const ms = performance.now() - t0;
      expect(res.status, res.error?.message).toBe('ok');
      expect(res.shapes).toHaveLength(3);
      const g1 = res.shapes[0];
      const g2 = res.shapes[1];
      expect(g1 && g2).toBeTruthy();
      if (g1 && g2) {
        const cx1 = 0.5 * (g1.boundingBoxMm.min.x + g1.boundingBoxMm.max.x);
        const cx2 = 0.5 * (g2.boundingBoxMm.min.x + g2.boundingBoxMm.max.x);
        expect(cx2 - cx1).toBeCloseTo(45.15, 1);
      }
      const handles = res.shapes.map((s) => s.handleId);
      const overlap = assertZeroPairwiseOverlap(session, handles, 'pair-20-40-spur-plate');
      const { totalTris, stlBytes } = assertCleanExports(session, handles, 'pair-20-40-spur-plate');
      console.info(
        `[gearPairOcct spur-20-40-plate] ms=${ms.toFixed(1)} bodies=3 maxOverlap=${overlap.toExponential(2)} tris=${String(totalTris)} stlBytes=${String(stlBytes)}`,
      );
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);

  it('builds helical mating pair (RH+LH) and linear rack + meshing spur pinion with zero overlap', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const tHel = performance.now();
      const resHel = buildScenario(session, 'Pair20_30_Helical', {
        gearType: 'helical',
        helixAngle: 20,
        helixHand: 'right',
        pairEnabled: true,
        pairTeeth2: 30,
        pairIncludePlate: false,
        module: 1.5,
        teeth: 20,
        faceWidth: 10,
        easeBacklash: 0.15,
        boreType: 'round',
        boreDia: 5,
      });
      const helMs = performance.now() - tHel;
      expect(resHel.status, resHel.error?.message).toBe('ok');
      expect(resHel.shapes).toHaveLength(2);
      const helOverlap = assertZeroPairwiseOverlap(
        session,
        resHel.shapes.map((s) => s.handleId),
        'pair-20-30-helical',
      );
      const helExp = assertCleanExports(
        session,
        resHel.shapes.map((s) => s.handleId),
        'pair-20-30-helical',
      );

      const tRack = performance.now();
      const resRack = buildScenario(session, 'Rack_60mm_Pinion', {
        gearType: 'rack',
        module: 1.5,
        teeth: 20,
        rackLength: 60,
        rackHeight: 10,
        rackMountHoles: true,
        rackIncludePinion: true,
        faceWidth: 8,
        easeBacklash: 0.15,
        boreType: 'd-flat',
        boreDia: 5,
      });
      const rackMs = performance.now() - tRack;
      expect(resRack.status, resRack.error?.message).toBe('ok');
      expect(resRack.shapes).toHaveLength(2);
      const rackBody = resRack.shapes[0];
      expect(rackBody).toBeTruthy();
      if (rackBody) {
        expect(rackBody.boundingBoxMm.max.x - rackBody.boundingBoxMm.min.x).toBeCloseTo(60.0, 1);
        expect(rackBody.boundingBoxMm.max.y - rackBody.boundingBoxMm.min.y).toBeCloseTo(10.0, 1);
        expect(rackBody.boundingBoxMm.max.z - rackBody.boundingBoxMm.min.z).toBeCloseTo(8.0, 1);
      }
      const rackOverlap = assertZeroPairwiseOverlap(
        session,
        resRack.shapes.map((s) => s.handleId),
        'rack-60mm-pinion',
      );
      const rackExp = assertCleanExports(
        session,
        resRack.shapes.map((s) => s.handleId),
        'rack-60mm-pinion',
      );
      console.info(
        `[gearPairOcct helical-20-30] ms=${helMs.toFixed(1)} ov=${helOverlap.toExponential(2)} tris=${String(helExp.totalTris)} | [rack+pinion] ms=${rackMs.toFixed(1)} ov=${rackOverlap.toExponential(2)} tris=${String(rackExp.totalTris)}`,
      );
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);
});
