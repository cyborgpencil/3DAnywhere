import { describe, expect, it, vi } from 'vitest';
import {
  addNodeCommand,
  applyViewGestureToCamera,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createDummyPointTool,
  createSessionUndoStack,
  createToolManager,
  createToolRegistry,
  DUMMY_POINT_TOOL_ID,
  getSketchNode,
  setActiveSketchCommand,
  type Command,
  type InputModifiers,
  type SketchNode,
  type Tool,
  type ToolEvent,
} from '../index';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function makeSeqIds(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function setupStoreWithSketch() {
  const nextId = makeSeqIds();
  const doc = createDocument({ idGenerator: nextId });
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane');
  if (!planeId) {
    throw new Error('Expected base plane');
  }
  const sketchId = nextId();
  const sketch: SketchNode = {
    id: sketchId,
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
  store.dispatchBatch('Init Sketch 1', [addNodeCommand(sketch), setActiveSketchCommand(sketchId)]);
  return { store, sketchId, nextId };
}

function tap(x: number, y: number, timestampMs = 10): ToolEvent {
  return { kind: 'tap', position: { x, y }, modifiers: NO_MODS, timestampMs };
}

describe('ToolRegistry', () => {
  it('registers tools, prevents duplicate ids, and sorts by rail order', () => {
    const dummy = createDummyPointTool();
    const toolB: Tool = {
      id: 'sketch.line',
      label: 'Line',
      modes: ['sketch'],
      rail: { group: 'right-upper', icon: 'line', order: 20 },
      params: [],
      start: dummy.start,
    };
    const toolA: Tool = {
      id: 'sketch.node',
      label: 'Node',
      modes: ['sketch', '3d-view'],
      rail: { group: 'right-upper', icon: 'node', order: 10 },
      params: [],
      start: dummy.start,
    };

    const registry = createToolRegistry([toolB, toolA]);
    registry.register(dummy);

    expect(registry.get('sketch.line')).toBe(toolB);
    expect(registry.listByRailGroup('sketch', 'right-upper').map((t) => t.id)).toEqual([
      'sketch.node',
      'sketch.line',
    ]);
    expect(registry.listForMode('3d-view').map((t) => t.id)).toEqual(['sketch.node']);
    expect(() => {
      registry.register(toolA);
    }).toThrow(/already registered/);

    expect(registry.unregister(dummy.id)).toBe(true);
    expect(registry.get(dummy.id)).toBeUndefined();
  });
});

describe('ToolManager and DummyPointTool lifecycle', () => {
  it('supports hover preview, tap/drag placement, session step-back, single-tx Apply, Cancel, and undo/redo', () => {
    const { store, sketchId, nextId } = setupStoreWithSketch();
    const registry = createToolRegistry([createDummyPointTool()]);
    const manager = createToolManager({
      store,
      registry,
      nextId,
      projectToSketch: (pt) => ({ x: pt.x / 4, y: -pt.y / 4 }),
    });

    const listener = vi.fn();
    const unsub = manager.subscribe(listener);

    expect(manager.activate(DUMMY_POINT_TOOL_ID)).toEqual({
      status: 'activated',
      toolId: DUMMY_POINT_TOOL_ID,
    });
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Hover creates transient preview without dirtying canLeave
    manager.handleInput({
      kind: 'hover',
      position: { x: 20, y: -20 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.getSnapshot().canLeave).toBe('ok');
    expect(manager.getSnapshot().preview?.points).toEqual([
      { id: 'hover-preview', positionMm: { x: 5, y: 5 }, style: 'hover' },
    ]);

    // Place 2 taps and step back the 2nd
    manager.handleInput(tap(40, -40, 10)); // (10, 10)
    manager.handleInput(tap(80, -80, 20)); // (20, 20)
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().preview?.points).toHaveLength(1);

    // Step forward restores (20, 20), then step back again before drag
    expect(manager.stepForward()).toBe('session');
    expect(manager.getSnapshot().preview?.points).toHaveLength(2);
    expect(manager.stepBack()).toBe('session');

    // Drag places a point at dragEnd
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 0, y: 0 },
      start: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 30,
    });
    manager.handleInput({
      kind: 'dragMove',
      position: { x: 60, y: -20 },
      start: { x: 0, y: 0 },
      delta: { x: 60, y: -20 },
      modifiers: NO_MODS,
      timestampMs: 35,
    });
    manager.handleInput({
      kind: 'dragEnd',
      position: { x: -80, y: 40 },
      start: { x: 0, y: 0 },
      delta: { x: -140, y: 60 },
      modifiers: NO_MODS,
      timestampMs: 40,
    });

    // Document must remain untouched before Apply
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      0,
    );

    // Apply commits all points in one undoable batch and keeps the tool active
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(DUMMY_POINT_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const entitiesAfterApply = Object.values(
      getSketchNode(store.getDocument(), sketchId)?.entities ?? {},
    );
    expect(entitiesAfterApply).toEqual([
      { id: 'id-8', kind: 'point', xMm: 10, yMm: 10, construction: false },
      { id: 'id-9', kind: 'point', xMm: -20, yMm: -10, construction: false },
    ]);

    // Cancel discards unapplied points and leaves document untouched
    manager.handleInput(tap(120, 120, 50));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      2,
    );

    // Document undo reverts the entire applied batch in one step
    expect(manager.stepBack()).toBe('document');
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      0,
    );
    expect(manager.stepForward()).toBe('document');
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      2,
    );

    expect(listener).toHaveBeenCalled();
    unsub();
  });

  it('guards leaving a dirty session unless force apply/discard is specified', () => {
    const { store, sketchId, nextId } = setupStoreWithSketch();
    const otherTool: Tool = {
      id: 'sketch.other',
      label: 'Other',
      modes: ['sketch'],
      rail: { group: 'right-upper', icon: 'other', order: 1 },
      params: [],
      start: () => ({
        onInput: () => {},
        preview: () => null,
        apply: (): readonly Command[] => [],
        cancel: () => {},
        canLeave: () => 'ok',
      }),
    };
    const registry = createToolRegistry([createDummyPointTool(), otherTool]);
    const manager = createToolManager({ store, registry, nextId });

    manager.activate(DUMMY_POINT_TOOL_ID);
    manager.handleInput(tap(12, 34));

    expect(manager.deactivate()).toEqual({
      status: 'needs-apply-or-discard',
      activeToolId: DUMMY_POINT_TOOL_ID,
    });
    expect(manager.activate('sketch.other')).toEqual({
      status: 'needs-apply-or-discard',
      activeToolId: DUMMY_POINT_TOOL_ID,
    });

    // Force apply commits before switching
    expect(manager.activate('sketch.other', { force: 'apply' })).toEqual({
      status: 'activated',
      toolId: 'sketch.other',
    });
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      1,
    );

    // Force discard drops work
    manager.activate(DUMMY_POINT_TOOL_ID);
    manager.handleInput(tap(56, 78));
    expect(manager.deactivate({ force: 'discard' })).toEqual({ status: 'deactivated' });
    expect(Object.keys(getSketchNode(store.getDocument(), sketchId)?.entities ?? {})).toHaveLength(
      1,
    );
  });

  it('handles session-cancelled when an exhausted session undo cancels the session', () => {
    const { store, nextId } = setupStoreWithSketch();
    let cancelled = false;
    const cancelOnExhaustedTool: Tool = {
      id: 'test.cancel-on-exhausted',
      label: 'Cancel On Exhausted',
      modes: ['sketch'],
      rail: { group: 'hidden', icon: 'test', order: 1 },
      params: [],
      start: () => {
        const stack = createSessionUndoStack(
          { count: 0 },
          {
            onExhausted: () => {
              cancelled = true;
            },
          },
        );
        return {
          onInput: (e) => {
            if (e.kind === 'tap') {
              stack.push('step', (d) => {
                d.count += 1;
              });
            }
          },
          preview: () => null,
          apply: () => [],
          cancel: () => {
            stack.reset({ count: 0 });
          },
          canLeave: () => (stack.getState().count > 0 ? 'needs-apply-or-discard' : 'ok'),
          undoHandler: stack.asHandler(),
        };
      },
    };

    const registry = createToolRegistry([cancelOnExhaustedTool]);
    const manager = createToolManager({ store, registry, nextId });
    manager.activate('test.cancel-on-exhausted');

    expect(manager.stepBack()).toBe('session-cancelled');
    expect(cancelled).toBe(true);
    expect(manager.getActiveTool()?.id).toBe('test.cancel-on-exhausted');
  });
});

describe('applyViewGestureToCamera', () => {
  it('updates camera position/target/zoom without touching any document', () => {
    const initial = createDefaultCamera();
    const panned = applyViewGestureToCamera(initial, {
      kind: 'pan',
      delta: { x: 20, y: 10 },
      center: { x: 100, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(panned.position.x).toBe(-20);
    expect(panned.position.y).toBe(10);
    expect(panned.target.x).toBe(-20);

    const zoomed = applyViewGestureToCamera(panned, {
      kind: 'zoom',
      scaleFactor: 2,
      center: { x: 100, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(zoomed.zoom).toBe(2);

    const orbited = applyViewGestureToCamera(zoomed, {
      kind: 'orbit',
      delta: { x: 100, y: 0 },
      position: { x: 100, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(orbited.position.x).not.toBe(zoomed.position.x);
    expect(orbited.position.z).not.toBe(zoomed.position.z);

    const pitched = applyViewGestureToCamera(zoomed, {
      kind: 'orbit',
      delta: { x: 0, y: 80 },
      position: { x: 100, y: 100 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(pitched.position.y).not.toBe(zoomed.position.y);
    expect(pitched.up.z).not.toBe(zoomed.up.z);
  });
});
