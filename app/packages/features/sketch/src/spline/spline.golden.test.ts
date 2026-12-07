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
import { SPLINE_TOOL_ID, createSplineTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.spline document golden', () => {
  it('commits spline points + SketchSplineEntity and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createSplineTool()]),
      nextId,
    });
    manager.activate(SPLINE_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 12 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 20, y: -8 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 35, y: 6 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    // 4 points + 1 spline entity = 5 entities
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(5);

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
