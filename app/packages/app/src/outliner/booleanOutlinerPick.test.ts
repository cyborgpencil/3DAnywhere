import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addNodeCommand,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  type BodyNode,
  type SketchNode,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  boolGroupRowId,
  featureBodyRowId,
  paramBodyRowId,
  paramGroupRowId,
  solidBodyRowId,
} from '../../../features/3d-view/src/outliner';
import { resolveBooleanPickFeatureId } from './booleanOutlinerPick';

function makeSolid(
  featureId: string | null,
  handleId = `mesh:${featureId ?? 'anon'}`,
): WorldSolidMesh {
  return {
    handleId,
    featureId,
    mesh: {
      positionsMm: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
    },
  };
}

function makeBody(id: string, parentId: string, sourceFeatureId: string): BodyNode {
  return {
    id,
    kind: 'body',
    name: id,
    parentId,
    visible: true,
    locked: false,
    sourceFeatureId,
  };
}

describe('resolveBooleanPickFeatureId', () => {
  it('resolves parametric child param-body and single-body param-group rows', () => {
    const store = createDocumentStore(createDocument({ name: 'ParamBoolPick' }));
    const compId = store.getDocument().activeComponentId;

    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'inst-brk',
        definitionId: 'l-bracket',
        name: 'Parametric L-Bracket',
        componentId: compId,
        values: { legA: 60, legB: 50 },
        updatedAt: 1,
        planes: [],
        sketches: [
          {
            id: 'sk-brk',
            name: 'Brk Sketch',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 60, h: 5 }],
          },
        ],
        features: [
          {
            id: 'f-brk-base',
            name: 'L-Bracket Body',
            op: 'new',
            sketchId: 'sk-brk',
            distanceMm: 40,
          },
          {
            id: 'f-brk-cut',
            name: 'Hole Cut',
            op: 'cut',
            sketchId: 'sk-brk',
            distanceMm: 40,
            targetFeatureId: 'f-brk-base',
          },
        ],
      }),
    );

    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'inst-enc',
        definitionId: 'parametric-enclosure',
        name: 'Parametric Enclosure',
        componentId: compId,
        values: { W: 100 },
        updatedAt: 2,
        planes: [],
        sketches: [
          {
            id: 'sk-enc',
            name: 'Enc Sketch',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 100, h: 80 }],
          },
        ],
        features: [
          { id: 'f-enc-bot', name: 'Bottom Shell', op: 'new', sketchId: 'sk-enc', distanceMm: 20 },
          { id: 'f-enc-top', name: 'Top Lid', op: 'new', sketchId: 'sk-enc', distanceMm: 10 },
        ],
      }),
    );

    const doc = store.getDocument();
    const solids = [
      makeSolid('f-brk-cut', 'solid-brk'),
      makeSolid('f-enc-bot', 'solid-enc-1'),
      makeSolid('f-enc-top', 'solid-enc-2'),
    ];

    expect(resolveBooleanPickFeatureId(doc, solids, paramBodyRowId('inst-brk', 'f-brk-base'))).toBe(
      'f-brk-cut',
    );
    expect(resolveBooleanPickFeatureId(doc, [], paramBodyRowId('inst-brk', 'f-brk-base'))).toBe(
      'f-brk-cut',
    );
    expect(resolveBooleanPickFeatureId(doc, solids, paramGroupRowId('inst-brk'))).toBe('f-brk-cut');

    expect(resolveBooleanPickFeatureId(doc, solids, paramBodyRowId('inst-enc', 'f-enc-bot'))).toBe(
      'f-enc-bot',
    );
    expect(resolveBooleanPickFeatureId(doc, solids, paramBodyRowId('inst-enc', 'f-enc-top'))).toBe(
      'f-enc-top',
    );
    expect(resolveBooleanPickFeatureId(doc, solids, paramGroupRowId('inst-enc'))).toBeNull();
    expect(
      resolveBooleanPickFeatureId(doc, solids, paramBodyRowId('missing-inst', 'f-brk-base')),
    ).toBeNull();
  });

  it('resolves body nodes, boolean groups, feat-body rows, solid-body rows, and rejects sketches', () => {
    const store = createDocumentStore(createDocument({ name: 'OtherRowsPick' }));
    const compId = store.getDocument().activeComponentId;

    const sketch: SketchNode = {
      id: 'sk-1',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: compId,
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      entities: {},
      dimensions: {},
      constraints: {},
    };
    store.dispatchBatch('Setup fixtures', [
      addNodeCommand(sketch),
      addNodeCommand(makeBody('body-target', compId, 'f-target')),
      addNodeCommand(makeBody('body-tool', compId, 'f-tool')),
      addFeatureCommand(compId, {
        id: 'f-bool',
        kind: 'boolean',
        name: 'Boolean 1',
        suppressed: false,
        operation: 'union',
        targetBodyId: 'f-target',
        toolBodyIds: ['f-tool'],
        keepTools: false,
      }),
    ]);

    const doc = store.getDocument();
    const solids = [makeSolid('f-target', 'h-target')];

    expect(resolveBooleanPickFeatureId(doc, solids, 'body-target')).toBe('f-target');
    expect(resolveBooleanPickFeatureId(doc, solids, boolGroupRowId('f-bool'))).toBe('f-target');
    expect(resolveBooleanPickFeatureId(doc, solids, featureBodyRowId('f-tool'))).toBe('f-tool');
    expect(resolveBooleanPickFeatureId(doc, solids, solidBodyRowId('h-target'))).toBe('f-target');
    expect(resolveBooleanPickFeatureId(doc, solids, 'sk-1')).toBeNull();
    expect(resolveBooleanPickFeatureId(doc, solids, 'nonexistent')).toBeNull();
  });
});
