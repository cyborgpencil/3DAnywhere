import { describe, expect, it } from 'vitest';
import type { InputModifiers, NormalizedIntent } from '@3da/core';
import {
  createInputNormalizer,
  type RawPointerDevice,
  type RawPointerPhase,
  type RawPointerSample,
} from '../index';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function ptr(
  device: RawPointerDevice,
  phase: RawPointerPhase,
  x: number,
  y: number,
  timestampMs: number,
  extra?: Partial<RawPointerSample>,
): RawPointerSample {
  return {
    pointerId: 1,
    device,
    phase,
    position: { x, y },
    button: phase === 'move' || phase === 'leave' ? -1 : 0,
    buttons: phase === 'down' || phase === 'move' ? (phase === 'move' ? 0 : 1) : 0,
    modifiers: NO_MODS,
    timestampMs,
    ...extra,
  };
}

function runParitySequence(device: RawPointerDevice): readonly NormalizedIntent[] {
  const normalizer = createInputNormalizer();
  const samples: RawPointerSample[] = [
    ptr(device, 'down', 100, 100, 10, { buttons: 1 }),
    ptr(device, 'move', 101, 101, 20, { buttons: 1 }),
    ptr(device, 'up', 101, 101, 30, { buttons: 0 }),
    ptr(device, 'down', 200, 200, 400, { buttons: 1 }),
    ptr(device, 'move', 240, 230, 420, { buttons: 1 }),
    ptr(device, 'move', 270, 250, 440, { buttons: 1 }),
    ptr(device, 'up', 270, 250, 460, { buttons: 0 }),
  ];
  return samples.flatMap((sample) => normalizer.handlePointer(sample));
}

