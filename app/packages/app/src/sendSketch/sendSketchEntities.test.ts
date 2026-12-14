import { describe, expect, it, vi } from 'vitest';
import {
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  setActiveSketchCommand,
} from '@3da/core';
import type { AppRuntime } from '../runtime';
import {
  collectSendSketchTargets,
  executeSendSketch,
  planSendSketchEntities,
} from './sendSketchEntities';

function makeIdGenerator(prefix = 'send') {
  let seq = 0;
  return () => `${prefix}-${String(++seq)}`;
}

function makeTestDoc() {
  const doc = createDocument({ name: 'SendSketchTest' });
  const store = createDocumentStore(doc);
  const compId = doc.activeComponentId;
  const xyId = findBasePlaneId(doc, 'XY');
  const xzId = findBasePlaneId(doc, 'XZ');
  if (!xyId || !xzId) {
    throw new Error('Expected base XY/XZ planes');
  }
  const sk1 = 'sk-1';

  store.dispatchBatch('Seed lines', [
    createSketchCommand({
      id: sk1,
      name: 'Sketch 1',
      parentId: compId,
      planeId: xyId,
      activate: true,
    }),
    addSketchEntitiesCommand(sk1, [
      { id: 'pt-a', kind: 'point', xMm: 0, yMm: 0, construction: false },
      { id: 'pt-b', kind: 'point', xMm: 10, yMm: 0, construction: false },
      { id: 'pt-c', kind: 'point', xMm: 10, yMm: 20, construction: false },
      { id: 'ln-1', kind: 'line', startPointId: 'pt-a', endPointId: 'pt-b', construction: false },
      { id: 'ln-2', kind: 'line', startPointId: 'pt-b', endPointId: 'pt-c', construction: false },
    ]),
    addSketchConstraintCommand(sk1, {
      id: 'c-horiz',
      kind: 'horizontal',
      entityIds: ['ln-1'],
    }),
    addSketchConstraintCommand(sk1, {
      id: 'c-perp',
      kind: 'perpendicular',
      entityIds: ['ln-1', 'ln-2'],
    }),
    addSketchDimensionCommand(sk1, {
      id: 'd-len1',
      kind: 'length',
      entityIds: ['ln-1'],
      value: 10,
      locked: false,
      reference: false,
      labelOffsetMm: { x: 0, y: 5 },
    }),
    createSketchCommand({
      id: 'sk-2',
      name: 'Sketch 2',
      parentId: compId,
      planeId: xzId,
      activate: false,
    }),
    addNodeCommand({
      id: 'fld-1',
      kind: 'folder',
      name: 'Mount Folder',
      parentId: compId,
      visible: true,
      locked: false,
      childIds: [],
    }),
  ]);
  store.applyTransient(setActiveSketchCommand(sk1));
  return { store, sk1, compId, xyId, xzId };
}

