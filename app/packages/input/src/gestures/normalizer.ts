import type { NormalizedIntent, Point2D } from '@3da/core';
import { resolveKeyAction, type KeyBinding } from '../keymap/keymap';
import type {
  RawKeySample,
  RawPointerDevice,
  RawPointerSample,
  RawWheelSample,
} from '../pointer/types';
import {
  DEFAULT_DOUBLE_TAP_DISTANCE_PX,
  DEFAULT_DOUBLE_TAP_INTERVAL_MS,
  DEFAULT_PALM_REJECTION_COOLDOWN_MS,
  getInputProfile,
  type InputProfile,
} from '../profiles/profiles';
import {
  clampNumber,
  distanceBetween,
  isPenHoverMove,
  makeDragCancelIntent,
  makeDragIntent,
  makeViewMoveIntent,
  type ActiveSinglePointer,
} from './helpers';
import { handleTouchMultitouch, updatePenState, type NormalizerState } from './touchHandler';

export type InputNormalizerOptions = {
  readonly hasActiveTool?: (() => boolean) | undefined;
  readonly isViewLocked?: (() => boolean) | undefined;
  readonly isCameraLocked?: (() => boolean) | undefined;
  readonly canDragSelectionAt?: ((position: Point2D) => boolean) | undefined;
  readonly onInteractionChange?: ((interacting: boolean) => void) | undefined;
  readonly onInteractionPulse?: (() => void) | undefined;
  readonly profiles?: Partial<Record<RawPointerDevice, Partial<InputProfile>>> | undefined;
  readonly palmRejectionCooldownMs?: number | undefined;
  readonly keymap?: readonly KeyBinding[] | undefined;
};

export type InputNormalizer = {
  readonly handlePointer: (sample: RawPointerSample) => readonly NormalizedIntent[];
  readonly handleWheel: (sample: RawWheelSample) => readonly NormalizedIntent[];
  readonly handleKey: (sample: RawKeySample) => readonly NormalizedIntent[];
  readonly isInteracting: () => boolean;
  readonly setConfig: (next: {
    readonly profiles?: Partial<Record<RawPointerDevice, Partial<InputProfile>>> | undefined;
    readonly keymap?: readonly KeyBinding[] | undefined;
  }) => void;
  readonly reset: () => void;
};

function resolveModifiedViewRole(
  sample: RawPointerSample,
  profile: InputProfile,
  viewLocked: boolean,
): 'orbit' | 'pan' | 'zoom' | null {
  if (sample.modifiers.shift) {
    return profile.shiftMiddleDragAction === 'pan' ? 'pan' : null;
  }
  if (sample.modifiers.ctrl || sample.modifiers.meta) {
    return profile.ctrlMiddleDragAction === 'zoom' ? 'zoom' : null;
  }
  if (profile.middleDragAction !== 'orbit') return null;
  return viewLocked ? 'pan' : 'orbit';
}

function resolvePointerDownRole(
  sample: RawPointerSample,
  profile: InputProfile,
  rt: NormalizerState,
): 'tool' | 'orbit' | 'pan' | 'zoom' | null {
  const locked = rt.isViewLocked();
  if (sample.device === 'mouse') {
    if (sample.button === 1 && !rt.isCameraLocked()) {
      return resolveModifiedViewRole(sample, profile, locked);
    }
    if (
      sample.button === 0 &&
      profile.emulateThreeButtonMouse &&
      sample.modifiers.alt &&
      !rt.isCameraLocked()
    ) {
      return resolveModifiedViewRole(sample, profile, locked);
    }
    return sample.button === 0 ? 'tool' : null;
  }
  if (sample.device === 'pen') {
    return sample.button === 0 ? 'tool' : null;
  }
  return 'tool';
}

function handleActiveDragMove(
  rt: NormalizerState,
  active: ActiveSinglePointer,
  sample: RawPointerSample,
  profile: InputProfile,
): readonly NormalizedIntent[] {
  if (!active.dragging) {
    if (distanceBetween(active.start, sample.position) < profile.dragThresholdPx) {
      return [];
    }
    const nextRole =
      active.role === 'tool' &&
      !rt.hasActiveTool() &&
      !rt.isCameraLocked() &&
      profile.primaryDragWithoutTool === 'orbit' &&
      !rt.canDragSelectionAt(active.start)
        ? rt.isViewLocked()
          ? 'pan'
          : 'orbit'
        : active.role;
    rt.activePointer = { ...active, role: nextRole, dragging: true, last: sample.position };
    const delta = { x: sample.position.x - active.start.x, y: sample.position.y - active.start.y };
    return nextRole === 'tool'
      ? [
          makeDragIntent(
            'dragStart',
            sample.position,
            active.start,
            delta,
            sample.modifiers,
            sample.timestampMs,
          ),
        ]
      : [
          makeViewMoveIntent(
            nextRole,
            delta,
            sample.position,
            sample.modifiers,
            sample.timestampMs,
            active.start,
          ),
        ];
  }
  const delta = { x: sample.position.x - active.last.x, y: sample.position.y - active.last.y };
  if (delta.x === 0 && delta.y === 0) {
    return [];
  }
  active.last = sample.position;
  return active.role === 'tool'
    ? [
        makeDragIntent(
          'dragMove',
          sample.position,
          active.start,
          delta,
          sample.modifiers,
          sample.timestampMs,
        ),
      ]
    : [
        makeViewMoveIntent(
          active.role,
          delta,
          sample.position,
          sample.modifiers,
          sample.timestampMs,
          active.start,
        ),
      ];
}

