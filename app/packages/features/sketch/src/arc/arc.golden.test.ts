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
import { ARC_TOOL_ID, createArcTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.arc document golden', () => {
  it('commits a 3-point arc with locked radius and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createArcTool()]),
      nextId,
    });
    manager.activate(ARC_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 65, y: 75 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 107, y: 75 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('radius', 25);
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(4);
    expect(Object.values(committedSketch?.dimensions ?? {})[0]).toMatchObject({
      kind: 'radius',
      value: 25,
      locked: true,
    });

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
