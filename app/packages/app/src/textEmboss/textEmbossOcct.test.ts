import {
  addFeatureCommand,
  addNodeCommand,
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getComponentNode,
  type BodyNode,
  type ExtrudeFeature,
} from '@3da/core';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  buildPartFaceTextApplyCommands,
  buildTextLoopEntities,
} from '../../../features/sketch/src/text/index';
import { meshFromTessellation, writeThreeMf } from '@3da/io';
import { runExportMesh, tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function createBaseBlockDoc() {
  let seq = 1;
  const nextId = () => `te-${String((seq += 1))}`;
  const doc = createDocument({ name: 'TextEmbossOcctTest' });
  const xyId = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
  const store = createDocumentStore(doc);
  const skId = 'sk-base';
  store.dispatch(createSketchCommand({ id: skId, planeId: xyId, activate: false }));
  const baseEntities = buildTextLoopEntities(
    [
      [
        { x: 0, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: 30 },
        { x: 0, y: 30 },
      ],
    ],
    undefined,
    nextId,
  );
  store.dispatch(addSketchEntitiesCommand(skId, baseEntities));
  const baseFeatId = 'feat-base';
  const baseFeat: ExtrudeFeature = {
    id: baseFeatId,
    kind: 'extrude',
    name: 'Base Block',
    suppressed: false,
    sketchId: skId,
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
    operation: 'new-body',
  };
  const body: BodyNode = {
    id: 'body-base',
    kind: 'body',
    name: 'Body 1',
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: baseFeatId,
  };
  store.dispatchBatch('Create base block', [
    addFeatureCommand(doc.activeComponentId, baseFeat),
    addNodeCommand(body),
  ]);
  return { store, nextId, baseFeatId };
}

function countOpenBoundaryEdges(
  positions: Float32Array,
  indices: Uint32Array,
): { readonly triCount: number; readonly openEdgeCount: number } {
  const vertexIds = new Map<string, number>();
  const vertToWelded = new Int32Array(positions.length / 3);
  let nextVert = 0;
  for (let i = 0; i < vertToWelded.length; i += 1) {
    const key = `${String(Math.round((positions[i * 3] ?? 0) * 1000))}:${String(
      Math.round((positions[i * 3 + 1] ?? 0) * 1000),
    )}:${String(Math.round((positions[i * 3 + 2] ?? 0) * 1000))}`;
    let mapped = vertexIds.get(key);
    if (mapped === undefined) {
      mapped = nextVert += 1;
      vertexIds.set(key, mapped);
    }
    vertToWelded[i] = mapped;
  }
  const edgeCounts = new Map<string, number>();
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t += 1) {
    const a = vertToWelded[indices[t * 3] ?? 0] ?? 0;
    const b = vertToWelded[indices[t * 3 + 1] ?? 0] ?? 0;
    const c = vertToWelded[indices[t * 3 + 2] ?? 0] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      if (u === v) continue;
      const key = u < v ? `${String(u)}-${String(v)}` : `${String(v)}-${String(u)}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }
  let openEdgeCount = 0;
  for (const count of edgeCounts.values()) {
    if (count < 2 || count % 2 !== 0) openEdgeCount += 1;
  }
  return { triCount, openEdgeCount };
}

describe('Text / Emboss & Deboss in real OCCT', () => {
  it('builds watertight embossed, debossed, and standalone 3D text with counter holes and clean STL export', async () => {
    setOC(await initOpenCascade());

    // 1. Emboss "3DA-08" onto top face Z=10
    {
      const { store, nextId, baseFeatId } = createBaseBlockDoc();
      const apply = buildPartFaceTextApplyCommands({
        doc: store.getDocument(),
        face: { kind: 'face', featureId: baseFeatId, role: 'top' },
        planeFrame: {
          originMm: { x: 0, y: 0, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        hostBodyId: baseFeatId,
        faceLabel: 'Base Block · top face',
        options: {
          text: '3DA-08',
          heightMm: 8,
          strokeWidthMm: 1.2,
          spacingMm: 1.2,
          align: 'center',
          xMm: 30,
          yMm: 11,
          angleDeg: 0,
        },
        mode: 'emboss',
        depthMm: 1.5,
        nextId,
      });
      expect(apply.exceededCap).toBe(false);
      expect(apply.loopCount).toBeGreaterThanOrEqual(8);
      store.dispatchBatch(apply.label, [...apply.commands]);

      const nextDoc = store.getDocument();
      const features = getComponentNode(nextDoc, nextDoc.activeComponentId)?.features ?? [];
      const input = prepareKernelInput(nextDoc, features, null);
      const session = createSolidSession();
      try {
        const res = runRebuild(session, {
          features: input.features,
          profiles: input.profiles,
          planes: input.planes,
          axes: input.axes,
        });
        expect(res.shapes.length).toBe(1);
        const solid = res.shapes[0];
        expect(solid).toBeDefined();
        if (!solid) return;
        expect(solid.boundingBoxMm.max.z).toBeCloseTo(11.5, 2);
        // Base is 60x30x10 = 18000 mm3; embossed text with D/A/0/8 holes adds positive volume < solid letters without holes.
        expect(solid.volumeMm3).toBeGreaterThan(18050);
        expect(solid.volumeMm3).toBeLessThan(18800);

        const mesh = tessellateStoredShape(session, solid.handleId, 'standard');
        const check = countOpenBoundaryEdges(mesh.positionsMm, mesh.indices);
        expect(check.triCount).toBeGreaterThan(200);
        expect(check.openEdgeCount).toBe(0);

        const stl = runExportMesh(session, { handleIds: [solid.handleId], format: 'stl' });
        expect(stl.bytes.byteLength).toBeGreaterThan(10_000);
        const threeMf = writeThreeMf(
          [meshFromTessellation(mesh.positionsMm, mesh.indices)],
          'Emboss',
        );
        expect(threeMf.byteLength).toBeGreaterThan(2_000);
      } finally {
        disposeSolidSession(session);
      }
    }

    // 2. Deboss "A8" into top face Z=10
    {
      const { store, nextId, baseFeatId } = createBaseBlockDoc();
      const apply = buildPartFaceTextApplyCommands({
        doc: store.getDocument(),
        face: { kind: 'face', featureId: baseFeatId, role: 'top' },
        planeFrame: {
          originMm: { x: 0, y: 0, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        hostBodyId: baseFeatId,
        faceLabel: 'Base Block · top face',
        options: {
          text: 'A8',
          heightMm: 10,
          strokeWidthMm: 1.4,
          spacingMm: 1.4,
          align: 'center',
          xMm: 30,
          yMm: 10,
          angleDeg: 0,
        },
        mode: 'deboss',
        depthMm: 1.5,
        nextId,
      });
      store.dispatchBatch(apply.label, [...apply.commands]);
      const nextDoc = store.getDocument();
      const features = getComponentNode(nextDoc, nextDoc.activeComponentId)?.features ?? [];
      const input = prepareKernelInput(nextDoc, features, null);
      const session = createSolidSession();
      try {
        const res = runRebuild(session, {
          features: input.features,
          profiles: input.profiles,
          planes: input.planes,
          axes: input.axes,
        });
        expect(res.shapes.length).toBe(1);
        const solid = res.shapes[0];
        expect(solid).toBeDefined();
        if (!solid) return;
        expect(solid.boundingBoxMm.max.z).toBeCloseTo(10, 2);
        expect(solid.volumeMm3).toBeLessThan(17950);
        expect(solid.volumeMm3).toBeGreaterThan(17200);

        const mesh = tessellateStoredShape(session, solid.handleId, 'standard');
        const check = countOpenBoundaryEdges(mesh.positionsMm, mesh.indices);
        expect(check.openEdgeCount).toBe(0);
      } finally {
        disposeSolidSession(session);
      }
    }

    // 3. New body "O" on XY plane
    {
      const { store, nextId } = createBaseBlockDoc();
      const apply = buildPartFaceTextApplyCommands({
        doc: store.getDocument(),
        face: null,
        planeFrame: null,
        hostBodyId: null,
        faceLabel: null,
        options: {
          text: 'O',
          heightMm: 12,
          strokeWidthMm: 1.5,
          spacingMm: 1.0,
          align: 'center',
          xMm: 0,
          yMm: 0,
          angleDeg: 0,
        },
        mode: 'new-body',
        depthMm: 2.0,
        nextId,
      });
      store.dispatchBatch(apply.label, [...apply.commands]);
      const nextDoc = store.getDocument();
      const features = getComponentNode(nextDoc, nextDoc.activeComponentId)?.features ?? [];
      const input = prepareKernelInput(nextDoc, features, null);
      const session = createSolidSession();
      try {
        const res = runRebuild(session, {
          features: input.features,
          profiles: input.profiles,
          planes: input.planes,
          axes: input.axes,
        });
        expect(res.shapes.length).toBe(2);
        const textSolid = res.shapes[1];
        expect(textSolid).toBeDefined();
        if (!textSolid) return;
        expect(textSolid.boundingBoxMm.min.z).toBeCloseTo(0, 2);
        expect(textSolid.boundingBoxMm.max.z).toBeCloseTo(2.0, 2);
        expect(textSolid.volumeMm3).toBeGreaterThan(40);
      } finally {
        disposeSolidSession(session);
      }
    }
  }, 60_000);
});
