import type { InputModifiers, NormalizedIntent, Unsubscribe } from '@3da/core';
import {
  createLongPressRecognizer,
  type LongPressEvent,
  type LongPressFeedback,
  type LongPressRecognizer,
} from '../gestures/longPress';
import type { InputNormalizer } from '../gestures/normalizer';
import { DEFAULT_PALM_REJECTION_COOLDOWN_MS } from '../profiles/profiles';
import type {
  RawKeySample,
  RawPointerDevice,
  RawPointerPhase,
  RawPointerSample,
  RawWheelSample,
} from './types';

export type AttachCanvasLongPressOptions = {
  readonly isToolActive?: (() => boolean) | undefined;
  readonly onFeedbackChange?: ((feedback: LongPressFeedback | null) => void) | undefined;
  readonly onLongPress: (event: LongPressEvent) => void;
};

export type AttachCanvasInputOptions = {
  readonly element: HTMLElement;
  readonly normalizer: InputNormalizer;
  readonly onIntent: (intent: NormalizedIntent) => boolean | undefined;
  readonly keyTarget?: Window | HTMLElement | undefined;
  readonly onPointerFrame?: ((rect: DOMRect) => void) | undefined;
  readonly onDeviceChange?: ((device: RawPointerDevice) => void) | undefined;
  readonly longPress?: AttachCanvasLongPressOptions | undefined;
  readonly isCameraLocked?: (() => boolean) | undefined;
};

function isGizmoHandleTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-gizmo-handle="true"]') !== null;
}

function shouldSkipGizmoOrLockedPointer(
  element: HTMLElement,
  phase: RawPointerPhase,
  event: PointerEvent,
  longPress: LongPressRecognizer | null,
  isCameraLocked: (() => boolean) | undefined,
): boolean {
  if (isGizmoHandleTarget(event.target)) {
    if (phase === 'up' || phase === 'cancel') {
      longPress?.cancel();
      tryReleasePointerCapture(element, event.pointerId);
    }
    return true;
  }
  if (isCameraLocked?.()) {
    longPress?.cancel();
    if (phase === 'up' || phase === 'cancel' || phase === 'leave') {
      tryReleasePointerCapture(element, event.pointerId);
    }
    return true;
  }
  return false;
}

function toRawDevice(pointerType: string): RawPointerDevice {
  if (pointerType === 'touch') {
    return 'touch';
  }
  if (pointerType === 'pen') {
    return 'pen';
  }
  return 'mouse';
}

function readModifiers(event: {
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}): InputModifiers {
  return {
    shift: event.shiftKey,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    meta: event.metaKey,
  };
}

function toPointerSample(
  event: PointerEvent,
  phase: RawPointerPhase,
  rect: DOMRect,
): RawPointerSample {
  return {
    pointerId: event.pointerId,
    device: toRawDevice(event.pointerType),
    phase,
    position: {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    },
    button: event.button,
    buttons: event.buttons,
    modifiers: readModifiers(event),
    timestampMs: event.timeStamp,
  };
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function trySetPointerCapture(element: HTMLElement, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Synthetic events or detached elements may disallow pointer capture.
  }
}

function tryReleasePointerCapture(element: HTMLElement, pointerId: number): void {
  try {
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release errors for uncaptured pointers.
  }
}

function buildWheelSample(event: WheelEvent, rect: DOMRect): RawWheelSample {
  return {
    position: { x: event.clientX - rect.left, y: event.clientY - rect.top },
    deltaX: event.deltaX,
    deltaY: event.deltaY,
    modifiers: readModifiers(event),
    timestampMs: event.timeStamp,
  };
}

function handleCanvasKeyDown(
  event: Event,
  normalizer: InputNormalizer,
  dispatchIntents: (intents: readonly NormalizedIntent[]) => boolean,
): void {
  if (!(event instanceof KeyboardEvent)) {
    return;
  }
  if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
    return;
  }
  const sample: RawKeySample = {
    key: event.key,
    code: event.code,
    modifiers: readModifiers(event),
    isEditableTarget: isEditableElement(event.target),
    timestampMs: event.timeStamp,
  };
  const intents = normalizer.handleKey(sample);
  const handled = dispatchIntents(intents);
  if (intents.length > 0 && handled) {
    event.preventDefault();
  }
}

