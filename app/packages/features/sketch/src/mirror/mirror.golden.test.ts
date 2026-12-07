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
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import { pickSketchEntity } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { MIRROR_TOOL_ID, createMirrorTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.mirror document golden', () => {
  it('commits mirrored line + symmetric constraints, round-trips through .3da, and reverses on undo/redo', () => {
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
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 10, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 10, yMm: 20, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        ax1: { id: 'ax1', kind: 'point', xMm: 0, yMm: -30, construction: true },
        ax2: { id: 'ax2', kind: 'point', xMm: 0, yMm: 30, construction: true },
        axLine: {
          id: 'axLine',
          kind: 'line',
          startPointId: 'ax1',
          endPointId: 'ax2',
          construction: true,
        },
      },
      dimensions: {},
      constraints: {},
    };
    store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('golden-sketch')]);
    const baselineJson = JSON.stringify(store.getDocument());

    const manager = createToolManager({
      store,
      registry: createToolRegistry([createMirrorTool()]),
      nextId,
      pick: (pt) =>
        pickSketchEntity(getSketchNode(store.getDocument(), 'golden-sketch') ?? null, pt, 4),
    });
    manager.activate(MIRROR_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.setParam('pickStep', 'axis');
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.apply()).toBe(true);

    const committedDoc = store.getDocument();
    const committedSketch = getSketchNode(committedDoc, 'golden-sketch');
    expect(Object.keys(committedSketch?.entities ?? {})).toHaveLength(9);
    expect(Object.values(committedSketch?.constraints ?? {})).toHaveLength(2);

    // .3da archive round trip preserves mirrored entities & symmetric constraints
    const bytes = packProjectArchive({ document: committedDoc });
    const unpacked = unpackProjectArchive(bytes);
    expect(unpacked.document).toEqual(committedDoc);

    const committedJson = JSON.stringify(committedDoc);
    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
