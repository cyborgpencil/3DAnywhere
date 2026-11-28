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
import { LINE_TOOL_ID, createLineTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs: number) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

describe('sketch.line document golden', () => {
  it('commits a deterministic closed triangle loop and reverses cleanly on undo/redo', () => {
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
      registry: createToolRegistry([createLineTool()]),
      nextId,
      snap: (pt, options) => {
        const extra = options?.extraPoints?.find(
          (e) => Math.hypot(e.positionMm.x - pt.x, e.positionMm.y - pt.y) < 3,
        );
        if (extra) {
          return {
            positionMm: extra.positionMm,
            kind: 'point',
            label: extra.label,
            closesLoop: extra.closesLoop,
          };
        }
        return { positionMm: pt, kind: 'none' };
      },
    });
    manager.activate(LINE_TOOL_ID);
    manager.handleInput(tap(0, 0, 1));
    manager.handleInput(tap(40, 0, 2));
    manager.handleInput(tap(40, 30, 3));
    manager.handleInput(tap(0, 0, 4));
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'golden-sketch');
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(6); // 3 points + 3 lines
    expect(Object.values(committedSketch?.dimensions ?? {})).toEqual([
      {
        id: 'golden-13',
        kind: 'length',
        entityIds: ['golden-12'],
        value: 50,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 20, y: 19 },
      },
    ]);

    const committedJson = JSON.stringify(store.getDocument());
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
