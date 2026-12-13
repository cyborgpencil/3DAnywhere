import { useCallback, useEffect } from 'react';
import {
  clampScaleFactor,
  displayToMm,
  type CameraState,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  GizmoAxis,
  GizmoHandleId,
  GizmoMode,
  GizmoModifiers,
  GizmoSnapMode,
} from '@3da/render';
import { parseNumberPadValue } from '@3da/ui';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
import { axisForHandle } from './moveGizmoAxis';

export const ZERO_DELTA: Vec3Mm = { x: 0, y: 0, z: 0 };
export const ZERO_ROT: Vec3 = { x: 0, y: 0, z: 0 };
export const NO_MODS: GizmoModifiers = { ctrl: false, shift: false };

export type DragOrigin = {
  readonly handle: GizmoHandleId;
  readonly startDeltaMm: Vec3Mm;
  readonly startRotationDeg: Vec3;
  readonly startScale: Vec3;
  readonly startHitWorldMm: Vec3Mm;
  readonly pivotAtDragStartMm: Vec3Mm;
  lastPointerPx: { readonly x: number; readonly y: number };
};

function nextTypedBuffer(current: string, key: string): string | null {
  if (key === 'Backspace') return current.slice(0, -1);
  if (/^[0-9]$/.test(key)) return `${current}${key}`;
  if (key === '.' && !current.includes('.')) return current.length === 0 ? '0.' : `${current}.`;
  if (key === '-' && current.length === 0) return '-';
  return null;
}

function handleDragKeyDown(
  event: KeyboardEvent,
  axis: GizmoAxis | null,
  args: {
    readonly dragRef: { current: DragOrigin | null };
    readonly units: ProjectDocument['units'];
    readonly uniformScale: boolean;
    readonly typedBufferRef: { current: string | null };
    readonly setTypedBuffer: (v: string | null) => void;
    readonly setDeltaSync: (next: Vec3Mm) => void;
    readonly setRotationSync: (next: Vec3) => void;
    readonly setScaleSync: (next: Vec3) => void;
    readonly recomputeSnap: (modifiers: GizmoModifiers) => void;
    readonly cancelDrag: () => void;
    readonly applyMove: () => void;
    readonly switchToNumericPanel: (
      axis: GizmoAxis | null,
      kind: 'move' | 'rotate' | 'scale',
    ) => void;
  },
): void {
  if (event.key === 'Control' || event.key === 'Shift') {
    args.recomputeSnap({ ctrl: event.ctrlKey, shift: event.shiftKey });
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    args.cancelDrag();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    args.applyMove();
    return;
  }
  const dragHandle = args.dragRef.current?.handle ?? null;
  const isRot = dragHandle?.startsWith('rot-') ?? false;
  const isScale = dragHandle?.startsWith('scale-') ?? false;
  if (event.key === 'Tab') {
    event.preventDefault();
    event.stopPropagation();
    args.switchToNumericPanel(axis, isScale ? 'scale' : isRot ? 'rotate' : 'move');
    return;
  }
  const activeAxis = axis ?? (dragHandle === 'scale-uniform' ? 'x' : null);
  if (!activeAxis || event.ctrlKey || event.metaKey || event.altKey) return;
  const nextBuf = nextTypedBuffer(args.typedBufferRef.current ?? '', event.key);
  if (nextBuf === null) return;
  event.preventDefault();
  event.stopPropagation();
  args.typedBufferRef.current = nextBuf;
  args.setTypedBuffer(nextBuf);
  const parsed = parseNumberPadValue(nextBuf);
  if (parsed !== null && args.dragRef.current) {
    if (isScale) {
      const clamped = clampScaleFactor(parsed);
      if (args.uniformScale || dragHandle === 'scale-uniform') {
        args.setScaleSync({ x: clamped, y: clamped, z: clamped });
      } else {
        args.setScaleSync({ ...args.dragRef.current.startScale, [activeAxis]: clamped });
      }
      return;
    }
    if (isRot) {
      args.setRotationSync({ ...args.dragRef.current.startRotationDeg, [activeAxis]: parsed });
      return;
    }
    const mm = displayToMm(parsed, args.units.displayUnit);
    args.setDeltaSync({ ...args.dragRef.current.startDeltaMm, [activeAxis]: mm });
  }
}

