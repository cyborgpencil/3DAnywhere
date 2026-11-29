import {
  addNodeCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { DEFAULT_SNAP_SETTINGS, detectSketchProfiles, snapPoint } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { createIdleNodeController } from './idleController';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setupOpenChainStore(lockLastSegment: boolean) {
  const doc = createDocument();
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
    id: 'sketch-1',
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
  store.dispatchBatch('Init open chain', [
    addNodeCommand(sketch),
    setActiveSketchCommand('sketch-1'),
    addSketchEntityCommand('sketch-1', {
      id: 'a',
      kind: 'point',
      xMm: -38,
      yMm: 93,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'b',
      kind: 'point',
      xMm: 72,
      yMm: 93,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'c',
      kind: 'point',
      xMm: 102,
      yMm: 53,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'd',
      kind: 'point',
      xMm: -8,
      yMm: 53,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'e',
      kind: 'point',
      xMm: -41,
      yMm: 66,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'a',
      endPointId: 'b',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l2',
      kind: 'line',
      startPointId: 'b',
      endPointId: 'c',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l3',
      kind: 'line',
      startPointId: 'c',
      endPointId: 'd',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l4',
      kind: 'line',
      startPointId: 'd',
      endPointId: 'e',
      construction: false,
    }),
    addSketchDimensionCommand('sketch-1', {
      id: 'dim-l4',
      kind: 'length',
      entityIds: ['l4'],
      value: 35.48,
      locked: lockLastSegment,
      reference: false,
      labelOffsetMm: { x: 0, y: 4 },
    }),
  ]);
  const controller = createIdleNodeController({
    store,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sketch-1') ?? null,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 4,
        options,
      }),
    getViewScalePxPerMm: () => 4,
  });
  return { store, controller };
}

describe('close-gap Option A and idle node selection/drag', () => {
  it('selects an open end, snaps onto partner open end, merges on release without Apply, and undoes cleanly', () => {
    const { store, controller } = setupOpenChainStore(false);
    const initialSketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!initialSketch) {
      throw new Error('Missing sketch');
    }
    expect(detectSketchProfiles(initialSketch).openShapeStatus).toBe('Shape is open · 2 open ends');

    // Dragging without selecting first does nothing
    controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    controller.handleInput({
      kind: 'dragEnd',
      position: { x: -38, y: 93 },
      start: { x: -41, y: 66 },
      delta: { x: 3, y: 27 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(getSketchNode(store.getDocument(), 'sketch-1')?.entities['e']).toMatchObject({
      xMm: -41,
      yMm: 66,
    });

    // Tap open end 'e' to select
    controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(controller.getSnapshot().selectedPointId).toBe('e');
    expect(controller.canDragSelectionAt({ x: -41, y: 66 })).toBe(true);
    expect(controller.canDragSelectionAt({ x: 200, y: 200 })).toBe(false);

    // Drag 'e' near 'a' (-38, 93) -> snaps 'Snap · node · closes'
    controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    controller.handleInput({
      kind: 'dragMove',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 3.5, y: 26.6 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(controller.getSnapshot().dragState?.snap).toMatchObject({
      kind: 'point',
      targetId: 'a',
      label: 'Snap · node · closes',
      closesLoop: true,
    });

    // Release -> merges e into a, updates unlocked dim-l4 to 50.00 (still unlocked), closes shape
    controller.handleInput({
      kind: 'dragEnd',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 6,
    });
    expect(controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'merged',
      closedShape: true,
      unlockedDimensionIds: [],
    });

    const mergedSketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!mergedSketch) {
      throw new Error('Missing merged sketch');
    }
    expect(mergedSketch.entities['e']).toBeUndefined();
    expect(mergedSketch.entities['l4']).toMatchObject({ startPointId: 'd', endPointId: 'a' });
    expect(mergedSketch.dimensions['dim-l4']).toMatchObject({ value: 50, locked: false });
    const analysis = detectSketchProfiles(mergedSketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');

    // Undo restores open chain cleanly
    expect(store.undo()).toBe('document');
    expect(getSketchNode(store.getDocument(), 'sketch-1')?.entities['e']).toBeDefined();
  });

  it('unlocks a locked incident segment when dragging its node and moves node cleanly', () => {
    const { store, controller } = setupOpenChainStore(true);
    controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(controller.getSnapshot().dragState?.willUnlockDimensionIds).toEqual(['dim-l4']);

    controller.handleInput({
      kind: 'dragEnd',
      position: { x: -40, y: 75 },
      start: { x: -41, y: 66 },
      delta: { x: 1, y: 9 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });

    expect(controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'moved',
      unlockedDimensionIds: ['dim-l4'],
    });
    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    expect(sketch?.entities['e']).toMatchObject({ xMm: -40, yMm: 75 });
    expect(sketch?.dimensions['dim-l4']?.locked).toBe(false);
    expect(sketch?.dimensions['dim-l4']?.value).toBeCloseTo(38.833, 2);

    // Tapping empty space clears selection; dragCancel does not mutate document
    controller.handleInput({
      kind: 'tap',
      position: { x: 250, y: 250 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(controller.getSnapshot().selectedPointId).toBeNull();
  });

  it('tracks hoveredPointId on hover and clears it on hoverEnd', () => {
    const { controller } = setupOpenChainStore(false);
    expect(controller.getSnapshot().hoveredPointId).toBeNull();

    controller.handleInput({
      kind: 'hover',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(controller.getSnapshot().hoveredPointId).toBe('e');

    controller.handleInput({
      kind: 'hover',
      position: { x: 200, y: 200 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(controller.getSnapshot().hoveredPointId).toBeNull();

    controller.handleInput({
      kind: 'hover',
      position: { x: -38, y: 93 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(controller.getSnapshot().hoveredPointId).toBe('a');

    controller.handleInput({ kind: 'hoverEnd', timestampMs: 4 });
    expect(controller.getSnapshot().hoveredPointId).toBeNull();
  });
});
