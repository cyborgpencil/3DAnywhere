import {
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { createFakeSolver, createToolSolverFacade, pickSketchEntity } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { DIMENSION_TOOL_ID, createDimensionTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('dimensions.dimension document golden', () => {
  it('commits a deterministic locked line dimension and reverses cleanly on undo/redo', () => {
    let seq = 0;
    const nextId = () => {
      seq += 1;
      return `golden-${String(seq)}`;
    };
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const sketch: SketchNode = {
      id: 'golden-sketch',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId,
      entities: {},
      dimensions: {},
      constraints: {},
    };
    store.dispatchBatch('Init', [
      addNodeCommand(sketch),
      setActiveSketchCommand('golden-sketch'),
      addSketchEntityCommand('golden-sketch', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('golden-sketch', {
        id: 'p2',
        kind: 'point',
        xMm: 55,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('golden-sketch', {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
    ]);
    const baselineJson = JSON.stringify(store.getDocument());

    const manager = createToolManager({
      store,
      registry: createToolRegistry([createDimensionTool()]),
      nextId,
      projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
      pick: (pt) =>
        pickSketchEntity(getSketchNode(store.getDocument(), 'golden-sketch') ?? null, pt, 4),
      solver: createToolSolverFacade(createFakeSolver(), () => store.getDocument()),
    });

    manager.activate(DIMENSION_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 25, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 25, y: -10 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('value', 50);
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    expect(Object.values(committedSketch?.dimensions ?? {})).toEqual([
      {
        id: 'golden-7',
        kind: 'length',
        entityIds: ['l1'],
        value: 50,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 25, y: -10 },
      },
    ]);

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
