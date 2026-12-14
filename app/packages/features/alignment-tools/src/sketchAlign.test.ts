import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getSketchNode,
  type SketchNode,
} from '@3da/core';
import { buildSketchAlignCommands } from './sketchAlignCommands';
import { nearestQuadrantTowardEdge, placeCircleOnEdge } from './sketchAlignMath';
import { applySketchAlignPick, SKETCH_ALIGN_HINTS } from './sketchAlignPick';
import { planSketchAlign } from './sketchAlignPlan';

function sketchWith(entities: SketchNode['entities']): SketchNode {
  return {
    id: 'sk',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities,
    dimensions: {},
    constraints: {},
  };
}

const faceEdge = sketchWith({
  a: { id: 'a', kind: 'point', xMm: -20, yMm: 0, construction: false, reference: true },
  b: { id: 'b', kind: 'point', xMm: 20, yMm: 0, construction: false, reference: true },
  edge: {
    id: 'edge',
    kind: 'line',
    startPointId: 'a',
    endPointId: 'b',
    construction: false,
    reference: true,
  },
  c: { id: 'c', kind: 'point', xMm: 0, yMm: 20, construction: false },
  cir: {
    id: 'cir',
    kind: 'circle',
    centerPointId: 'c',
    diameterMm: 10,
    construction: false,
  },
});

describe('sketch circle-to-edge align', () => {
  it('defaults to the nearest quadrant toward the edge and keeps the radius', () => {
    expect(nearestQuadrantTowardEdge({ x: 0, y: 20 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(
      'bottom',
    );
    expect(nearestQuadrantTowardEdge({ x: 0, y: -20 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(
      'top',
    );
    expect(nearestQuadrantTowardEdge({ x: 20, y: 0 }, { x: 0, y: -10 }, { x: 0, y: 10 })).toBe(
      'left',
    );
    expect(nearestQuadrantTowardEdge({ x: -20, y: 0 }, { x: 0, y: -10 }, { x: 0, y: 10 })).toBe(
      'right',
    );
    const placed = placeCircleOnEdge({
      center: { x: 0, y: 20 },
      radius: 5,
      anchor: 'bottom',
      a: { x: -10, y: 0 },
      b: { x: 10, y: 0 },
      offsetMm: 0,
    });
    expect(placed?.newCenter.y).toBeCloseTo(5);
    expect(placed?.touch.y).toBeCloseTo(0);
    expect(placed?.newCenter.x).toBeCloseTo(0);
    const gapped = placeCircleOnEdge({
      center: { x: 0, y: 20 },
      radius: 5,
      anchor: 'bottom',
      a: { x: -10, y: 0 },
      b: { x: 10, y: 0 },
      offsetMm: 2,
    });
    expect(gapped?.newCenter.y).toBeCloseTo(7);
    expect(gapped?.touch.y).toBeCloseTo(2);
  });

  it('moves the circle onto a fixed face edge, records a tangent, and undoes in one step', () => {
    const plan = planSketchAlign({
      sketch: faceEdge,
      fromId: 'cir',
      toId: 'edge',
      anchor: 'auto',
      offsetMm: 0,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.anchor).toBe('bottom');
    expect(plan.showAnchors).toBe(true);
    expect(plan.record).toEqual({ kind: 'tangent', entityIds: ['cir', 'edge'] });
    expect(plan.pointMoves).toEqual([{ id: 'c', x: 0, y: 5 }]);
    expect(plan.ghostCircle?.radius).toBe(5);

    const store = createDocumentStore(createDocument());
    const doc0 = store.getDocument();
    const plane = Object.values(doc0.nodes).find((node) => node.kind === 'plane');
    expect(plane?.kind).toBe('plane');
    if (plane?.kind !== 'plane') return;
    store.dispatch(
      createSketchCommand({ id: 'sk', parentId: doc0.activeComponentId, planeId: plane.id }),
    );
    for (const entity of Object.values(faceEdge.entities)) {
      store.dispatch(addSketchEntityCommand('sk', entity));
    }
    const commands = buildSketchAlignCommands('sk', plan, {
      constraintId: 'tan',
      constraintId2: 'tan2',
      dimensionId: 'dist',
    });
    expect(store.dispatchBatch('Align sketch', [...commands])).toBe(true);
    const aligned = getSketchNode(store.getDocument(), 'sk');
    expect(aligned?.entities['c']).toMatchObject({ xMm: 0, yMm: 5 });
    expect(aligned?.entities['cir']).toMatchObject({ diameterMm: 10 });
    expect(aligned?.entities['a']).toMatchObject({ xMm: -20, yMm: 0 });
    expect(aligned?.constraints['tan']).toMatchObject({
      kind: 'tangent',
      entityIds: ['cir', 'edge'],
    });
    expect(store.undo()).toBe('document');
    const undone = getSketchNode(store.getDocument(), 'sk');
    expect(undone?.entities['c']).toMatchObject({ xMm: 0, yMm: 20 });
    expect(undone?.constraints['tan']).toBeUndefined();
  });

  it('keeps the first pick moving, rejects a fixed edge as the mover, and hints on a bad pair', () => {
    const picked = applySketchAlignPick(
      faceEdge,
      { picking: 'from', fromId: null, toId: null },
      'edge',
    );
    expect(picked.hint).toBe(SKETCH_ALIGN_HINTS.fixed);
    expect(picked.fromId).toBeNull();
    const circleFirst = applySketchAlignPick(
      faceEdge,
      { picking: 'from', fromId: null, toId: null },
      'cir',
    );
    expect(circleFirst).toMatchObject({ fromId: 'cir', toId: null, picking: 'to', hint: null });
    const second = applySketchAlignPick(faceEdge, circleFirst, 'edge');
    expect(second).toMatchObject({ fromId: 'cir', toId: 'edge' });
    const same = applySketchAlignPick(faceEdge, circleFirst, 'cir');
    expect(same.hint).toBe(SKETCH_ALIGN_HINTS.second);

    const point = {
      id: 'p',
      kind: 'point' as const,
      xMm: 4,
      yMm: 4,
      construction: false,
    };
    const bad = planSketchAlign({
      sketch: sketchWith({ ...faceEdge.entities, p: point }),
      fromId: 'cir',
      toId: 'p',
      anchor: 'auto',
      offsetMm: 0,
    });
    expect(bad).toEqual({ ok: false, hint: SKETCH_ALIGN_HINTS.edge });

    const center = planSketchAlign({
      sketch: faceEdge,
      fromId: 'cir',
      toId: 'edge',
      anchor: 'center',
      offsetMm: 0,
    });
    expect(center.ok && center.anchor).toBe('center');
    expect(center.ok && center.record.kind).toBe('coincident');
    expect(center.ok && center.pointMoves[0]).toMatchObject({ id: 'c', y: 0 });
  });
});
