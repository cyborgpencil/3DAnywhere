import {
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type PlaneNode,
  type ProjectDocument,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  buildMovedPlanePreviews,
  buildMovedSketchPreviewLinework,
  buildWorldSketchModel,
} from './worldSketchBuilder';

function seedDoc() {
  let n = 0;
  const store = createDocumentStore(
    createDocument({ idGenerator: () => `id-${String((n += 1))}` }),
  );
  const xyId = findBasePlaneId(store.getDocument(), 'XY');
  if (!xyId) throw new Error('missing XY');
  store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId, name: 'Sketch 1' }));
  store.dispatch(
    addSketchEntityCommand('sk', { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false }),
  );
  store.dispatch(
    addSketchEntityCommand('sk', { id: 'p1', kind: 'point', xMm: 20, yMm: 0, construction: false }),
  );
  store.dispatch(
    addSketchEntityCommand('sk', {
      id: 'l0',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
    }),
  );
  const customPlane: PlaneNode = {
    id: 'pl-1',
    kind: 'plane',
    name: 'Plane 1',
    parentId: store.getDocument().activeComponentId,
    visible: true,
    locked: false,
    originMm: { x: 0, y: 0, z: 5 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 5 },
  };
  store.dispatch(addNodeCommand(customPlane));
  return store.getDocument();
}

describe('worldSketchBuilder move previews', () => {
  it('builds shifted turquoise ghost linework for moved sketches and offset/original plane pairs', () => {
    const doc = seedDoc();
    const movedLines = buildMovedSketchPreviewLinework(doc, [
      { sketchId: 'sk', deltaMm: { x: 0, y: 10, z: 5 } },
    ]);
    expect(movedLines.lines).toHaveLength(1);
    expect(movedLines.lines[0]).toMatchObject({
      start: { x: 0, y: 10, z: 5 },
      end: { x: 20, y: 10, z: 5 },
      ghost: true,
      emphasis: 'selected',
      sketchId: 'sk',
    });

    const planes = buildMovedPlanePreviews(doc, [
      { planeId: 'pl-1', deltaMm: { x: 0, y: 0, z: 8 } },
    ]);
    expect(planes).toHaveLength(2);
    expect(planes[0]).toMatchObject({ ghost: true, frame: { origin: { x: 0, y: 0, z: 5 } } });
    expect(planes[1]).toMatchObject({ ghost: false, frame: { origin: { x: 0, y: 0, z: 13 } } });
  });

  it('overlays trial entity positions onto buildWorldSketchModel without mutating doc', () => {
    const doc = seedDoc();
    const model = buildWorldSketchModel(doc, null, {
      sketchId: 'sk',
      positions: { p0: { x: 4, y: 3 }, p1: { x: 24, y: 3 } },
    });
    expect(model.lines[0]).toEqual({ start: { x: 4, y: 3, z: 0 }, end: { x: 24, y: 3, z: 0 } });
  });

  it('omits active sketch geometry from buildWorldSketchModel when sketch or parent is hidden', () => {
    const base = seedDoc();
    const sk = base.nodes['sk'];
    if (!sk || sk.kind !== 'sketch') throw new Error('Expected sketch');
    const hiddenDoc: ProjectDocument = {
      ...base,
      nodes: {
        ...base.nodes,
        sk: { ...sk, visible: false },
      },
    };
    const model = buildWorldSketchModel(hiddenDoc);
    expect(model.lines).toHaveLength(0);
    expect(model.points).toHaveLength(0);
  });
});
