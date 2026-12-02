import type { InputModifiers, NormalizedIntent, Unsubscribe } from '@3da/core';
import type { InputNormalizer } from '../gestures/normalizer';
import type {
  RawKeySample,
  RawPointerDevice,
  RawPointerPhase,
  RawPointerSample,
  RawWheelSample,
} from './types';

export type AttachCanvasInputOptions = {
  readonly element: HTMLElement;
  readonly normalizer: InputNormalizer;
  readonly onIntent: (intent: NormalizedIntent) => boolean | undefined;
  readonly keyTarget?: Window | HTMLElement | undefined;
  readonly onPointerFrame?: ((rect: DOMRect) => void) | undefined;
  readonly onDeviceChange?: ((device: RawPointerDevice) => void) | undefined;
};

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

/** Attaches Pointer Events, wheel, and keyboard listeners to a canvas element. */
export function attachCanvasInput(options: AttachCanvasInputOptions): Unsubscribe {
  const { element, normalizer, onIntent, keyTarget, onPointerFrame, onDeviceChange } = options;

  const dispatchIntents = (intents: readonly NormalizedIntent[]): boolean => {
    let handled = false;
    for (const intent of intents) {
      if (onIntent(intent) !== false) {
        handled = true;
      }
    }
    return handled;
  };

  const handlePointer = (phase: RawPointerPhase) => (event: PointerEvent) => {
    const rect = element.getBoundingClientRect();
    onPointerFrame?.(rect);
    const device = toRawDevice(event.pointerType);
    if (phase === 'down' || phase === 'move') {
      onDeviceChange?.(device);
    }
    if (phase === 'down') {
      if (event.button === 1) {
        event.preventDefault();
      }
      trySetPointerCapture(element, event.pointerId);
    } else if (phase === 'up' || phase === 'cancel') {
      tryReleasePointerCapture(element, event.pointerId);
    }
    dispatchIntents(normalizer.handlePointer(toPointerSample(event, phase, rect)));
  };

  const onPointerDown = handlePointer('down');
  const onPointerMove = handlePointer('move');
  const onPointerUp = handlePointer('up');
  const onPointerCancel = handlePointer('cancel');
  const onPointerLeave = handlePointer('leave');

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = element.getBoundingClientRect();
    onPointerFrame?.(rect);
    dispatchIntents(normalizer.handleWheel(buildWheelSample(event, rect)));
  };

  const onKeyDown = (event: Event): void => {
    handleCanvasKeyDown(event, normalizer, dispatchIntents);
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerCancel);
  element.addEventListener('pointerleave', onPointerLeave);
  element.addEventListener('wheel', onWheel, { passive: false });
  keyTarget?.addEventListener('keydown', onKeyDown);

  return () => {
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerCancel);
    element.removeEventListener('pointerleave', onPointerLeave);
    element.removeEventListener('wheel', onWheel);
    keyTarget?.removeEventListener('keydown', onKeyDown);
  };
}
