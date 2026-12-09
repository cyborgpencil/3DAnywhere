import {
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getSketchLayers,
  getSketchNode,
} from '@3da/core';
import { buildProfileRegions, detectSketchProfiles } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { applyTraceResult } from './traceCommands';
import { fitPolylineToPrimitives } from './traceFit';
import type { TraceResult } from './traceTypes';

describe('traceCommands', () => {
  it('commits traced entities and H/V constraints in one undoable batch on target layer', () => {
    const doc = createDocument({ name: 'TraceTest' });
    const store = createDocumentStore(doc);
    const skId = 'sk-trace-1';
    expect(
      store.dispatch(createSketchCommand({ id: skId, name: 'Sketch 1', activate: true })),
    ).toBe(true);
    const beforeSketch = getSketchNode(store.getDocument(), skId);
    const beforeEntities = Object.keys(beforeSketch?.entities ?? {}).length;
    const beforeConstraints = Object.keys(beforeSketch?.constraints ?? {}).length;

    let seq = 1;
    const nextId = () => `tr-${String(seq++)}`;
    const result: TraceResult = {
      primitives: [
        {
          kind: 'line',
          start: { x: 0, y: 0 },
          end: { x: 20, y: 0 },
          straightenConstraint: 'horizontal',
        },
        {
          kind: 'line',
          start: { x: 20, y: 0 },
          end: { x: 20, y: 10 },
          straightenConstraint: 'vertical',
        },
        { kind: 'circle', center: { x: 10, y: 5 }, radiusMm: 3 },
      ],
      cornerNodesMm: [{ x: 20, y: 0 }],
      skippedSpecksMm: [],
      hvBadgesMm: [
        { xMm: 10, yMm: 0, kind: 'H' },
        { xMm: 20, yMm: 5, kind: 'V' },
      ],
      nodeCount: 6,
      shapeCount: 2,
      lineCount: 2,
      arcCount: 0,
      circleCount: 1,
      splineCount: 0,
      hvCount: 2,
      skippedSpeckCount: 0,
      exceedsMaxNodes: false,
    };

    const applied = applyTraceResult(store, skId, result, { putOn: 'new' }, nextId);
    expect(applied.ok).toBe(true);
    expect(applied.constraintCount).toBe(2);

    const after = getSketchNode(store.getDocument(), skId);
    if (!after) throw new Error('Missing sketch after apply');
    expect(Object.keys(after.entities).length).toBeGreaterThan(beforeEntities);
    expect(Object.keys(after.constraints).length).toBe(beforeConstraints + 2);
    expect(getSketchLayers(after).some((l) => l.name === 'Traced')).toBe(true);

    // Single undo reverts all traced entities, constraints, and layer.
    expect(store.undo()).toBe('document');
    const undone = getSketchNode(store.getDocument(), skId);
    if (!undone) throw new Error('Expected sketch after undo');
    expect(Object.keys(undone.entities).length).toBe(beforeEntities);
    expect(Object.keys(undone.constraints).length).toBe(beforeConstraints);
    expect(getSketchLayers(undone).some((l) => l.name === 'Traced')).toBe(false);
  });

  it('keeps a closed tilted square watertight after Auto straighten so regions detect cleanly', () => {
    const fitted = fitPolylineToPrimitives(
      [
        { x: -10, y: 10 },
        { x: 10, y: 10.3 },
        { x: 10.2, y: -10 },
        { x: -9.8, y: -10.2 },
      ],
      true,
      'lines-arcs',
      40,
      true,
    );
    expect(fitted.primitives).toHaveLength(4);
    expect(fitted.hvBadgesMm).toHaveLength(4);

    const store = createDocumentStore(createDocument({ name: 'TiltedBox' }));
    const skId = 'sk-box';
    expect(
      store.dispatch(createSketchCommand({ id: skId, name: 'Sketch 1', activate: true })),
    ).toBe(true);
    let seq = 1;
    const applied = applyTraceResult(
      store,
      skId,
      {
        primitives: fitted.primitives,
        cornerNodesMm: fitted.cornerNodesMm,
        skippedSpecksMm: [],
        hvBadgesMm: fitted.hvBadgesMm,
        nodeCount: 8,
        shapeCount: 1,
        lineCount: 4,
        arcCount: 0,
        circleCount: 0,
        splineCount: 0,
        hvCount: 4,
        skippedSpeckCount: 0,
        exceedsMaxNodes: false,
      },
      { putOn: 'same' },
      () => `tb-${String(seq++)}`,
    );
    expect(applied.ok).toBe(true);
    const sk = getSketchNode(store.getDocument(), skId);
    if (!sk) throw new Error('Expected sketch');
    const regions = buildProfileRegions(detectSketchProfiles(sk).profiles);
    expect(regions).toHaveLength(1);
  });
});
