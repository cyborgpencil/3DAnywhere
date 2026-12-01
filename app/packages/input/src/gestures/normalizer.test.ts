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
  it('normalizes identical tap and drag sequences into identical ToolEvents across mouse, touch, and pen', () => {
    const mouseIntents = runParitySequence('mouse');
    const touchIntents = runParitySequence('touch');
    const penIntents = runParitySequence('pen');

    expect(mouseIntents).toEqual(touchIntents);
    expect(penIntents).toEqual(touchIntents);
    expect(
      mouseIntents.map((intent) => (intent.channel === 'tool' ? intent.event.kind : null)),
    ).toEqual(['tap', 'dragStart', 'dragMove', 'dragEnd']);
  });

  it('emits hover and hoverEnd only for mouse and pen, never for touch', () => {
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

  it('keeps two-finger pan and zoom as view gestures and suppresses stray taps on staggered lift', () => {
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
  });

  it('maps mouse middle-drag to orbit, Shift+middle-drag to pan, and wheel to zoom', () => {
    const normalizer = createInputNormalizer();

    expect(
      normalizer.handlePointer(ptr('mouse', 'down', 100, 100, 10, { button: 1, buttons: 4 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('mouse', 'move', 120, 110, 20, { button: -1, buttons: 4 })),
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
      normalizer.handlePointer(ptr('mouse', 'up', 120, 110, 30, { button: 1, buttons: 0 })),
    ).toEqual([]);

    const shiftMods: InputModifiers = { ...NO_MODS, shift: true };
    normalizer.handlePointer(
      ptr('mouse', 'down', 100, 100, 40, { button: 1, buttons: 4, modifiers: shiftMods }),
    );
    expect(
      normalizer.handlePointer(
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
    normalizer.handlePointer(
      ptr('mouse', 'up', 115, 105, 60, { button: 1, buttons: 0, modifiers: shiftMods }),
    );

    const wheel = normalizer.handleWheel({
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

    // Trackpad pinch (Ctrl+wheel) zooms with higher sensitivity at the cursor
    const pinch = normalizer.handleWheel({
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
  });

  it('cancels an active mouse tool or orbit drag on Escape without leaving the tool', () => {
    const normalizer = createInputNormalizer();
    normalizer.handlePointer(ptr('mouse', 'down', 10, 10, 10, { buttons: 1 }));
    normalizer.handlePointer(ptr('mouse', 'move', 40, 20, 20, { buttons: 1 }));

    const esc = normalizer.handleKey({
      key: 'Escape',
      modifiers: NO_MODS,
      isEditableTarget: false,
      timestampMs: 25,
    });
    expect(esc).toEqual([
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
    // Remainder of cancelled mouse drag produces no dragEnd or tap
    expect(normalizer.handlePointer(ptr('mouse', 'move', 60, 20, 30, { buttons: 1 }))).toEqual([]);
    expect(normalizer.handlePointer(ptr('mouse', 'up', 60, 20, 40, { buttons: 0 }))).toEqual([]);

    // Escape during middle-drag orbit cancels the pointer without emitting tool.leave
    normalizer.handlePointer(ptr('mouse', 'down', 50, 50, 50, { button: 1, buttons: 4 }));
    normalizer.handlePointer(ptr('mouse', 'move', 80, 60, 60, { button: -1, buttons: 4 }));
    expect(
      normalizer.handleKey({
        key: 'Escape',
        modifiers: NO_MODS,
        isEditableTarget: false,
        timestampMs: 65,
      }),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('mouse', 'move', 110, 80, 70, { button: -1, buttons: 4 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('mouse', 'up', 110, 80, 80, { button: 1, buttons: 0 })),
    ).toEqual([]);
  });

  it('orbits on one-finger touch or pen drag when no tool is active; mouse left-drag does not', () => {
    const normalizer = createInputNormalizer({ hasActiveTool: () => false });

    normalizer.handlePointer(ptr('touch', 'down', 50, 50, 10, { buttons: 1 }));
    expect(normalizer.handlePointer(ptr('touch', 'move', 80, 60, 20, { buttons: 1 }))).toEqual([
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
    normalizer.handlePointer(ptr('touch', 'up', 80, 60, 30, { buttons: 0 }));

    normalizer.handlePointer(ptr('touch', 'down', 50, 50, 40, { buttons: 1 }));
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 50, 50, 50, { buttons: 0 }))[0]?.channel,
    ).toBe('tool');

    normalizer.reset();
    normalizer.handlePointer(ptr('pen', 'down', 50, 50, 35, { buttons: 1 }));
    const penMove = normalizer.handlePointer(ptr('pen', 'move', 80, 60, 36, { buttons: 1 }));
    expect(penMove).toHaveLength(1);
    expect(penMove[0]).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });
    normalizer.handlePointer(ptr('pen', 'up', 80, 60, 37, { buttons: 0 }));

    normalizer.handlePointer(ptr('mouse', 'down', 50, 50, 60, { buttons: 1 }));
    expect(
      normalizer.handlePointer(ptr('mouse', 'move', 80, 60, 70, { buttons: 1 }))[0]?.channel,
    ).toBe('tool');
    normalizer.handlePointer(ptr('mouse', 'up', 80, 60, 80, { buttons: 0 }));
  });

  it('keeps touch drag on tool channel without active tool when starting on a selected node', () => {
    const normalizer = createInputNormalizer({
      hasActiveTool: () => false,
      canDragSelectionAt: (pos) => Math.hypot(pos.x - 100, pos.y - 100) <= 14,
    });

    // Starting on selected node -> emits tool drag events
    normalizer.handlePointer(ptr('touch', 'down', 102, 98, 10, { buttons: 1 }));
    const move = normalizer.handlePointer(ptr('touch', 'move', 130, 100, 20, { buttons: 1 }));
    expect(move).toHaveLength(1);
    expect(move[0]).toMatchObject({ channel: 'tool', event: { kind: 'dragStart' } });
    const up = normalizer.handlePointer(ptr('touch', 'up', 130, 100, 30, { buttons: 0 }));
    expect(up).toHaveLength(1);
    expect(up[0]).toMatchObject({ channel: 'tool', event: { kind: 'dragEnd' } });

    // Starting on empty space -> orbits on view channel
    normalizer.handlePointer(ptr('touch', 'down', 300, 300, 40, { buttons: 1 }));
    const emptyMove = normalizer.handlePointer(ptr('touch', 'move', 340, 310, 50, { buttons: 1 }));
    expect(emptyMove).toHaveLength(1);
    expect(emptyMove[0]).toMatchObject({ channel: 'view', event: { kind: 'orbit' } });
  });

  it('rejects palm touches while pen is hovering, active, or within cooldown, and resumes after cooldown', () => {
    const normalizer = createInputNormalizer({ palmRejectionCooldownMs: 300 });

    // 1. Pre-existing touch drag gets cancelled when pen touches down
    normalizer.handlePointer(ptr('touch', 'down', 10, 10, 10, { pointerId: 10, buttons: 1 }));
    normalizer.handlePointer(ptr('touch', 'move', 30, 10, 20, { pointerId: 10, buttons: 1 }));
    const penDown = normalizer.handlePointer(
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
    // Remainder of rejected touch pointer is ignored
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 30, 10, 35, { pointerId: 10, buttons: 0 })),
    ).toEqual([]);

    // 2. Touch during pen down is rejected
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 200, 200, 40, { pointerId: 11, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 200, 200, 45, { pointerId: 11, buttons: 0 })),
    ).toEqual([]);

    // Lift pen -> tap committed, pen leaves
    expect(
      normalizer.handlePointer(ptr('pen', 'up', 100, 100, 50, { pointerId: 2, buttons: 0 })),
    ).toHaveLength(1);
    normalizer.handlePointer(ptr('pen', 'leave', 100, 100, 60, { pointerId: 2 }));

    // 3. Touch within cooldown (60 + 200 <= 360) is rejected
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 200, 200, 260, { pointerId: 12, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 200, 200, 270, { pointerId: 12, buttons: 0 })),
    ).toEqual([]);

    // 4. Touch while pen is hovering (even after cooldown) is rejected
    normalizer.handlePointer(ptr('pen', 'move', 120, 120, 500, { pointerId: 2, buttons: 0 }));
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 200, 200, 510, { pointerId: 13, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 200, 200, 520, { pointerId: 13, buttons: 0 })),
    ).toEqual([]);
    normalizer.handlePointer(ptr('pen', 'leave', 120, 120, 530, { pointerId: 2 }));

    // 5. After cooldown expires (530 + 350 > 530 + 300), touch works again
    expect(
      normalizer.handlePointer(ptr('touch', 'down', 200, 200, 880, { pointerId: 14, buttons: 1 })),
    ).toEqual([]);
    expect(
      normalizer.handlePointer(ptr('touch', 'up', 200, 200, 890, { pointerId: 14, buttons: 0 })),
    ).toHaveLength(1);
  });

  it('ignores pen side buttons and emits doubleTap on rapid consecutive taps', () => {
    const normalizer = createInputNormalizer();

    expect(
      normalizer.handlePointer(ptr('pen', 'down', 10, 10, 10, { button: 2, buttons: 2 })),
    ).toEqual([]);

    normalizer.handlePointer(ptr('mouse', 'down', 50, 50, 100, { buttons: 1 }));
    normalizer.handlePointer(ptr('mouse', 'up', 50, 50, 110, { buttons: 0 }));
    normalizer.handlePointer(ptr('mouse', 'down', 52, 52, 200, { buttons: 1 }));
    const secondUp = normalizer.handlePointer(ptr('mouse', 'up', 52, 52, 210, { buttons: 0 }));

    expect(secondUp.map((i) => (i.channel === 'tool' ? i.event.kind : null))).toEqual([
      'tap',
      'doubleTap',
    ]);
  });
});
