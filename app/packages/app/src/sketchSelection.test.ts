import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type CameraState,
  type ToolEvent,
} from '@3da/core';
import { createSketchSelection } from './sketchSelection';

const CAMERA: CameraState = {
  position: { x: 0, y: 0, z: 200 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  projection: 'orthographic',
  zoom: 1,
};

function tapEvent(
  x: number,
  y: number,
  opts?: { readonly shift?: boolean; readonly ctrl?: boolean },
): ToolEvent {
  return {
    kind: 'tap',
    position: { x, y },
    modifiers: {
      shift: opts?.shift ?? false,
      ctrl: opts?.ctrl ?? false,
      alt: false,
      meta: false,
    },
    timestampMs: 1000,
  };
}

describe('createSketchSelection select tools & select linked (B3)', () => {
  it('supports Shift add, Ctrl subtract, and double-tap/click select linked chain', () => {
    const store = createDocumentStore(createDocument({ name: 'Test' }));
    store.dispatch(createSketchCommand({ id: 'sk-1' }));
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: -20,
        yMm: 0,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p2',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p3',
        kind: 'point',
        xMm: 20,
        yMm: 0,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'l2',
        kind: 'line',
        startPointId: 'p2',
        endPointId: 'p3',
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p4',
        kind: 'point',
        xMm: -20,
        yMm: 30,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p5',
        kind: 'point',
        xMm: 20,
        yMm: 30,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'l3',
        kind: 'line',
        startPointId: 'p4',
        endPointId: 'p5',
        construction: false,
      }),
    );

    // Canvas center is (400, 300), scale ~ 4 px/mm:
    // l1 is centered at (-10, 0) -> px (360, 300); l3 is centered at (0, 30) -> px (400, 180)
    let now = 1000;
    const selection = createSketchSelection({
      getDocument: () => store.getDocument(),
      getCamera: () => CAMERA,
      getCanvasSize: () => ({ width: 800, height: 600 }),
      getDevice: () => 'mouse',
      getIdlePointId: () => null,
      projectToSketch: (pt) => ({ x: (pt.x - 400) / 4, y: -(pt.y - 300) / 4 }),
      nowMs: () => now,
    });

    // Double-tap/click l1 selects the linked chain (l1 + l2), NOT l3.
    selection.syncTap({ x: 360, y: 300 });
    expect(selection.getSnapshot().entityIds).toEqual(['l1']);
    now = 1150;
    selection.syncTap({ x: 360, y: 300 });
    expect(selection.getSnapshot().entityIds).toEqual(['l1', 'l2']);

    // Shift+tap l3 adds it; Ctrl+tap l1 subtracts it (leaving only l2 and l3).
    expect(selection.handle(tapEvent(400, 180, { shift: true }))).toBe(true);
    expect(selection.getSnapshot().entityIds).toEqual(['l1', 'l2', 'l3']);
    expect(selection.handle(tapEvent(360, 300, { ctrl: true }))).toBe(true);
    expect(selection.getSnapshot().entityIds).toEqual(['l2', 'l3']);
  });
});