function isNonHoverGestureIntent(intent: NormalizedIntent): boolean {
  if (intent.channel === 'view') return true;
  return (
    intent.channel === 'tool' && intent.event.kind !== 'hover' && intent.event.kind !== 'hoverEnd'
  );
}

function createCanvasLongPressBridge(
  element: HTMLElement,
  normalizer: InputNormalizer,
  dispatchIntents: (intents: readonly NormalizedIntent[]) => boolean,
  options: AttachCanvasLongPressOptions | undefined,
): {
  readonly recognizer: LongPressRecognizer | null;
  readonly trackSample: (sample: RawPointerSample) => void;
} {
  if (!options) {
    return { recognizer: null, trackSample: () => undefined };
  }
  const activeSamples = new Map<number, RawPointerSample>();
  const recognizer = createLongPressRecognizer({
    palmRejectionCooldownMs: DEFAULT_PALM_REJECTION_COOLDOWN_MS,
    isToolActive: options.isToolActive,
    onFeedbackChange: options.onFeedbackChange,
    onLongPress: (event) => {
      for (const [pointerId, downSample] of activeSamples) {
        dispatchIntents(
          normalizer.handlePointer({
            ...downSample,
            phase: 'cancel',
            timestampMs: event.timestampMs,
          }),
        );
        tryReleasePointerCapture(element, pointerId);
      }
      activeSamples.clear();
      options.onLongPress(event);
    },
  });
  return {
    recognizer,
    trackSample: (sample) => {
      if (sample.phase === 'down') {
        activeSamples.set(sample.pointerId, sample);
      } else if (sample.phase === 'up' || sample.phase === 'cancel' || sample.phase === 'leave') {
        activeSamples.delete(sample.pointerId);
      }
    },
  };
}

function contextMenuPointerType(event: MouseEvent): string | undefined {
  return 'pointerType' in event && typeof event.pointerType === 'string'
    ? event.pointerType
    : undefined;
}

function bindCanvasListeners(
  element: HTMLElement,
  keyTarget: Window | HTMLElement | undefined,
  handlers: {
    readonly onCaptureMove: (e: PointerEvent) => void;
    readonly onCaptureUp: (e: PointerEvent) => void;
    readonly onCaptureCancel: (e: PointerEvent) => void;
    readonly onPointerDown: (e: PointerEvent) => void;
    readonly onPointerMove: (e: PointerEvent) => void;
    readonly onPointerUp: (e: PointerEvent) => void;
    readonly onPointerCancel: (e: PointerEvent) => void;
    readonly onPointerLeave: (e: PointerEvent) => void;
    readonly onWheel: (e: WheelEvent) => void;
    readonly onContextMenuCapture: (e: MouseEvent) => void;
    readonly onKeyDown: (e: Event) => void;
  },
  resetLongPress: () => void,
): Unsubscribe {
  element.addEventListener('pointermove', handlers.onCaptureMove, true);
  element.addEventListener('pointerup', handlers.onCaptureUp, true);
  element.addEventListener('pointercancel', handlers.onCaptureCancel, true);
  element.addEventListener('pointerdown', handlers.onPointerDown);
  element.addEventListener('pointermove', handlers.onPointerMove);
  element.addEventListener('pointerup', handlers.onPointerUp);
  element.addEventListener('pointercancel', handlers.onPointerCancel);
  element.addEventListener('pointerleave', handlers.onPointerLeave);
  element.addEventListener('wheel', handlers.onWheel, { passive: false });
  element.addEventListener('contextmenu', handlers.onContextMenuCapture, true);
  keyTarget?.addEventListener('keydown', handlers.onKeyDown);

  return () => {
    resetLongPress();
    element.removeEventListener('pointermove', handlers.onCaptureMove, true);
    element.removeEventListener('pointerup', handlers.onCaptureUp, true);
    element.removeEventListener('pointercancel', handlers.onCaptureCancel, true);
    element.removeEventListener('pointerdown', handlers.onPointerDown);
    element.removeEventListener('pointermove', handlers.onPointerMove);
    element.removeEventListener('pointerup', handlers.onPointerUp);
    element.removeEventListener('pointercancel', handlers.onPointerCancel);
    element.removeEventListener('pointerleave', handlers.onPointerLeave);
    element.removeEventListener('wheel', handlers.onWheel);
    element.removeEventListener('contextmenu', handlers.onContextMenuCapture, true);
    keyTarget?.removeEventListener('keydown', handlers.onKeyDown);
  };
}

