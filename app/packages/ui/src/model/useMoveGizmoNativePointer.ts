import { useEffect, useRef, type RefObject } from 'react';
import { acquireGizmoCameraLock } from '@3da/core';

export type MoveGizmoNativePointerArgs = {
  readonly layerRef: RefObject<HTMLDivElement | null>;
  readonly active: boolean;
  readonly pickOriginActive?: boolean | undefined;
  readonly activeHandle: string | null;
  readonly onHoverPointer: (point: { x: number; y: number }) => void;
  readonly onHoverEnd: () => void;
  readonly onDragStart: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => boolean;
  readonly onDragMove: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => void;
  readonly onDragEnd: () => void;
  readonly onRightClickCancel: () => void;
  readonly onCanvasTap?:
    ((point: { x: number; y: number }, mode: 'replace' | 'add' | 'toggle') => void) | undefined;
};

type TapCandidate = {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly mode: 'replace' | 'add' | 'toggle';
};

type DragState = {
  pointerId: number | null;
  releaseLock: (() => void) | null;
  tapCandidate: TapCandidate | null;
};

function layerLocalPoint(el: HTMLDivElement, event: { clientX: number; clientY: number }) {
  const rect = el.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function trySetCapture(el: HTMLDivElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore capture errors in synthetic DOM tests.
  }
}

function tryReleaseCapture(el: HTMLDivElement | null, pointerId: number): void {
  if (!el) return;
  try {
    if (el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release errors in synthetic DOM tests.
  }
}

function releaseDragState(
  state: DragState,
  el: HTMLDivElement | null,
  notifyEnd: (() => void) | null,
): void {
  const pointerId = state.pointerId;
  state.pointerId = null;
  if (pointerId !== null) {
    tryReleaseCapture(el, pointerId);
  }
  const release = state.releaseLock;
  state.releaseLock = null;
  release?.();
  notifyEnd?.();
}

function isMatchingPointerEnd(event: Event, activePointerId: number): boolean {
  if (event.type === 'lostpointercapture') return true;
  return event instanceof PointerEvent && event.pointerId === activePointerId;
}

function makePointerDownHandler(
  el: HTMLDivElement,
  state: DragState,
  callbacksRef: { current: MoveGizmoNativePointerArgs },
  end: (notify: boolean) => void,
) {
  return (event: PointerEvent) => {
    if (event.button === 2) {
      event.preventDefault();
      event.stopPropagation();
      if (state.pointerId !== null) end(false);
      callbacksRef.current.onRightClickCancel();
      return;
    }
    if (state.pointerId !== null) {
      event.stopPropagation();
      return;
    }
    if (event.button !== 0) return;
    const mods = { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey };
    const pt = layerLocalPoint(el, event);
    if (!callbacksRef.current.onDragStart(pt, mods)) {
      state.tapCandidate = callbacksRef.current.onCanvasTap
        ? {
            pointerId: event.pointerId,
            startX: pt.x,
            startY: pt.y,
            mode: mods.ctrl ? 'toggle' : mods.shift ? 'add' : 'replace',
          }
        : null;
      if (callbacksRef.current.pickOriginActive) {
        event.preventDefault();
        event.stopPropagation();
        trySetCapture(el, event.pointerId);
      }
      return;
    }
    state.tapCandidate = null;
    state.pointerId = event.pointerId;
    state.releaseLock = acquireGizmoCameraLock();
    event.preventDefault();
    event.stopPropagation();
    trySetCapture(el, event.pointerId);
  };
}

function makeMoveEndCallback(
  el: HTMLDivElement,
  state: DragState,
  callbacksRef: { current: MoveGizmoNativePointerArgs },
) {
  return (notify: boolean) => {
    releaseDragState(
      state,
      el,
      notify
        ? () => {
            callbacksRef.current.onDragEnd();
          }
        : null,
    );
  };
}

function consumeMatchingTap(
  el: HTMLDivElement,
  state: DragState,
  event: Event,
  callbacksRef: { current: MoveGizmoNativePointerArgs },
  releaseCapture: boolean,
): boolean {
  const tap = state.tapCandidate;
  if (
    state.pointerId !== null ||
    !tap ||
    event.type !== 'pointerup' ||
    !('pointerId' in event) ||
    (event as PointerEvent).pointerId !== tap.pointerId
  ) {
    return false;
  }
  const pe = event as PointerEvent;
  const pt = layerLocalPoint(el, pe);
  state.tapCandidate = null;
  if (releaseCapture) tryReleaseCapture(el, pe.pointerId);
  if (Math.hypot(pt.x - tap.startX, pt.y - tap.startY) <= 6) {
    callbacksRef.current.onCanvasTap?.(pt, tap.mode);
  }
  return true;
}

function createGizmoPointerHandlers(
  el: HTMLDivElement,
  state: DragState,
  callbacksRef: { current: MoveGizmoNativePointerArgs },
) {
  const end = makeMoveEndCallback(el, state, callbacksRef);
  const onPointerMove = (event: PointerEvent) => {
    const pt = layerLocalPoint(el, event);
    if (state.pointerId !== null) {
      event.preventDefault();
      event.stopPropagation();
      if (event.pointerId === state.pointerId) {
        callbacksRef.current.onDragMove(pt, {
          ctrl: event.ctrlKey || event.metaKey,
          shift: event.shiftKey,
        });
      }
      return;
    }
    const tap = state.tapCandidate;
    if (
      tap &&
      event.pointerId === tap.pointerId &&
      Math.hypot(pt.x - tap.startX, pt.y - tap.startY) > 6
    ) {
      state.tapCandidate = null;
    }
    if (event.buttons === 0) {
      callbacksRef.current.onHoverPointer(pt);
    }
  };
  const onPointerFinish = (event: Event) => {
    if (consumeMatchingTap(el, state, event, callbacksRef, false)) return;
    if (event.type === 'pointercancel' || event.type === 'blur') state.tapCandidate = null;
    if (state.pointerId === null || !isMatchingPointerEnd(event, state.pointerId)) return;
    event.preventDefault();
    event.stopPropagation();
    end(true);
  };
  const onPointerLeave = () => {
    if (state.pointerId === null) callbacksRef.current.onHoverEnd();
  };
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (state.pointerId !== null) end(false);
    callbacksRef.current.onRightClickCancel();
  };
  const onWindowFinish = (event: Event) => {
    if (consumeMatchingTap(el, state, event, callbacksRef, true)) return;
    if (event.type === 'blur' || event.type === 'pointercancel') state.tapCandidate = null;
    if (state.pointerId === null) return;
    if (event.type !== 'blur' && 'pointerId' in event && event.pointerId !== state.pointerId)
      return;
    end(true);
  };
  return {
    end,
    onPointerDown: makePointerDownHandler(el, state, callbacksRef, end),
    onPointerMove,
    onPointerFinish,
    onPointerLeave,
    onContextMenu,
    onWindowFinish,
  };
}

