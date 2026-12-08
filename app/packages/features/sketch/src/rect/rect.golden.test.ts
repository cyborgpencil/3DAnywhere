import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { RECT_TOOL_ID, createRectTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.rect document golden', () => {
  it('commits a 60x40 rectangle with 4 shared corner nodes and reverses cleanly on undo/redo', () => {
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
    store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('golden-sketch')]);
    const baselineJson = JSON.stringify(store.getDocument());

    const manager = createToolManager({
      store,
      registry: createToolRegistry([createRectTool()]),
      nextId,
    });
    manager.activate(RECT_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 60, y: 40 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('width', 60);
    manager.setParam('height', 40);
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(8);
    expect(Object.keys(committedSketch?.dimensions ?? {})).toHaveLength(2);

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });

  it('commits a Center rectangle with construction center, symmetric constraint, and closed profile', () => {
    let seq = 0;
    const nextId = () => `center-${String(++seq)}`;
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    store.dispatchBatch('Init', [
      addNodeCommand({
        id: 'center-sketch',
        kind: 'sketch',
        name: 'Sketch 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        planeId,
        entities: {},
        dimensions: {},
        constraints: {},
      }),
      setActiveSketchCommand('center-sketch'),
    ]);

    const manager = createToolManager({
      store,
      registry: createToolRegistry([createRectTool()]),
      nextId,
    });
    manager.activate(RECT_TOOL_ID);
    manager.setParam('type', 'center');
    manager.handleInput({
      kind: 'tap',
      position: { x: 20, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 50, y: 30 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('width', 60);
    manager.setParam('height', 40);
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'center-sketch');
    const points = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'point');
    const lines = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'line');
    const syms = Object.values(sketch?.constraints ?? {}).filter((c) => c.kind === 'symmetric');
    expect(points).toHaveLength(5);
    expect(lines).toHaveLength(4);
    expect(syms).toHaveLength(1);
    const centerPt = points.find((p) => p.construction);
    expect(centerPt).toMatchObject({ xMm: 20, yMm: 10, construction: true });
    expect(Object.keys(sketch?.dimensions ?? {})).toHaveLength(2);
  });
});
