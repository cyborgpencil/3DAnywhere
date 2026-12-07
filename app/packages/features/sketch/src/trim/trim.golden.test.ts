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
import { TRIM_TOOL_ID, createTrimTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('sketch.trim document golden', () => {
  it('trims crossing line + circle-to-arc, round-trips through .3da, and reverses on undo/redo', () => {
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
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        cir1: {
          id: 'cir1',
          kind: 'circle',
          centerPointId: 'p0',
          diameterMm: 20,
          construction: false,
        },
        px1: { id: 'px1', kind: 'point', xMm: -20, yMm: 0, construction: false },
        px2: { id: 'px2', kind: 'point', xMm: 20, yMm: 0, construction: false },
        lh: { id: 'lh', kind: 'line', startPointId: 'px1', endPointId: 'px2', construction: false },
        py1: { id: 'py1', kind: 'point', xMm: 0, yMm: -20, construction: false },
        py2: { id: 'py2', kind: 'point', xMm: 0, yMm: 20, construction: false },
        lv: { id: 'lv', kind: 'line', startPointId: 'py1', endPointId: 'py2', construction: false },
      },
      dimensions: {},
      constraints: {},
    };
    store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('golden-sketch')]);
    const baselineDoc = structuredClone(store.getDocument());

    const manager = createToolManager({
      store,
      registry: createToolRegistry([createTrimTool()]),
      nextId,
      projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
      pick: (pt) =>
        pickSketchEntity(getSketchNode(store.getDocument(), 'golden-sketch') ?? null, pt, 4),
    });
    manager.activate(TRIM_TOOL_ID);
    // Trim overhang on lh left of circle (near x=-16)
    manager.handleInput({
      kind: 'tap',
      position: { x: -16, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    // Trim circle quadrant near (7.07, 7.07) -> arc
    manager.handleInput({
      kind: 'tap',
      position: { x: 7.07, y: 7.07 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.deactivate();

    const editedDoc = structuredClone(store.getDocument());
    const bytes = packProjectArchive({ document: editedDoc });
    const unpacked = unpackProjectArchive(bytes);
    expect(unpacked.document).toEqual(editedDoc);
    const skAfter = getSketchNode(editedDoc, 'golden-sketch');
    expect(skAfter?.entities['cir1']).toBeUndefined();
    expect(Object.values(skAfter?.entities ?? {}).some((e) => e.kind === 'arc')).toBe(true);

    // Undo both trim steps -> exact baseline; Redo twice -> exact edited state
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(baselineDoc);

    expect(store.redo()).toBe('document');
    expect(store.redo()).toBe('document');
    expect(store.getDocument()).toEqual(editedDoc);
  });
});