function bindNativeMoveGizmoListeners(
  el: HTMLDivElement,
  state: DragState,
  callbacksRef: { current: MoveGizmoNativePointerArgs },
): () => void {
  const h = createGizmoPointerHandlers(el, state, callbacksRef);
  el.addEventListener('pointerdown', h.onPointerDown);
  el.addEventListener('pointermove', h.onPointerMove);
  el.addEventListener('pointerup', h.onPointerFinish);
  el.addEventListener('pointercancel', h.onPointerFinish);
  el.addEventListener('lostpointercapture', h.onPointerFinish);
  el.addEventListener('pointerleave', h.onPointerLeave);
  el.addEventListener('contextmenu', h.onContextMenu);
  window.addEventListener('pointerup', h.onWindowFinish);
  window.addEventListener('pointercancel', h.onWindowFinish);
  window.addEventListener('blur', h.onWindowFinish);

  return () => {
    h.end(false);
    el.removeEventListener('pointerdown', h.onPointerDown);
    el.removeEventListener('pointermove', h.onPointerMove);
    el.removeEventListener('pointerup', h.onPointerFinish);
    el.removeEventListener('pointercancel', h.onPointerFinish);
    el.removeEventListener('lostpointercapture', h.onPointerFinish);
    el.removeEventListener('pointerleave', h.onPointerLeave);
    el.removeEventListener('contextmenu', h.onContextMenu);
    window.removeEventListener('pointerup', h.onWindowFinish);
    window.removeEventListener('pointercancel', h.onWindowFinish);
    window.removeEventListener('blur', h.onWindowFinish);
  };
}

/**
 * Binds native DOM pointer listeners on the 3D move gizmo overlay so handle hits
 * acquire the camera lock and stop propagation BEFORE parent canvas listeners run.
 */
export function useMoveGizmoNativePointer(args: MoveGizmoNativePointerArgs): void {
  const callbacksRef = useRef(args);
  callbacksRef.current = args;
  const dragStateRef = useRef<DragState>({
    pointerId: null,
    releaseLock: null,
    tapCandidate: null,
  });

  useEffect(() => {
    if (!args.active) return undefined;
    const el = args.layerRef.current;
    if (!el) return undefined;
    return bindNativeMoveGizmoListeners(el, dragStateRef.current, callbacksRef);
  }, [args.active, args.layerRef]);

  useEffect(() => {
    if (args.activeHandle === null && dragStateRef.current.pointerId !== null) {
      releaseDragState(dragStateRef.current, args.layerRef.current, null);
    }
  }, [args.activeHandle, args.layerRef]);
}