type DragKeyboardCaptureArgs = {
  readonly activeHandle: GizmoHandleId | null;
  readonly dragRef: { current: DragOrigin | null };
  readonly snapMode: GizmoSnapMode;
  readonly uniformScale: boolean;
  readonly gridSizeMm: number;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly units: ProjectDocument['units'];
  readonly typedBufferRef: { current: string | null };
  readonly setTypedBuffer: (v: string | null) => void;
  readonly setModifiers: (m: GizmoModifiers) => void;
  readonly setDeltaSync: (next: Vec3Mm) => void;
  readonly setRotationSync: (next: Vec3) => void;
  readonly setScaleSync: (next: Vec3) => void;
  readonly cancelDrag: () => void;
  readonly applyMove: () => void;
  readonly switchToNumericPanel: (
    axis: GizmoAxis | null,
    kind: 'move' | 'rotate' | 'scale',
  ) => void;
};

function recomputeDragSnapForModifiers(
  args: DragKeyboardCaptureArgs,
  modifiers: GizmoModifiers,
): void {
  args.setModifiers(modifiers);
  const drag = args.dragRef.current;
  if (!drag || args.typedBufferRef.current !== null) return;
  const mod = getLoadedWorldView();
  if (!mod) {
    void loadWorldView().catch(() => undefined);
    return;
  }
  const currentRay = mod.screenRayAt(drag.lastPointerPx, args.camera, args.viewport);
  if (mod.isScaleHandle(drag.handle)) {
    args.setScaleSync(
      mod.computeGizmoScaleDrag({
        handle: drag.handle,
        startScale: drag.startScale,
        startHitWorldMm: drag.startHitWorldMm,
        pivotAtDragStartMm: drag.pivotAtDragStartMm,
        currentRay,
        camera: args.camera,
        viewport: args.viewport,
        snapStep: mod.resolveScaleSnapStep(args.snapMode, modifiers),
        uniform: args.uniformScale,
      }),
    );
    return;
  }
  if (mod.isRotationHandle(drag.handle)) {
    args.setRotationSync(
      mod.computeGizmoRotationDragDeg({
        handle: drag.handle,
        startRotationDeg: drag.startRotationDeg,
        startHitWorldMm: drag.startHitWorldMm,
        pivotAtDragStartMm: drag.pivotAtDragStartMm,
        currentRay,
        camera: args.camera,
        snapDeg: mod.resolveAngleSnapDeg(args.snapMode, modifiers),
      }),
    );
    return;
  }
  args.setDeltaSync(
    mod.computeGizmoDragDelta({
      handle: drag.handle,
      startDeltaMm: drag.startDeltaMm,
      startHitWorldMm: drag.startHitWorldMm,
      pivotAtDragStartMm: drag.pivotAtDragStartMm,
      currentRay,
      camera: args.camera,
      snapStepMm: mod.resolveSnapStepMm(args.snapMode, args.gridSizeMm, modifiers),
    }),
  );
}