/** Attaches Pointer Events, wheel, and keyboard listeners to a canvas element. */
export function attachCanvasInput(options: AttachCanvasInputOptions): Unsubscribe {
  const { element, normalizer, onIntent, keyTarget, onPointerFrame, onDeviceChange } = options;

  const dispatchIntents = (intents: readonly NormalizedIntent[]): boolean => {
    let handled = false;
    for (const intent of intents) {
      if (onIntent(intent) !== false) handled = true;
    }
    return handled;
  };

  const lpBridge = createCanvasLongPressBridge(
    element,
    normalizer,
    dispatchIntents,
    options.longPress,
  );
  const longPress = lpBridge.recognizer;

  const handleConsumedCapture = (phase: RawPointerPhase) => (event: PointerEvent) => {
    if (!longPress?.isPointerConsumed(event.pointerId)) return;
    longPress.handlePointer(toPointerSample(event, phase, element.getBoundingClientRect()));
    if (phase === 'up' || phase === 'cancel') tryReleasePointerCapture(element, event.pointerId);
    event.stopPropagation();
    event.preventDefault();
  };

  const handlePointer = (phase: RawPointerPhase) => (event: PointerEvent) => {
    if (shouldSkipGizmoOrLockedPointer(element, phase, event, longPress, options.isCameraLocked)) {
      return;
    }
    const rect = element.getBoundingClientRect();
    onPointerFrame?.(rect);
    const device = toRawDevice(event.pointerType);
    if (phase === 'down' || phase === 'move') onDeviceChange?.(device);
    if (phase === 'down') {
      if (event.button === 1) event.preventDefault();
      trySetPointerCapture(element, event.pointerId);
    } else if (phase === 'up' || phase === 'cancel') {
      tryReleasePointerCapture(element, event.pointerId);
    }
    const sample = toPointerSample(event, phase, rect);
    lpBridge.trackSample(sample);
    if (longPress?.handlePointer(sample)) return;
    const intents = normalizer.handlePointer(sample);
    if (longPress && phase === 'move' && intents.some(isNonHoverGestureIntent)) longPress.cancel();
    dispatchIntents(intents);
  };

  return bindCanvasListeners(
    element,
    keyTarget,
    {
      onCaptureMove: handleConsumedCapture('move'),
      onCaptureUp: handleConsumedCapture('up'),
      onCaptureCancel: handleConsumedCapture('cancel'),
      onPointerDown: handlePointer('down'),
      onPointerMove: handlePointer('move'),
      onPointerUp: handlePointer('up'),
      onPointerCancel: handlePointer('cancel'),
      onPointerLeave: handlePointer('leave'),
      onWheel: (event: WheelEvent) => {
        longPress?.cancel();
        event.preventDefault();
        if (options.isCameraLocked?.()) return;
        const rect = element.getBoundingClientRect();
        onPointerFrame?.(rect);
        dispatchIntents(normalizer.handleWheel(buildWheelSample(event, rect)));
      },
      onKeyDown: (event: Event) => {
        if (event instanceof KeyboardEvent && event.key === 'Escape') longPress?.cancel();
        handleCanvasKeyDown(event, normalizer, dispatchIntents);
      },
      onContextMenuCapture: (event: MouseEvent) => {
        if (longPress?.shouldSuppressContextMenu(contextMenuPointerType(event))) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
    () => {
      longPress?.reset();
    },
  );
}