function handleSinglePointerMove(
  rt: NormalizerState,
  sample: RawPointerSample,
  profile: InputProfile,
): readonly NormalizedIntent[] {
  const active = rt.activePointer;
  if (!active || active.pointerId !== sample.pointerId) {
    if (profile.supportsHover && isPenHoverMove(sample, active !== null)) {
      return [
        {
          channel: 'tool',
          event: {
            kind: 'hover',
            position: sample.position,
            modifiers: sample.modifiers,
            timestampMs: sample.timestampMs,
          },
        },
      ];
    }
    return [];
  }
  return handleActiveDragMove(rt, active, sample, profile);
}

function handleSinglePointerUp(
  rt: NormalizerState,
  sample: RawPointerSample,
): readonly NormalizedIntent[] {
  const active = rt.activePointer;
  if (!active || active.pointerId !== sample.pointerId) {
    return [];
  }
  rt.activePointer = null;
  if (active.dragging) {
    if (active.role !== 'tool') {
      return [];
    }
    const delta = { x: sample.position.x - active.last.x, y: sample.position.y - active.last.y };
    return [
      makeDragIntent(
        'dragEnd',
        sample.position,
        active.start,
        delta,
        sample.modifiers,
        sample.timestampMs,
      ),
    ];
  }
  if (active.role !== 'tool') {
    return [];
  }
  const intents: NormalizedIntent[] = [
    {
      channel: 'tool',
      event: {
        kind: 'tap',
        position: sample.position,
        modifiers: sample.modifiers,
        timestampMs: sample.timestampMs,
      },
    },
  ];
  const prevTap = rt.lastTap;
  if (
    prevTap &&
    sample.timestampMs - prevTap.timestampMs <= DEFAULT_DOUBLE_TAP_INTERVAL_MS &&
    distanceBetween(prevTap.position, sample.position) <= DEFAULT_DOUBLE_TAP_DISTANCE_PX
  ) {
    rt.lastTap = null;
    intents.push({
      channel: 'tool',
      event: {
        kind: 'doubleTap',
        position: sample.position,
        modifiers: sample.modifiers,
        timestampMs: sample.timestampMs,
      },
    });
  } else {
    rt.lastTap = {
      position: sample.position,
      timestampMs: sample.timestampMs,
      device: sample.device,
    };
  }
  return intents;
}

function handleSinglePointer(
  rt: NormalizerState,
  sample: RawPointerSample,
  profile: InputProfile,
): readonly NormalizedIntent[] {
  if (sample.phase === 'down') {
    const role = resolvePointerDownRole(sample, profile, rt);
    if (role === null) {
      return [];
    }
    rt.activePointer = {
      pointerId: sample.pointerId,
      device: sample.device,
      role,
      start: sample.position,
      last: sample.position,
      dragging: false,
      downTimestampMs: sample.timestampMs,
    };
    return [];
  }
  if (sample.phase === 'move') {
    return handleSinglePointerMove(rt, sample, profile);
  }
  if (sample.phase === 'up') {
    return handleSinglePointerUp(rt, sample);
  }
  if (sample.phase === 'cancel') {
    const active = rt.activePointer;
    if (!active || active.pointerId !== sample.pointerId) {
      return [];
    }
    rt.activePointer = null;
    return active.dragging && active.role === 'tool'
      ? [makeDragCancelIntent(sample.position, active.start, sample.modifiers, sample.timestampMs)]
      : [];
  }
  if (!rt.activePointer && profile.supportsHover) {
    return [{ channel: 'tool', event: { kind: 'hoverEnd', timestampMs: sample.timestampMs } }];
  }
  return [];
}

