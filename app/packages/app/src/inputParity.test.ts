import { getSketchNode, type InputModifiers, type ProjectDocument } from '@3da/core';
import type { RawPointerDevice, RawPointerPhase, RawPointerSample } from '@3da/input';
import { detectSketchProfiles } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { LINE_TOOL_ID, RECT_TOOL_ID } from '../../features/sketch/src/index';
import { createAppRuntime, type AppRuntime } from './runtime';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

// Canvas 752x835 -> center (376, 417), 4 CSS px/mm, Y up.
function toScreen(xMm: number, yMm: number): { readonly x: number; readonly y: number } {
  return { x: 376 + xMm * 4, y: 417 - yMm * 4 };
}

function sample(
  device: RawPointerDevice,
  phase: RawPointerPhase,
  xMm: number,
  yMm: number,
  timestampMs: number,
  extra?: Partial<RawPointerSample>,
): RawPointerSample {
  return {
    pointerId: 1,
    device,
    phase,
    position: toScreen(xMm, yMm),
    button: phase === 'move' || phase === 'leave' ? -1 : 0,
    buttons: phase === 'down' || phase === 'move' ? 1 : 0,
    modifiers: NO_MODS,
    timestampMs,
    ...extra,
  };
}

function driveSamples(runtime: AppRuntime, samples: readonly RawPointerSample[]): void {
  for (const s of samples) {
    for (const intent of runtime.normalizer.handlePointer(s)) {
      runtime.dispatchIntent(intent);
    }
  }
}

function runRectParity(device: RawPointerDevice): ProjectDocument {
  const runtime = createAppRuntime();
  runtime.resetForTest({ deterministicIds: true, withActiveSketch: true });
  runtime.toolManager.activate(RECT_TOOL_ID);

  if (device === 'mouse' || device === 'pen') {
    driveSamples(runtime, [sample(device, 'move', 0, 0, 5, { buttons: 0 })]);
  }
  driveSamples(runtime, [
    sample(device, 'down', 0, 0, 10),
    sample(device, 'move', 30, 20, 20),
    sample(device, 'move', 60, 40, 30),
    sample(device, 'up', 60, 40, 40, { buttons: 0 }),
  ]);
  runtime.toolManager.setParam('width', 60);
  runtime.toolManager.setParam('height', 40);
  runtime.toolManager.apply();
  return runtime.store.getDocument();
}

function runLineLoopParity(device: RawPointerDevice): ProjectDocument {
  const runtime = createAppRuntime();
  runtime.resetForTest({ deterministicIds: true, withActiveSketch: true });
  runtime.toolManager.activate(LINE_TOOL_ID);

  const pts: readonly (readonly [number, number])[] = [
    [-55, 105],
    [-15, 105],
    [-15, 75],
    [-70, 75],
    [-55, 105],
  ];
  let t = 10;
  for (const [xMm, yMm] of pts) {
    driveSamples(runtime, [
      sample(device, 'down', xMm, yMm, t),
      sample(device, 'up', xMm, yMm, t + 10, { buttons: 0 }),
    ]);
    t += 400; // keep > doubleTap interval
  }
  runtime.toolManager.apply();
  return runtime.store.getDocument();
}

function runCloseGapOptionAParity(device: RawPointerDevice): {
  readonly doc: ProjectDocument;
  readonly viewGestureCount: number;
} {
  const runtime = createAppRuntime();
  runtime.resetForTest({ deterministicIds: true, withActiveSketch: true });
  runtime.toolManager.activate(LINE_TOOL_ID);

  // Create an open 4-segment chain first
  const openPts: readonly (readonly [number, number])[] = [
    [-38, 93],
    [72, 93],
    [102, 53],
    [-8, 53],
    [-41, 66],
  ];
  let t = 10;
  for (const [xMm, yMm] of openPts) {
    driveSamples(runtime, [
      sample(device, 'down', xMm, yMm, t),
      sample(device, 'up', xMm, yMm, t + 10, { buttons: 0 }),
    ]);
    t += 400;
  }
  runtime.toolManager.apply();
  runtime.toolManager.deactivate();

  // No tool active: tap open end (-41, 66), then drag to partner open end (-38, 93)
  driveSamples(runtime, [
    sample(device, 'down', -41, 66, t),
    sample(device, 'up', -41, 66, t + 10, { buttons: 0 }),
    sample(device, 'down', -41, 66, t + 400),
    sample(device, 'move', -39, 80, t + 410),
    sample(device, 'move', -38, 93, t + 420),
    sample(device, 'up', -38, 93, t + 430, { buttons: 0 }),
  ]);

  // Dragging empty space with touch orbits without changing document
  const beforeEmptyDrag = JSON.stringify(runtime.store.getDocument());
  driveSamples(runtime, [
    sample(device, 'down', 200, 200, t + 900),
    sample(device, 'move', 230, 210, t + 920),
    sample(device, 'up', 230, 210, t + 940, { buttons: 0 }),
  ]);
  expect(JSON.stringify(runtime.store.getDocument())).toBe(beforeEmptyDrag);

  return {
    doc: runtime.store.getDocument(),
    viewGestureCount: runtime.getHarnessCounts().viewGestureCount,
  };
}

describe('unit-level input parity for Step 1 sketch journeys', () => {
  it('produces identical closed rectangle documents across mouse, touch, and pen', () => {
    const mouseDoc = runRectParity('mouse');
    const touchDoc = runRectParity('touch');
    const penDoc = runRectParity('pen');

    expect(mouseDoc).toEqual(touchDoc);
    expect(penDoc).toEqual(touchDoc);

    const sketch = getSketchNode(mouseDoc, mouseDoc.activeSketchId ?? '');
    if (!sketch) {
      throw new Error('Expected active sketch');
    }
    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');
  });

  it('produces identical closed line-loop documents across mouse, touch, and pen', () => {
    const mouseDoc = runLineLoopParity('mouse');
    const touchDoc = runLineLoopParity('touch');
    const penDoc = runLineLoopParity('pen');

    expect(mouseDoc).toEqual(touchDoc);
    expect(penDoc).toEqual(touchDoc);

    const sketch = getSketchNode(mouseDoc, mouseDoc.activeSketchId ?? '');
    if (!sketch) {
      throw new Error('Expected active sketch');
    }
    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');
    // Closing segment length is locked
    expect(Object.values(sketch.dimensions)).toHaveLength(1);
    expect(Object.values(sketch.dimensions)[0]?.locked).toBe(true);
  });

  it('produces identical Option A close-gap documents across mouse, touch, and pen', () => {
    const mouseRes = runCloseGapOptionAParity('mouse');
    const touchRes = runCloseGapOptionAParity('touch');
    const penRes = runCloseGapOptionAParity('pen');

    expect(mouseRes.doc).toEqual(touchRes.doc);
    expect(penRes.doc).toEqual(touchRes.doc);
    expect(touchRes.viewGestureCount).toBeGreaterThan(0);

    const sketch = getSketchNode(touchRes.doc, touchRes.doc.activeSketchId ?? '');
    if (!sketch) {
      throw new Error('Expected active sketch');
    }
    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');
  });
});