export function useDragKeyboardCapture(args: DragKeyboardCaptureArgs): void {
  useEffect(() => {
    if (!args.activeHandle) return undefined;
    const axis = axisForHandle(args.activeHandle);
    const recomputeSnap = (modifiers: GizmoModifiers): void => {
      recomputeDragSnapForModifiers(args, modifiers);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      handleDragKeyDown(event, axis, { ...args, recomputeSnap });
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === 'Control' || event.key === 'Shift') {
        recomputeSnap({ ctrl: event.ctrlKey, shift: event.shiftKey });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [args]);
}

export type MovePointerDeps = {
  readonly open: boolean;
  readonly mode: GizmoMode;
  readonly uniformScale: boolean;
  readonly zLocked?: boolean | undefined;
  readonly currentPivotMm: Vec3Mm | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly snapMode: GizmoSnapMode;
  readonly gridSizeMm: number;
  readonly dragRef: { current: DragOrigin | null };
  readonly deltaRef: { current: Vec3Mm };
  readonly rotationRef: { current: Vec3 };
  readonly scaleRef: { current: Vec3 };
  readonly typedBufferRef: { current: string | null };
  readonly setHoveredHandle: (h: GizmoHandleId | null) => void;
  readonly setActiveHandle: (h: GizmoHandleId | null) => void;
  readonly setLastActiveHandle: (h: GizmoHandleId | null) => void;
  readonly setModifiers: (m: GizmoModifiers) => void;
  readonly setTypedBuffer: (b: string | null) => void;
  readonly setPointerPx: (p: { readonly x: number; readonly y: number } | null) => void;
  readonly setDeltaSync: (next: Vec3Mm) => void;
  readonly setRotationSync: (next: Vec3) => void;
  readonly setScaleSync: (next: Vec3) => void;
  readonly cancelDrag: () => void;
  readonly closeSession: () => void;
};

function startGizmoDrag(
  args: MovePointerDeps,
  point: { x: number; y: number },
  mods: GizmoModifiers,
): boolean {
  if (!args.open || !args.currentPivotMm) return false;
  const mod = getLoadedWorldView();
  if (!mod) {
    void loadWorldView().catch(() => undefined);
    return false;
  }
  const hit = mod.pickGizmoHandle({
    pointerPx: point,
    pivotMm: args.currentPivotMm,
    camera: args.camera,
    viewport: args.viewport,
    mode: args.mode,
    zLocked: args.zLocked,
  });
  if (!hit) return false;
  const startHit = mod.computeGizmoHandleStartHit({
    handle: hit,
    ray: mod.screenRayAt(point, args.camera, args.viewport),
    pivotMm: args.currentPivotMm,
    camera: args.camera,
  });
  if (!startHit) return false;
  args.dragRef.current = {
    handle: hit,
    startDeltaMm: args.deltaRef.current,
    startRotationDeg: args.rotationRef.current,
    startScale: args.scaleRef.current,
    startHitWorldMm: startHit,
    pivotAtDragStartMm: args.currentPivotMm,
    lastPointerPx: point,
  };
  args.typedBufferRef.current = null;
  args.setTypedBuffer(null);
  args.setModifiers(mods);
  args.setPointerPx(point);
  args.setActiveHandle(hit);
  args.setLastActiveHandle(hit);
  args.setHoveredHandle(hit);
  return true;
}

function updateGizmoDrag(
  args: MovePointerDeps,
  point: { x: number; y: number },
  mods: GizmoModifiers,
): void {
  const drag = args.dragRef.current;
  if (!drag) return;
  drag.lastPointerPx = point;
  args.setPointerPx(point);
  args.setModifiers(mods);
  if (args.typedBufferRef.current !== null) return;
  const mod = getLoadedWorldView();
  if (!mod) {
    void loadWorldView().catch(() => undefined);
    return;
  }
  const currentRay = mod.screenRayAt(point, args.camera, args.viewport);
  if (mod.isScaleHandle(drag.handle)) {
    const snapStep = mod.resolveScaleSnapStep(args.snapMode, mods);
    args.setScaleSync(
      mod.computeGizmoScaleDrag({
        handle: drag.handle,
        startScale: drag.startScale,
        startHitWorldMm: drag.startHitWorldMm,
        pivotAtDragStartMm: drag.pivotAtDragStartMm,
        currentRay,
        camera: args.camera,
        viewport: args.viewport,
        snapStep,
        uniform: args.uniformScale,
      }),
    );
    return;
  }
  if (mod.isRotationHandle(drag.handle)) {
    const snapDeg = mod.resolveAngleSnapDeg(args.snapMode, mods);
    args.setRotationSync(
      mod.computeGizmoRotationDragDeg({
        handle: drag.handle,
        startRotationDeg: drag.startRotationDeg,
        startHitWorldMm: drag.startHitWorldMm,
        pivotAtDragStartMm: drag.pivotAtDragStartMm,
        currentRay,
        camera: args.camera,
        snapDeg,
      }),
    );
    return;
  }
  const step = mod.resolveSnapStepMm(args.snapMode, args.gridSizeMm, mods);
  args.setDeltaSync(
    mod.computeGizmoDragDelta({
      handle: drag.handle,
      startDeltaMm: drag.startDeltaMm,
      startHitWorldMm: drag.startHitWorldMm,
      pivotAtDragStartMm: drag.pivotAtDragStartMm,
      currentRay,
      camera: args.camera,
      snapStepMm: step,
    }),
  );
}

export function useMovePointerHandlers(args: MovePointerDeps) {
  const onHoverPointer = useCallback(
    (point: { x: number; y: number }) => {
      if (!args.open || !args.currentPivotMm || args.dragRef.current) return;
      const mod = getLoadedWorldView();
      if (!mod) {
        void loadWorldView().catch(() => undefined);
        return;
      }
      args.setHoveredHandle(
        mod.pickGizmoHandle({
          pointerPx: point,
          pivotMm: args.currentPivotMm,
          camera: args.camera,
          viewport: args.viewport,
          mode: args.mode,
          zLocked: args.zLocked,
        }),
      );
    },
    [args],
  );
  const onHoverEnd = useCallback(() => {
    if (!args.dragRef.current) args.setHoveredHandle(null);
  }, [args]);
  const onDragStart = useCallback(
    (point: { x: number; y: number }, mods: GizmoModifiers) => startGizmoDrag(args, point, mods),
    [args],
  );
  const onDragMove = useCallback(
    (point: { x: number; y: number }, mods: GizmoModifiers) => {
      updateGizmoDrag(args, point, mods);
    },
    [args],
  );
  const onDragEnd = useCallback(() => {
    args.dragRef.current = null;
    args.typedBufferRef.current = null;
    args.setTypedBuffer(null);
    args.setActiveHandle(null);
    args.setModifiers(NO_MODS);
  }, [args]);
  const onRightClickCancel = useCallback(() => {
    if (args.dragRef.current) args.cancelDrag();
    else args.closeSession();
  }, [args]);
  return { onHoverPointer, onHoverEnd, onDragStart, onDragMove, onDragEnd, onRightClickCancel };
}

export function buildGizmoDragKeyboardArgs(
  deps: {
    readonly gridSizeMm: number;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly doc: ProjectDocument;
  },
  st: {
    readonly activeHandle: GizmoHandleId | null;
    readonly dragRef: { current: DragOrigin | null };
    readonly snapMode: GizmoSnapMode;
    readonly uniformScale: boolean;
    readonly typedBufferRef: { current: string | null };
    readonly setTypedBuffer: (v: string | null) => void;
    readonly setModifiers: (m: GizmoModifiers) => void;
    readonly setDeltaSync: (next: Vec3Mm) => void;
    readonly setRotationSync: (next: Vec3) => void;
    readonly setScaleSync: (next: Vec3) => void;
  },
  actions: {
    readonly cancelDrag: () => void;
    readonly applyMove: () => void;
    readonly switchToNumericPanel: (
      axis: GizmoAxis | null,
      kind?: 'move' | 'rotate' | 'scale',
    ) => void;
  },
) {
  return {
    activeHandle: st.activeHandle,
    dragRef: st.dragRef,
    snapMode: st.snapMode,
    uniformScale: st.uniformScale,
    gridSizeMm: deps.gridSizeMm,
    camera: deps.camera,
    viewport: deps.viewport,
    units: deps.doc.units,
    typedBufferRef: st.typedBufferRef,
    setTypedBuffer: st.setTypedBuffer,
    setModifiers: st.setModifiers,
    setDeltaSync: st.setDeltaSync,
    setRotationSync: st.setRotationSync,
    setScaleSync: st.setScaleSync,
    cancelDrag: actions.cancelDrag,
    applyMove: actions.applyMove,
    switchToNumericPanel: actions.switchToNumericPanel,
  };
}

export function buildGizmoPointerHandlerArgs(
  deps: {
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly gridSizeMm: number;
  },
  st: {
    readonly open: boolean;
    readonly mode: GizmoMode;
    readonly uniformScale: boolean;
    readonly dragRef: { current: DragOrigin | null };
    readonly deltaRef: { current: Vec3Mm };
    readonly rotationRef: { current: Vec3 };
    readonly scaleRef: { current: Vec3 };
    readonly typedBufferRef: { current: string | null };
    readonly snapMode: GizmoSnapMode;
    readonly setHoveredHandle: (h: GizmoHandleId | null) => void;
    readonly setActiveHandle: (h: GizmoHandleId | null) => void;
    readonly setLastActiveHandle: (h: GizmoHandleId | null) => void;
    readonly setModifiers: (m: GizmoModifiers) => void;
    readonly setTypedBuffer: (b: string | null) => void;
    readonly setPointerPx: (p: { readonly x: number; readonly y: number } | null) => void;
    readonly setDeltaSync: (next: Vec3Mm) => void;
    readonly setRotationSync: (next: Vec3) => void;
    readonly setScaleSync: (next: Vec3) => void;
    readonly closeSession: () => void;
  },
  currentPivotMm: Vec3Mm | null,
  cancelDrag: () => void,
): MovePointerDeps {
  return {
    open: st.open,
    mode: st.mode,
    uniformScale: st.uniformScale,
    currentPivotMm,
    camera: deps.camera,
    viewport: deps.viewport,
    snapMode: st.snapMode,
    gridSizeMm: deps.gridSizeMm,
    dragRef: st.dragRef,
    deltaRef: st.deltaRef,
    rotationRef: st.rotationRef,
    scaleRef: st.scaleRef,
    typedBufferRef: st.typedBufferRef,
    setHoveredHandle: st.setHoveredHandle,
    setActiveHandle: st.setActiveHandle,
    setLastActiveHandle: st.setLastActiveHandle,
    setModifiers: st.setModifiers,
    setTypedBuffer: st.setTypedBuffer,
    setPointerPx: st.setPointerPx,
    setDeltaSync: st.setDeltaSync,
    setRotationSync: st.setRotationSync,
    setScaleSync: st.setScaleSync,
    cancelDrag,
    closeSession: st.closeSession,
  };
}
