import {
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type IdGenerator,
  type ProjectDocument,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BuiltFaceResults } from '../../../features/sketch-on-face/src/index';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
  type MoveEnv,
} from '../../../features/move/src/index';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { frameForSketch, getSketchKernelProfiles } from './buildKernelProfiles';
import { extrudeHandleAxis } from './extrudeHandle';

function seqIds(prefix: string): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${String(n)}`;
  };
}

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

function centerX(sketchId: string, doc: ProjectDocument): number {
  const profile = getSketchKernelProfiles(doc, sketchId)[sketchId];
  if (!profile) throw new Error('no profile');
  return (profile.boundsMm.minX + profile.boundsMm.maxX) / 2;
}

describe('sketch Move writes the coordinates Extrude profiles read', () => {
  it('moves a circle center in the profile, names the Move, and undoes in one step', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('d') }));
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('missing XY');
    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId, name: 'Sketch 6' }));
    store.dispatch(
      addSketchEntityCommand('sk', { id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: 10,
        construction: false,
      }),
    );
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir'] } },
      { x: 20, y: 0, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const doc = store.getDocument();
    const sketch = doc.nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    expect(sketch.entities['c']).toMatchObject({ xMm: 20, yMm: 0 });
    expect(centerX('sk', doc)).toBeCloseTo(20, 5);
    const comp = doc.nodes[doc.activeComponentId];
    const move =
      comp?.kind === 'component' ? comp.features.find((f) => f.kind === 'move') : undefined;
    expect(move?.name).toContain('Circle 1');
    expect(store.undo()).toBe('document');
    const restored = store.getDocument().nodes['sk'];
    if (restored?.kind !== 'sketch') throw new Error('no sketch');
    expect(restored.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
    expect(centerX('sk', store.getDocument())).toBeCloseTo(0, 5);
  });

  it('moves a selected circle and arc together and undoes both in one step', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('a') }));
    const xyId = findBasePlaneId(store.getDocument(), 'XY');
    if (!xyId) throw new Error('missing XY');
    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId }));
    const add = (entity: Parameters<typeof addSketchEntityCommand>[1]): void => {
      store.dispatch(addSketchEntityCommand('sk', entity));
    };
    add({ id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false });
    add({ id: 'cir', kind: 'circle', centerPointId: 'c', diameterMm: 10, construction: false });
    add({ id: 'a0', kind: 'point', xMm: 20, yMm: 0, construction: false });
    add({ id: 'a1', kind: 'point', xMm: 24, yMm: 4, construction: false });
    add({ id: 'a2', kind: 'point', xMm: 28, yMm: 0, construction: false });
    add({
      id: 'arc1',
      kind: 'arc',
      startPointId: 'a0',
      midPointId: 'a1',
      endPointId: 'a2',
      construction: false,
    });
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir', 'arc1'] } },
      { x: 5, y: 3, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const sketch = store.getDocument().nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    expect(sketch.entities['c']).toMatchObject({ xMm: 5, yMm: 3 });
    expect(sketch.entities['cir']).toMatchObject({ diameterMm: 10 });
    expect(sketch.entities['a0']).toMatchObject({ xMm: 25, yMm: 3 });
    expect(sketch.entities['a1']).toMatchObject({ xMm: 29, yMm: 7 });
    expect(sketch.entities['a2']).toMatchObject({ xMm: 33, yMm: 3 });
    expect(store.undo()).toBe('document');
    const back = store.getDocument().nodes['sk'];
    if (back?.kind !== 'sketch') throw new Error('no sketch');
    expect(back.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
    expect(back.entities['a1']).toMatchObject({ xMm: 24, yMm: 4 });
  });

  it('detaches a face-picked sketch plane on Move (in-plane + normal offset) so Extrude profiles and handle follow with no ghost at the face', () => {
    const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('f') }));
    const parentId = store.getDocument().activeComponentId;
    store.dispatch(
      addNodeCommand({
        id: 'face-pl',
        kind: 'plane',
        name: 'Face plane',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'face', featureId: 'bracket', role: 'cap:end' },
      }),
    );
    store.dispatch(createSketchCommand({ id: 'sk', planeId: 'face-pl', name: 'Sketch 6' }));
    store.dispatch(
      addSketchEntityCommand('sk', { id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: 10,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'ref',
        kind: 'point',
        xMm: 4,
        yMm: 4,
        construction: false,
        reference: true,
      }),
    );
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'bracket',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              plane: {
                originMm: { x: 0, y: 0, z: 10 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
    };
    const env: MoveEnv = { store, solver, nextId: seqIds('m') };
    const moved = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, sketches: ['sk'] },
      { x: 15, y: 5, z: 12 },
      env,
    );
    expect(moved.ok).toBe(true);
    const doc = store.getDocument();
    const plane = doc.nodes['face-pl'];
    const sketch = doc.nodes['sk'];
    if (plane?.kind !== 'plane' || sketch?.kind !== 'sketch') throw new Error('missing');
    expect(plane.source).toEqual({ kind: 'free' });
    expect(plane.originMm).toEqual({ x: 15, y: 5, z: 22 });
    expect(plane.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(sketch.entities['c']).toMatchObject({ xMm: 0, yMm: 0 });
    expect(sketch.entities['ref']).toBeUndefined();
    const profile = getSketchKernelProfiles(doc, 'sk', built)['sk'];
    expect(profile?.planeOriginMm).toEqual({ x: 15, y: 5, z: 22 });
    expect(frameForSketch(doc, sketch, built).origin).toEqual({ x: 15, y: 5, z: 22 });
    expect(resolvePlaneNodeFrame(doc, 'face-pl', built).origin).toEqual({ x: 15, y: 5, z: 22 });
    const axis = extrudeHandleAxis(doc, { sketchId: 'sk', direction: 'positive' }, built);
    expect(axis?.baseMm).toEqual({ x: 15, y: 5, z: 22 });

    expect(store.undo()).toBe('document');
    const backDoc = store.getDocument();
    const backPlane = backDoc.nodes['face-pl'];
    const backSketch = backDoc.nodes['sk'];
    if (backPlane?.kind !== 'plane' || backSketch?.kind !== 'sketch') throw new Error('no sketch');
    expect(backPlane.source).toEqual({ kind: 'face', featureId: 'bracket', role: 'cap:end' });
    expect(backPlane.originMm).toEqual({ x: 0, y: 0, z: 10 });
    expect(backSketch.entities['ref']).toMatchObject({ xMm: 4, yMm: 4 });
  });

  it('honors plane.originMm when a legacy face-source plane already has a Move feature', () => {
    const doc0 = createDocument({ name: 'Legacy', idGenerator: seqIds('l') });
    const comp = doc0.nodes[doc0.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('missing component');
    const store = createDocumentStore({
      ...doc0,
      nodes: {
        ...doc0.nodes,
        'face-pl': {
          id: 'face-pl',
          kind: 'plane',
          name: 'Face plane',
          parentId: comp.id,
          visible: false,
          locked: false,
          originMm: { x: 25, y: -10, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
          source: { kind: 'face', featureId: 'bracket', role: 'cap:end' },
        },
        [comp.id]: {
          ...comp,
          features: [
            {
              id: 'mv-1',
              kind: 'move',
              name: 'Move 1 · Sketch 6',
              suppressed: false,
              targetKind: 'sketch',
              targetIds: ['sk'],
              deltaMm: { x: 25, y: -10, z: 0 },
            },
          ],
        },
      },
    });
    store.dispatch(createSketchCommand({ id: 'sk', planeId: 'face-pl', name: 'Sketch 6' }));
    const doc = store.getDocument();
    const sketch = doc.nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('missing sketch');
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'bracket',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              plane: {
                originMm: { x: 0, y: 0, z: 10 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
    };
    expect(frameForSketch(doc, sketch, built).origin).toEqual({ x: 25, y: -10, z: 10 });
    expect(resolvePlaneNodeFrame(doc, 'face-pl', built).origin).toEqual({ x: 25, y: -10, z: 10 });
  });

  it('keeps face-attached sketch profiles on the pre-merge source plane after Join and Boolean Union', () => {
    const doc0 = createDocument({ name: 'ConvergeUnion', idGenerator: seqIds('cu') });
    const comp = doc0.nodes[doc0.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('missing component');
    const store = createDocumentStore({
      ...doc0,
      nodes: {
        ...doc0.nodes,
        'face-base-top': {
          id: 'face-base-top',
          kind: 'plane',
          name: 'Extrude 1 · top face',
          parentId: comp.id,
          visible: false,
          locked: false,
          originMm: { x: 30, y: 20, z: 5 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
          source: { kind: 'face', featureId: 'ex-base', role: 'cap:end' },
        },
        [comp.id]: {
          ...comp,
          features: [
            {
              id: 'ex-base',
              kind: 'extrude',
              name: 'Extrude 1',
              suppressed: false,
              sketchId: 'sk-1',
              profileId: null,
              distanceMm: 5,
              direction: 'positive',
              operation: 'new-body',
            },
            {
              id: 'ex-up',
              kind: 'extrude',
              name: 'Extrude 2',
              suppressed: false,
              sketchId: 'sk-2',
              profileId: null,
              distanceMm: 45,
              direction: 'positive',
              operation: 'join',
              targetBodyIds: ['ex-base'],
            },
            {
              id: 'ex-disc',
              kind: 'extrude',
              name: 'Extrude 3',
              suppressed: false,
              sketchId: 'sk-disc',
              profileId: null,
              distanceMm: 8,
              direction: 'positive',
              operation: 'new-body',
            },
            {
              id: 'bool-1',
              kind: 'boolean',
              name: 'Union 1',
              suppressed: false,
              operation: 'union',
              targetBodyId: 'ex-base',
              toolBodyIds: ['ex-disc'],
              keepTools: false,
            },
          ],
        },
      },
    });
    store.dispatch(
      createSketchCommand({ id: 'sk-disc', planeId: 'face-base-top', name: 'Sketch 3' }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-disc', {
        id: 'c',
        kind: 'point',
        xMm: 10,
        yMm: 0,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-disc', {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: 30,
        construction: false,
      }),
    );
    const doc = store.getDocument();
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'ex-base',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              sourceFeatureId: 'ex-base',
              plane: {
                originMm: { x: 30, y: 20, z: 5 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
        {
          featureId: 'ex-up',
          skipped: false,
          taggedFaces: [
            {
              role: 'cap:end',
              sourceFeatureId: 'ex-up',
              plane: {
                originMm: { x: 2.5, y: 20, z: 50 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
      shapes: [
        {
          featureId: 'ex-base',
          faces: [
            {
              role: 'cap:end',
              sourceFeatureId: 'ex-up',
              planar: true,
              plane: {
                originMm: { x: 2.5, y: 20, z: 50 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
            {
              role: 'cap:end',
              sourceFeatureId: 'ex-disc',
              planar: true,
              plane: {
                originMm: { x: 40, y: 20, z: 13 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
            {
              role: 'cap:end',
              sourceFeatureId: 'ex-base',
              planar: true,
              plane: {
                originMm: { x: 27.4, y: 20, z: 5 },
                normal: { x: 0, y: 0, z: 1 },
                xAxis: { x: 1, y: 0, z: 0 },
              },
            },
          ],
        },
      ],
    };
    const profile = getSketchKernelProfiles(doc, 'sk-disc', built)['sk-disc'];
    expect(profile?.planeOriginMm).toEqual({ x: 30, y: 20, z: 5 });
  });
});
