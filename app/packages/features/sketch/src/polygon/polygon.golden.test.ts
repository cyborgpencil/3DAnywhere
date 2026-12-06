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
import { POLYGON_TOOL_ID, createPolygonTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.polygon document golden', () => {
  it('commits a hexagon with constraints + locked radius dimension and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createPolygonTool()]),
      nextId,
    });
    manager.activate(POLYGON_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 30, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 55, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('radius', 25);
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    // 1 center + 1 construction circle + 6 vertices + 6 edge lines = 14 entities
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(14);
    expect(Object.values(committedSketch?.constraints ?? {})).toHaveLength(11);
    expect(Object.values(committedSketch?.dimensions ?? {})).toHaveLength(1);

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