describe('InputNormalizer', () => {
  it('normalizes identical tap/drag sequences across mouse/touch/pen and emits hover only for mouse and pen', () => {
    const mouseIntents = runParitySequence('mouse');
    const touchIntents = runParitySequence('touch');
    const penIntents = runParitySequence('pen');

    expect(mouseIntents).toEqual(touchIntents);
    expect(penIntents).toEqual(touchIntents);
    expect(
      mouseIntents.map((intent) => (intent.channel === 'tool' ? intent.event.kind : null)),
    ).toEqual(['tap', 'dragStart', 'dragMove', 'dragEnd']);

    const normalizer = createInputNormalizer();

    expect(normalizer.handlePointer(ptr('mouse', 'move', 40, 50, 10))).toEqual([
      {
        channel: 'tool',
        event: { kind: 'hover', position: { x: 40, y: 50 }, modifiers: NO_MODS, timestampMs: 10 },
      },
    ]);
    expect(normalizer.handlePointer(ptr('mouse', 'leave', 40, 50, 20))).toEqual([
      { channel: 'tool', event: { kind: 'hoverEnd', timestampMs: 20 } },
    ]);

    expect(normalizer.handlePointer(ptr('pen', 'move', 80, 90, 30))).toEqual([
      {
        channel: 'tool',
        event: { kind: 'hover', position: { x: 80, y: 90 }, modifiers: NO_MODS, timestampMs: 30 },
      },
    ]);
    expect(normalizer.handlePointer(ptr('pen', 'leave', 80, 90, 40))).toEqual([
      { channel: 'tool', event: { kind: 'hoverEnd', timestampMs: 40 } },
    ]);

    expect(normalizer.handlePointer(ptr('touch', 'move', 80, 90, 500))).toEqual([]);
    expect(normalizer.handlePointer(ptr('touch', 'leave', 80, 90, 510))).toEqual([]);
  });

  it('handles desktop Blender/Esc gestures, two-finger pan/zoom, selected-node drag, palm rejection, and doubleTap', () => {
    const normalizer = createInputNormalizer();

    // First finger starts dragging
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 100, 100, 10, { pointerId: 1, buttons: 1 })),
    ).toEqual([]);
    const startDrag = normalizer.handlePointer(
      ptr('touch', 'move', 130, 100, 20, { pointerId: 1, buttons: 1 }),
    );
    expect(startDrag[0]?.channel).toBe('tool');

    // Second finger arrives -> cancels active drag and enters two-finger mode
    const secondDown = normalizer.handlePointer(
      ptr('touch', 'down', 200, 100, 30, { pointerId: 2, buttons: 1 }),
    );
    expect(secondDown).toEqual([
      {
        channel: 'tool',
        event: {
          kind: 'dragCancel',
          position: { x: 130, y: 100 },
          start: { x: 100, y: 100 },
          modifiers: NO_MODS,
          timestampMs: 30,
        },
      },
    ]);

    // Move both fingers apart and right -> pan + zoom on view channel
    const panMove1 = normalizer.handlePointer(
      ptr('touch', 'move', 140, 120, 40, { pointerId: 1, buttons: 1 }),
    );
    const panMove2 = normalizer.handlePointer(
      ptr('touch', 'move', 250, 120, 50, { pointerId: 2, buttons: 1 }),
    );
    const allViewEvents = [...panMove1, ...panMove2];
    expect(allViewEvents.every((i) => i.channel === 'view')).toBe(true);
    expect(allViewEvents.some((i) => i.channel === 'view' && i.event.kind === 'pan')).toBe(true);
    expect(allViewEvents.some((i) => i.channel === 'view' && i.event.kind === 'zoom')).toBe(true);

    // Lift fingers one by one -> no stray tap or drag
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 140, 120, 60, { pointerId: 1, buttons: 0 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'move', 260, 130, 70, { pointerId: 2, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 260, 130, 80, { pointerId: 2, buttons: 0 })),
    ).toEqual([]);

    // Next fresh touch tap works normally
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 50, 50, 90, { pointerId: 3, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 50, 50, 100, { pointerId: 3, buttons: 0 })),
    ).toHaveLength(1);

    // Desktop middle-drag orbit, Shift+middle pan, wheel, and Ctrl+wheel pinch zoom
    const desktopNorm = createInputNormalizer();
    expect(
      desktopNorm.handlePointer(ptr('mouse', 'down', 100, 100, 10, { button: 1, buttons: 4 })),
    ).toEqual([]);
    expect(
      desktopNorm.handlePointer(ptr('mouse', 'move', 120, 110, 20, { button: -1, buttons: 4 })),
    ).toEqual([
      {
        channel: 'view',
        event: {
          kind: 'orbit',
          delta: { x: 20, y: 10 },
          position: { x: 120, y: 110 },
          modifiers: NO_MODS,
          timestampMs: 20,
        },
      },
    ]);
    expect(
      desktopNorm.handlePointer(ptr('mouse', 'up', 120, 110, 30, { button: 1, buttons: 0 })),
    ).toEqual([]);

    const shiftMods: InputModifiers = { ...NO_MODS, shift: true };
    desktopNorm.handlePointer(
      ptr('mouse', 'down', 100, 100, 40, { button: 1, buttons: 4, modifiers: shiftMods }),
    );
    expect(
      desktopNorm.handlePointer(
        ptr('mouse', 'move', 115, 105, 50, { button: -1, buttons: 4, modifiers: shiftMods }),
      ),
    ).toEqual([
      {
        channel: 'view',
        event: {
          kind: 'pan',
          delta: { x: 15, y: 5 },
          center: { x: 115, y: 105 },
          modifiers: shiftMods,
          timestampMs: 50,
        },
      },
    ]);
    desktopNorm.handlePointer(
      ptr('mouse', 'up', 115, 105, 60, { button: 1, buttons: 0, modifiers: shiftMods }),
    );

    const wheel = desktopNorm.handleWheel({
      position: { x: 100, y: 100 },
      deltaX: 0,
      deltaY: -120,
      modifiers: NO_MODS,
      timestampMs: 70,
    });
    expect(wheel).toHaveLength(1);
    expect(wheel[0]?.channel).toBe('view');
    if (wheel[0]?.channel === 'view' && wheel[0].event.kind === 'zoom') {
      expect(wheel[0].event.scaleFactor).toBeGreaterThan(1);
    }

    const pinch = desktopNorm.handleWheel({
      position: { x: 200, y: 150 },
      deltaX: 0,
      deltaY: -60,
      modifiers: { ...NO_MODS, ctrl: true },
      timestampMs: 80,
    });
    expect(pinch).toHaveLength(1);
    expect(pinch[0]?.channel).toBe('view');
    if (
      pinch[0]?.channel === 'view' &&
      pinch[0].event.kind === 'zoom' &&
      wheel[0]?.channel === 'view' &&
      wheel[0].event.kind === 'zoom'
    ) {
      expect(pinch[0].event.center).toEqual({ x: 200, y: 150 });
      expect(pinch[0].event.scaleFactor).toBeGreaterThan(wheel[0].event.scaleFactor);
    }

    // Escape cancels active mouse tool or orbit drag without leaving the tool
    const escNorm = createInputNormalizer();
    escNorm.handlePointer(ptr('mouse', 'down', 10, 10, 10, { buttons: 1 }));
    escNorm.handlePointer(ptr('mouse', 'move', 40, 20, 20, { buttons: 1 }));
    expect(
      escNorm.handleKey({
        key: 'Escape',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 25,
      }),
    ).toEqual([
      {
        channel: 'tool',
        event: {
          kind: 'dragCancel',
          position: { x: 40, y: 20 },
          start: { x: 10, y: 10 },
          modifiers: NO_MODS,
          timestampMs: 25,
        },
      },
    ]);
    expect(escNorm.handlePointer(ptr('mouse', 'move', 60, 20, 30, { buttons: 1 }))).toEqual([]);
    expect(escNorm.handlePointer(ptr('mouse', 'up', 60, 20, 40, { buttons: 0 }))).toEqual([]);

    escNorm.handlePointer(ptr('mouse', 'down', 50, 50, 50, { button: 1, buttons: 4 }));
    escNorm.handlePointer(ptr('mouse', 'move', 80, 60, 60, { button: -1, buttons: 4 }));
    expect(
      escNorm.handleKey({
        key: 'Escape',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 65,
      }),
    ).toEqual([]);
    expect(
      escNorm.handlePointer(ptr('mouse', 'move', 110, 80, 70, { button: -1, buttons: 4 })),
    ).toEqual([]);
    expect(
      escNorm.handlePointer(ptr('mouse', 'up', 110, 80, 80, { button: 1, buttons: 0 })),
    ).toEqual([]);

    // One-finger touch/pen orbit vs mouse left-drag without active tool
    const idleNorm = createInputNormalizer({ hasActiveTool: () => false });
    idleNorm.handlePointer(ptr('touch', 'down', 50, 50, 10, { buttons: 1 }));
    expect(idleNorm.handlePointer(ptr('touch', 'move', 80, 60, 20, { buttons: 1 }))).toEqual([
      {
        channel: 'view',
        event: {
          kind: 'orbit',
          delta: { x: 30, y: 10 },
          position: { x: 80, y: 60 },
          modifiers: NO_MODS,
          timestampMs: 20,
        },
      },
    ]);
    idleNorm.handlePointer(ptr('touch', 'up', 80, 60, 30, { buttons: 0 }));
    idleNorm.handlePointer(ptr('touch', 'down', 50, 50, 40, { buttons: 1 }));
    expect(idleNorm.handlePointer(ptr('touch', 'up', 50, 50, 50, { buttons: 0 }))[0]?.channel).toBe(
      'tool',
    );
    idleNorm.reset();
    idleNorm.handlePointer(ptr('pen', 'down', 50, 50, 35, { buttons: 1 }));
    const penMove = idleNorm.handlePointer(ptr('pen', 'move', 80, 60, 36, { buttons: 1 }));
    expect(penMove).toHaveLength(1);
    expect(penMove[0]).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });
    idleNorm.handlePointer(ptr('pen', 'up', 80, 60, 37, { buttons: 0 }));
    idleNorm.handlePointer(ptr('mouse', 'down', 50, 50, 60, { buttons: 1 }));
    expect(
      idleNorm.handlePointer(ptr('mouse', 'move', 80, 60, 70, { buttons: 1 }))[0]?.channel,
    ).toBe('tool');
    idleNorm.handlePointer(ptr('mouse', 'up', 80, 60, 80, { buttons: 0 }));

    // Selected-node touch drag stays on tool channel
    const selNorm = createInputNormalizer({
      hasActiveTool: () => false,
      canDragSelectionAt: (pos) => Math.hypot(pos.x - 100, pos.y - 100) <= 14,
    });
    selNorm.handlePointer(ptr('touch', 'down', 102, 98, 10, { buttons: 1 }));
    const selMove = selNorm.handlePointer(ptr('touch', 'move', 130, 100, 20, { buttons: 1 }));
    expect(selMove).toHaveLength(1);
    expect(selMove[0]).toMatchObject({ channel: 'tool', event: { kind: 'dragStart' } });
    const selUp = selNorm.handlePointer(ptr('touch', 'up', 130, 100, 30, { buttons: 0 }));
    expect(selUp).toHaveLength(1);
    expect(selUp[0]).toMatchObject({ channel: 'tool', event: { kind: 'dragEnd' } });
    selNorm.handlePointer(ptr('touch', 'down', 300, 300, 40, { buttons: 1 }));
    const emptyMove = selNorm.handlePointer(ptr('touch', 'move', 340, 310, 50, { buttons: 1 }));
    expect(emptyMove).toHaveLength(1);
    expect(emptyMove[0]).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });

    // Palm rejection and cooldown
    const palmNorm = createInputNormalizer({ palmRejectionCooldownMs: 300 });
    palmNorm.handlePointer(ptr('touch', 'down', 10, 10, 10, { pointerId: 10, buttons: 1 }));
    palmNorm.handlePointer(ptr('touch', 'move', 30, 10, 20, { pointerId: 10, buttons: 1 }));
    const penDown = palmNorm.handlePointer(
      ptr('pen', 'down', 100, 100, 30, { pointerId: 2, buttons: 1 }),
    );
    expect(penDown).toEqual([
      {
        channel: 'tool',
        event: {
          kind: 'dragCancel',
          position: { x: 30, y: 10 },
          start: { x: 10, y: 10 },
          modifiers: NO_MODS,
          timestampMs: 30,
        },
      },
    ]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'up', 30, 10, 35, { pointerId: 10, buttons: 0 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'down', 200, 200, 40, { pointerId: 11, buttons: 1 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'up', 200, 200, 45, { pointerId: 11, buttons: 0 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('pen', 'up', 100, 100, 50, { pointerId: 2, buttons: 0 })),
    ).toHaveLength(1);
    palmNorm.handlePointer(ptr('pen', 'leave', 100, 100, 60, { pointerId: 2 }));
    expect(
      palmNorm.handlePointer(ptr('touch', 'down', 200, 200, 260, { pointerId: 12, buttons: 1 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'up', 200, 200, 270, { pointerId: 12, buttons: 0 })),
    ).toEqual([]);
    palmNorm.handlePointer(ptr('pen', 'move', 120, 120, 500, { pointerId: 2, buttons: 0 }));
    expect(
      palmNorm.handlePointer(ptr('touch', 'down', 200, 200, 510, { pointerId: 13, buttons: 1 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'up', 200, 200, 520, { pointerId: 13, buttons: 0 })),
    ).toEqual([]);
    palmNorm.handlePointer(ptr('pen', 'leave', 120, 120, 530, { pointerId: 2 }));
    expect(
      palmNorm.handlePointer(ptr('touch', 'down', 200, 200, 880, { pointerId: 14, buttons: 1 })),
    ).toEqual([]);
    expect(
      palmNorm.handlePointer(ptr('touch', 'up', 200, 200, 890, { pointerId: 14, buttons: 0 })),
    ).toHaveLength(1);

    // Pen side buttons ignored + doubleTap
    const dblNorm = createInputNormalizer();
    expect(
      dblNorm.handlePointer(ptr('pen', 'down', 10, 10, 10, { button: 2, buttons: 2 })),
    ).toEqual([]);
    dblNorm.handlePointer(ptr('mouse', 'down', 50, 50, 100, { buttons: 1 }));
    dblNorm.handlePointer(ptr('mouse', 'up', 50, 50, 110, { buttons: 0 }));
    dblNorm.handlePointer(ptr('mouse', 'down', 52, 52, 200, { buttons: 1 }));
    const secondUp = dblNorm.handlePointer(ptr('mouse', 'up', 52, 52, 210, { buttons: 0 }));
    expect(secondUp.map((i) => (i.channel === 'tool' ? i.event.kind : null))).toEqual([
      'tap',
      'doubleTap',
    ]);

    // View lock: converts orbit drags into pan across touch, pen, mouse middle-drag, and twoFingerDragAction:'orbit' while preserving zoom and active tools
    let viewLocked = true;
    let cameraLocked = false;
    let activeTool = false;
    const lockNorm = createInputNormalizer({
      hasActiveTool: () => activeTool,
      isViewLocked: () => viewLocked,
      isCameraLocked: () => cameraLocked,
    });
    lockNorm.handlePointer(ptr('touch', 'down', 50, 50, 10, { pointerId: 20, buttons: 1 }));
    expect(
      lockNorm.handlePointer(ptr('touch', 'move', 90, 60, 20, { pointerId: 20, buttons: 1 }))[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'pan', delta: { x: 40, y: 10 } } });
    expect(
      lockNorm.handlePointer(ptr('touch', 'up', 90, 60, 30, { pointerId: 20, buttons: 0 })),
    ).toEqual([]);

    lockNorm.handlePointer(ptr('pen', 'down', 50, 50, 40, { pointerId: 21, buttons: 1 }));
    expect(
      lockNorm.handlePointer(ptr('pen', 'move', 90, 60, 50, { pointerId: 21, buttons: 1 }))[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'pan', delta: { x: 40, y: 10 } } });
    lockNorm.handlePointer(ptr('pen', 'up', 90, 60, 60, { pointerId: 21, buttons: 0 }));

    // Active drawing/selection tool keeps tool drag while locked; gizmo camera lock also stays tool
    activeTool = true;
    lockNorm.handlePointer(ptr('touch', 'down', 50, 50, 420, { pointerId: 25, buttons: 1 }));
    expect(
      lockNorm.handlePointer(ptr('touch', 'move', 90, 60, 430, { pointerId: 25, buttons: 1 }))[0],
    ).toMatchObject({ channel: 'tool', event: { kind: 'dragStart' } });
    lockNorm.handlePointer(ptr('touch', 'up', 90, 60, 440, { pointerId: 25, buttons: 0 }));
    activeTool = false;

    cameraLocked = true;
    lockNorm.handlePointer(ptr('touch', 'down', 50, 50, 450, { pointerId: 26, buttons: 1 }));
    expect(
      lockNorm.handlePointer(ptr('touch', 'move', 90, 60, 460, { pointerId: 26, buttons: 1 }))[0],
    ).toMatchObject({ channel: 'tool', event: { kind: 'dragStart' } });
    lockNorm.handlePointer(ptr('touch', 'up', 90, 60, 470, { pointerId: 26, buttons: 0 }));
    cameraLocked = false;

    // Mouse middle-drag pans while locked; Shift+middle still pans
    lockNorm.handlePointer(ptr('mouse', 'down', 100, 100, 500, { button: 1, buttons: 4 }));
    expect(
      lockNorm.handlePointer(ptr('mouse', 'move', 120, 110, 510, { button: -1, buttons: 4 }))[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'pan', delta: { x: 20, y: 10 } } });
    lockNorm.handlePointer(ptr('mouse', 'up', 120, 110, 520, { button: 1, buttons: 0 }));

    lockNorm.handlePointer(
      ptr('mouse', 'down', 100, 100, 530, { button: 1, buttons: 4, modifiers: shiftMods }),
    );
    expect(
      lockNorm.handlePointer(
        ptr('mouse', 'move', 115, 105, 540, { button: -1, buttons: 4, modifiers: shiftMods }),
      )[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'pan' } });
    lockNorm.handlePointer(
      ptr('mouse', 'up', 115, 105, 550, { button: 1, buttons: 0, modifiers: shiftMods }),
    );

    // Two-finger pan/zoom still emit view events (even with twoFingerDragAction:'orbit')
    lockNorm.setConfig({ profiles: { touch: { twoFingerDragAction: 'orbit' } } });
    lockNorm.handlePointer(ptr('touch', 'down', 100, 100, 600, { pointerId: 22, buttons: 1 }));
    lockNorm.handlePointer(ptr('touch', 'down', 180, 100, 605, { pointerId: 23, buttons: 1 }));
    const lockedTwoFinger = lockNorm.handlePointer(
      ptr('touch', 'move', 120, 130, 615, { pointerId: 22, buttons: 1 }),
    );
    expect(lockedTwoFinger.some((i) => i.channel === 'view' && i.event.kind === 'pan')).toBe(true);
    lockNorm.handlePointer(ptr('touch', 'up', 120, 130, 620, { pointerId: 22, buttons: 0 }));
    lockNorm.handlePointer(ptr('touch', 'up', 180, 100, 625, { pointerId: 23, buttons: 0 }));

    // Unlocking restores touch primary drag & mouse middle-drag orbit
    viewLocked = false;
    lockNorm.handlePointer(ptr('touch', 'down', 50, 50, 700, { pointerId: 24, buttons: 1 }));
    expect(
      lockNorm.handlePointer(ptr('touch', 'move', 90, 60, 710, { pointerId: 24, buttons: 1 }))[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });
    lockNorm.handlePointer(ptr('touch', 'up', 90, 60, 720, { pointerId: 24, buttons: 0 }));

    lockNorm.handlePointer(ptr('mouse', 'down', 100, 100, 730, { button: 1, buttons: 4 }));
    expect(
      lockNorm.handlePointer(ptr('mouse', 'move', 120, 110, 740, { button: -1, buttons: 4 }))[0],
    ).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });
    lockNorm.handlePointer(ptr('mouse', 'up', 120, 110, 750, { button: 1, buttons: 0 }));
  });

  it('tracks interaction start, end, and wheel pulses cleanly', () => {
    const changes: boolean[] = [];
    let pulses = 0;
    const norm = createInputNormalizer({
      onInteractionChange: (interacting) => changes.push(interacting),
      onInteractionPulse: () => {
        pulses += 1;
      },
    });

    expect(norm.isInteracting()).toBe(false);
    // Middle-drag orbit emits true past drag threshold and false on pointerup
    norm.handlePointer(ptr('mouse', 'down', 100, 100, 10, { button: 1, buttons: 4 }));
    expect(norm.isInteracting()).toBe(false);
    norm.handlePointer(ptr('mouse', 'move', 120, 110, 20, { button: -1, buttons: 4 }));
    expect(norm.isInteracting()).toBe(true);
    norm.handlePointer(ptr('mouse', 'up', 120, 110, 30, { button: 1, buttons: 0 }));
    expect(norm.isInteracting()).toBe(false);

    // Two-finger touch pan/zoom emits true while active and false when contacts release
    norm.handlePointer(ptr('touch', 'down', 50, 50, 100, { pointerId: 1, buttons: 1 }));
    norm.handlePointer(ptr('touch', 'down', 90, 50, 105, { pointerId: 2, buttons: 1 }));
    expect(norm.isInteracting()).toBe(true);
    norm.handlePointer(ptr('touch', 'up', 90, 50, 115, { pointerId: 2, buttons: 0 }));
    norm.handlePointer(ptr('touch', 'up', 50, 50, 120, { pointerId: 1, buttons: 0 }));
    expect(norm.isInteracting()).toBe(false);

    // Reset clears mid-drag state cleanly
    norm.handlePointer(ptr('mouse', 'down', 100, 100, 200, { button: 1, buttons: 4 }));
    norm.handlePointer(ptr('mouse', 'move', 130, 120, 210, { button: -1, buttons: 4 }));
    expect(norm.isInteracting()).toBe(true);
    norm.reset();
    expect(norm.isInteracting()).toBe(false);

    expect(changes).toEqual([true, false, true, false, true, false]);

    norm.handleWheel({
      position: { x: 100, y: 100 },
      deltaX: 0,
      deltaY: -120,
      modifiers: NO_MODS,
      timestampMs: 300,
    });
    expect(pulses).toBe(1);
  });
});