function handleWheelSample(rt: NormalizerState, sample: RawWheelSample): NormalizedIntent[] {
  if (!rt.profiles.mouse.wheelZooms || sample.deltaY === 0) {
    return [];
  }
  const factor = sample.modifiers.ctrl ? 0.008 : 0.0015;
  return [
    {
      channel: 'view',
      event: {
        kind: 'zoom',
        scaleFactor: clampNumber(Math.exp(-sample.deltaY * factor), 0.25, 4),
        center: sample.position,
        deltaY: sample.deltaY,
        modifiers: sample.modifiers,
        timestampMs: sample.timestampMs,
      },
    },
  ];
}

function handleKeySample(
  rt: NormalizerState,
  sample: RawKeySample,
  keymap: readonly KeyBinding[] | undefined,
): NormalizedIntent[] {
  if (sample.key === 'Escape' && rt.activePointer !== null) {
    const active = rt.activePointer;
    rt.activePointer = null;
    if (active.dragging && active.role === 'tool') {
      return [
        makeDragCancelIntent(active.last, active.start, sample.modifiers, sample.timestampMs),
      ];
    }
    return [];
  }
  const action = resolveKeyAction(sample, keymap);
  return action ? [{ channel: 'action', action, timestampMs: sample.timestampMs }] : [];
}

function isActiveInteraction(rt: NormalizerState): boolean {
  return (
    (rt.activePointer?.dragging ?? false) || rt.twoFinger !== null || rt.threeFingerCenter !== null
  );
}

function createInitialNormalizerState(options?: InputNormalizerOptions): NormalizerState {
  return {
    hasActiveTool: options?.hasActiveTool ?? (() => true),
    isViewLocked: options?.isViewLocked ?? (() => false),
    isCameraLocked: options?.isCameraLocked ?? (() => false),
    canDragSelectionAt: options?.canDragSelectionAt ?? (() => false),
    profiles: {
      mouse: getInputProfile('mouse', options?.profiles),
      touch: getInputProfile('touch', options?.profiles),
      pen: getInputProfile('pen', options?.profiles),
    },
    palmCooldownMs: options?.palmRejectionCooldownMs ?? DEFAULT_PALM_REJECTION_COOLDOWN_MS,
    activePointer: null,
    touchContacts: new Map(),
    rejectedTouchIds: new Set(),
    twoFinger: null,
    threeFingerCenter: null,
    suppressTouchUntilAllUp: false,
    penDown: false,
    penHovering: false,
    lastPenActivityMs: Number.NEGATIVE_INFINITY,
    lastTap: null,
  };
}

function resetNormalizerState(rt: NormalizerState): void {
  rt.activePointer = null;
  rt.touchContacts.clear();
  rt.rejectedTouchIds.clear();
  rt.twoFinger = null;
  rt.threeFingerCenter = null;
  rt.suppressTouchUntilAllUp = false;
  rt.penDown = false;
  rt.penHovering = false;
  rt.lastPenActivityMs = Number.NEGATIVE_INFINITY;
  rt.lastTap = null;
}

/** Creates the stateful gesture normalizer converting mouse, touch, and pen streams into intents. */
export function createInputNormalizer(options?: InputNormalizerOptions): InputNormalizer {
  let keymap = options?.keymap;
  let lastInteracting = false;
  const rt = createInitialNormalizerState(options);

  const syncInteraction = (): void => {
    const next = isActiveInteraction(rt);
    if (next === lastInteracting) return;
    lastInteracting = next;
    options?.onInteractionChange?.(next);
  };

  return {
    handlePointer: (sample) => {
      const prefixIntents: NormalizedIntent[] = [];
      if (sample.device === 'pen' && !updatePenState(rt, sample, prefixIntents)) {
        syncInteraction();
        return prefixIntents;
      }
      const profile = rt.profiles[sample.device];
      if (sample.device === 'touch') {
        const touchResult = handleTouchMultitouch(rt, sample, profile);
        if (touchResult.handled) {
          syncInteraction();
          return [...prefixIntents, ...touchResult.intents];
        }
      }
      const intents = [...prefixIntents, ...handleSinglePointer(rt, sample, profile)];
      syncInteraction();
      return intents;
    },
    handleWheel: (sample) => {
      const intents = handleWheelSample(rt, sample);
      if (intents.length > 0) options?.onInteractionPulse?.();
      return intents;
    },
    handleKey: (sample) => {
      const intents = handleKeySample(rt, sample, keymap);
      syncInteraction();
      return intents;
    },
    isInteracting: () => lastInteracting,
    setConfig: (next) => {
      if (next.profiles !== undefined) {
        (rt.profiles as Record<'mouse' | 'touch' | 'pen', InputProfile>) = {
          mouse: getInputProfile('mouse', next.profiles),
          touch: getInputProfile('touch', next.profiles),
          pen: getInputProfile('pen', next.profiles),
        };
      }
      if (next.keymap !== undefined) keymap = next.keymap;
    },
    reset: () => {
      resetNormalizerState(rt);
      syncInteraction();
    },
  };
}
