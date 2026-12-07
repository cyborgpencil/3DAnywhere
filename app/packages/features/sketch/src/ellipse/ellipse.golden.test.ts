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
import { ELLIPSE_TOOL_ID, createEllipseTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.ellipse document golden', () => {
  it('commits a SketchEllipseEntity + center point and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createEllipseTool()]),
      nextId,
    });
    manager.activate(ELLIPSE_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 30, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 58, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.setParam('major', 60);
    manager.setParam('minor', 32);
    manager.setParam('angle', 20);
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    expect(Object.values(committedSketch?.entities ?? {})).toHaveLength(2);
    const el = Object.values(committedSketch?.entities ?? {}).find((e) => e.kind === 'ellipse');
    expect(el).toMatchObject({
      kind: 'ellipse',
      majorRadiusMm: 30,
      minorRadiusMm: 16,
      angleDeg: 20,
      construction: false,
    });

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
