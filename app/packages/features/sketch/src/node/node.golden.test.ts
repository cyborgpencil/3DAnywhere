import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { NODE_TOOL_ID, createNodeTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.node document golden', () => {
  it('commits a node with locked origin X/Y dimensions and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createNodeTool()]),
      nextId,
    });
    manager.activate(NODE_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 25, y: 80 },
      modifiers: NO_MODS,
      timestampMs: 10,
    });
    manager.setParam('x', 25);
    manager.setParam('y', 85);
    expect(manager.apply()).toBe(true);

    const committedDoc = store.getDocument();
    const committedSketch = committedDoc.nodes['golden-sketch'];
    expect(committedSketch?.kind).toBe('sketch');
    if (committedSketch?.kind === 'sketch') {
      expect(committedSketch.entities).toEqual({
        'golden-7': {
          id: 'golden-7',
          kind: 'point',
          xMm: 25,
          yMm: 85,
          construction: false,
        },
      });
      expect(committedSketch.dimensions).toEqual({
        'golden-8': {
          id: 'golden-8',
          kind: 'distance-x',
          entityIds: ['golden-7'],
          value: 25,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: -8 },
        },
        'golden-9': {
          id: 'golden-9',
          kind: 'distance-y',
          entityIds: ['golden-7'],
          value: 85,
          locked: true,
          reference: false,
          labelOffsetMm: { x: -12, y: 0 },
        },
      });
    }

    const committedJson = JSON.stringify(committedDoc);
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
