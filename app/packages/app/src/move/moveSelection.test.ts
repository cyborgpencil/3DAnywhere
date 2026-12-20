import {
  createDocument,
  createSketchCommand,
  addNodeCommand,
  createDocumentStore,
} from '@3da/core';
import type { NodeId, ProjectDocument } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  readMoveSelection,
  seedSketchMoveEntityIds,
  type MoveSelectionSources,
} from './moveSelection';

function seqIds() {
  let n = 0;
  return () => {
    n += 1;
    return `d-${String(n)}`;
  };
}

function docWith(): { doc: ProjectDocument; xy: NodeId } {
  const store = createDocumentStore(createDocument({ idGenerator: seqIds() }));
  const doc0 = store.getDocument();
  const xy = Object.values(doc0.nodes).find((n) => n.kind === 'plane')?.id ?? '';
  store.dispatch(createSketchCommand({ id: 'sk', planeId: xy }));
  store.dispatch(
    addNodeCommand({
      id: 'body-1',
      kind: 'body',
      name: 'Extrude 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: 'ex-1',
    }),
  );
  return { doc: { ...store.getDocument(), activeSketchId: null }, xy };
}

const base = (doc: ProjectDocument): MoveSelectionSources => ({
  doc,
  solids: [{ handleId: 'h1', featureId: 'ex-1' }],
  selectedSolids: [],
  outlinerNodeId: null,
  timelineFeatureId: null,
  entityIds: [],
});

describe('readMoveSelection: every selection source feeds the one Move tool', () => {
  it('gathers canvas / box picks, the Outliner row and the Features row outside a sketch', () => {
    const { doc, xy } = docWith();
    const empty = readMoveSelection(base(doc));
    expect(empty).toEqual({ solids: [], sketches: [], planes: [], entities: null });
    const canvas = readMoveSelection({ ...base(doc), selectedSolids: [{ handleId: 'h1' }] });
    expect(canvas.solids).toEqual(['ex-1']);
    const outlinerBody = readMoveSelection({ ...base(doc), outlinerNodeId: 'body-1' });
    expect(outlinerBody.solids).toEqual(['ex-1']);
    const features = readMoveSelection({ ...base(doc), timelineFeatureId: 'ex-1' });
    expect(features.solids).toEqual(['ex-1']);
    const several = readMoveSelection({
      ...base(doc),
      selectedSolids: [{ handleId: 'h1' }, { handleId: 'h1' }],
      timelineFeatureId: 'ex-1',
    });
    expect(several.solids).toEqual(['ex-1']);
    expect(readMoveSelection({ ...base(doc), outlinerNodeId: 'sk' }).sketches).toEqual(['sk']);
    expect(readMoveSelection({ ...base(doc), outlinerNodeId: xy }).planes).toEqual([xy]);
    expect(readMoveSelection({ ...base(doc), timelineFeatureId: 'gone' }).solids).toEqual([]);
  });

  it('inside a sketch picks entities, or the whole sketch when none are picked', () => {
    const { doc } = docWith();
    const open: ProjectDocument = { ...doc, activeSketchId: 'sk' };
    expect(readMoveSelection(base(open))).toEqual({
      solids: [],
      sketches: ['sk'],
      planes: [],
      entities: null,
    });
    const sketch = open.nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    const withPoint: ProjectDocument = {
      ...open,
      nodes: {
        ...open.nodes,
        sk: {
          ...sketch,
          entities: { p: { id: 'p', kind: 'point', xMm: 0, yMm: 0, construction: false } },
        },
      },
    };
    const picked = readMoveSelection({ ...base(withPoint), entityIds: ['p', 'missing'] });
    expect(picked.entities).toEqual({ sketchId: 'sk', entityIds: ['p'] });
    expect(picked.sketches).toEqual([]);
  });

  it('seeds a selected circle or arc, and otherwise the selected point', () => {
    const { doc } = docWith();
    const open: ProjectDocument = { ...doc, activeSketchId: 'sk' };
    const sketch = open.nodes['sk'];
    if (sketch?.kind !== 'sketch') throw new Error('no sketch');
    const withCurves: ProjectDocument = {
      ...open,
      nodes: {
        ...open.nodes,
        sk: {
          ...sketch,
          entities: {
            c: { id: 'c', kind: 'point', xMm: 0, yMm: 10, construction: false },
            cir: {
              id: 'cir',
              kind: 'circle',
              centerPointId: 'c',
              diameterMm: 8,
              construction: false,
            },
            a0: { id: 'a0', kind: 'point', xMm: 0, yMm: 0, construction: false },
            a1: { id: 'a1', kind: 'point', xMm: 4, yMm: 4, construction: false },
            a2: { id: 'a2', kind: 'point', xMm: 8, yMm: 0, construction: false },
            arc: {
              id: 'arc',
              kind: 'arc',
              startPointId: 'a0',
              midPointId: 'a1',
              endPointId: 'a2',
              construction: false,
            },
            p: { id: 'p', kind: 'point', xMm: 1, yMm: 1, construction: false },
          },
        },
      },
    };
    expect(
      seedSketchMoveEntityIds({
        doc: withCurves,
        selectedEntityIds: ['cir', 'p'],
        selectedPointId: 'p',
      }),
    ).toEqual(['cir']);
    expect(
      seedSketchMoveEntityIds({
        doc: withCurves,
        selectedEntityIds: ['arc'],
        selectedPointId: null,
      }),
    ).toEqual(['arc']);
    expect(
      seedSketchMoveEntityIds({
        doc: withCurves,
        selectedEntityIds: ['p'],
        selectedPointId: 'p',
      }),
    ).toEqual(['p']);
    expect(
      seedSketchMoveEntityIds({
        doc: { ...withCurves, activeSketchId: null },
        selectedEntityIds: ['cir'],
        selectedPointId: null,
      }),
    ).toEqual([]);
  });

  it('includes imported mesh and STEP bodies (sourceFeatureId null) selected from canvas or Outliner', () => {
    const { doc } = docWith();
    const store = createDocumentStore(doc);
    store.dispatch(
      addNodeCommand({
        id: 'body-imp-stl',
        kind: 'body',
        name: 'Imported STL',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    );
    store.dispatch(
      addNodeCommand({
        id: 'body-imp-step',
        kind: 'body',
        name: 'Imported STEP',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
      }),
    );
    const nextDoc = store.getDocument();
    const sources: MoveSelectionSources = {
      doc: nextDoc,
      solids: [
        { handleId: 'mesh:body-imp-stl', featureId: null, bodyId: 'body-imp-stl' },
        { handleId: 'occt-step-42', featureId: null, bodyId: 'body-imp-step' },
      ],
      selectedSolids: [{ handleId: 'mesh:body-imp-stl' }],
      outlinerNodeId: 'body-imp-step',
      timelineFeatureId: null,
      entityIds: [],
    };
    expect(readMoveSelection(sources).solids).toEqual(['body-imp-stl', 'body-imp-step']);
  });
});