describe('sendSketchEntities', () => {
  it('lists Outliner targets excluding the active source sketch and images folder', () => {
    const { store, sk1 } = makeTestDoc();
    const targets = collectSendSketchTargets(store.getDocument(), sk1);
    const ids = targets.map((t) => t.id);
    expect(ids).not.toContain(sk1);
    expect(ids).toContain('sk-2');
    expect(ids).toContain('fld-1');
    expect(targets.some((t) => t.kind === 'plane')).toBe(true);
  });

  it('moves selected entities into New sketch, clones shared endpoints, and supports 1-step Undo', () => {
    const { store, sk1 } = makeTestDoc();
    const clear = vi.fn();
    const showToast = vi.fn();
    const runtime = {
      store,
      nextId: makeIdGenerator(),
      sketchSelection: {
        getSnapshot: () => ({ entityIds: ['ln-1'] }),
        clear,
      },
    } as unknown as AppRuntime;

    const ok = executeSendSketch(runtime, { kind: 'new-sketch' }, showToast);
    expect(ok).toBe(true);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/^Sent 1 entity to Sketch/));

    const after = store.getDocument();
    const src = getSketchNode(after, sk1);
    expect(src).toBeDefined();
    expect(src?.entities['ln-1']).toBeUndefined();
    expect(src?.entities['pt-a']).toBeUndefined();
    expect(src?.entities['pt-b']).toBeDefined();
    expect(src?.entities['ln-2']).toBeDefined();
    expect(src?.constraints['c-perp']).toBeUndefined();
    expect(src?.constraints['c-horiz']).toBeUndefined();
    expect(src?.dimensions['d-len1']).toBeUndefined();

    const destId = after.activeSketchId;
    if (!destId) throw new Error('Expected destination active sketch');
    expect(destId).not.toBe(sk1);
    const dest = getSketchNode(after, destId);
    const destLines = Object.values(dest?.entities ?? {}).filter((e) => e.kind === 'line');
    expect(destLines).toHaveLength(1);
    expect(Object.values(dest?.constraints ?? {}).map((c) => c.kind)).toEqual(['horizontal']);
    expect(Object.values(dest?.dimensions ?? {}).map((d) => d.kind)).toEqual(['length']);

    expect(store.undo()).toBe('document');
    const restored = getSketchNode(store.getDocument(), sk1);
    expect(restored?.entities['ln-1']).toBeDefined();
    expect(restored?.entities['pt-a']).toBeDefined();
    expect(restored?.constraints['c-perp']).toBeDefined();
  });

  it('projects 2D coordinates across planes when sending to an Outliner sketch on XZ and supports folder/plane targets', () => {
    const { store, sk1, xzId } = makeTestDoc();
    store.dispatchBatch('Add circle on XY', [
      addSketchEntitiesCommand(sk1, [
        { id: 'pt-c1', kind: 'point', xMm: 15, yMm: 6, construction: false },
        {
          id: 'circ-1',
          kind: 'circle',
          centerPointId: 'pt-c1',
          diameterMm: 8,
          construction: false,
        },
      ]),
    ]);

    const planSketch = planSendSketchEntities(
      store.getDocument(),
      sk1,
      ['circ-1'],
      { kind: 'node', nodeId: 'sk-2' },
      makeIdGenerator('p'),
    );
    if (!planSketch) throw new Error('Expected planSketch');
    store.dispatchBatch('Send to sk-2', [...planSketch.commands]);
    const sk2 = getSketchNode(store.getDocument(), 'sk-2');
    const movedCircle = Object.values(sk2?.entities ?? {}).find((e) => e.kind === 'circle');
    expect(movedCircle?.kind).toBe('circle');
    if (movedCircle?.kind === 'circle') {
      const center = sk2?.entities[movedCircle.centerPointId];
      expect(center?.kind).toBe('point');
      if (center?.kind === 'point') {
        expect(center.xMm).toBeCloseTo(15, 5);
        expect(center.yMm).toBeCloseTo(0, 5);
      }
    }

    const folderPlan = planSendSketchEntities(
      store.getDocument(),
      sk1,
      ['ln-1'],
      { kind: 'node', nodeId: 'fld-1' },
      makeIdGenerator('f'),
    );
    if (!folderPlan) throw new Error('Expected folderPlan');
    store.dispatchBatch('Send to folder', [...folderPlan.commands]);
    const folder = store.getDocument().nodes['fld-1'];
    expect(folder?.kind).toBe('folder');
    if (folder?.kind === 'folder') {
      expect(folder.childIds).toContain(folderPlan.targetSketchId);
    }

    const planePlan = planSendSketchEntities(
      store.getDocument(),
      sk1,
      ['ln-2'],
      { kind: 'node', nodeId: xzId },
      makeIdGenerator('pl'),
    );
    if (!planePlan) throw new Error('Expected planePlan');
    store.dispatchBatch('Send to plane', [...planePlan.commands]);
    const planeSketch = getSketchNode(store.getDocument(), planePlan.targetSketchId);
    expect(planeSketch?.planeId).toBe(xzId);
  });
});
