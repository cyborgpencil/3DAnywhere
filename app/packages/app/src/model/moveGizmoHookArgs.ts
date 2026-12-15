import type { CameraState, ProjectDocument, Vec3, Vec3Mm } from '@3da/core';
import type {
  GizmoAxis,
  GizmoHandleId,
  GizmoMode,
  GizmoModifiers,
  GizmoSnapMode,
} from '@3da/render';
import type { DragOrigin, MovePointerDeps } from './moveGizmoHooks';

export function buildGizmoDragKeyboardArgs(
  deps: {
    readonly gridSizeMm: number;
    readonly camera: CameraState;
    readonly getCamera?: (() => CameraState) | undefined;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly doc: ProjectDocument;
  },
  st: {
    readonly activeHandle: GizmoHandleId | null;
    readonly pickOriginActive: boolean;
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
    readonly cancelPickOrigin: () => void;
    readonly applyMove: () => void;
    readonly switchToNumericPanel: (
      axis: GizmoAxis | null,
      kind?: 'move' | 'rotate' | 'scale',
    ) => void;
  },
) {
  return {
    activeHandle: st.activeHandle,
    pickOriginActive: st.pickOriginActive,
    dragRef: st.dragRef,
    snapMode: st.snapMode,
    uniformScale: st.uniformScale,
    gridSizeMm: deps.gridSizeMm,
    camera: deps.camera,
    getCamera: deps.getCamera,
    viewport: deps.viewport,
    units: deps.doc.units,
    typedBufferRef: st.typedBufferRef,
    setTypedBuffer: st.setTypedBuffer,
    setModifiers: st.setModifiers,
    setDeltaSync: st.setDeltaSync,
    setRotationSync: st.setRotationSync,
    setScaleSync: st.setScaleSync,
    cancelDrag: actions.cancelDrag,
    cancelPickOrigin: actions.cancelPickOrigin,
    applyMove: actions.applyMove,
    switchToNumericPanel: actions.switchToNumericPanel,
  };
}

export function buildGizmoPointerHandlerArgs(
  deps: {
    readonly camera: CameraState;
    readonly getCamera?: (() => CameraState) | undefined;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly gridSizeMm: number;
  },
  st: {
    readonly open: boolean;
    readonly mode: GizmoMode;
    readonly pickOriginActive: boolean;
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
  cancelPickOrigin: () => void,
): MovePointerDeps {
  return {
    open: st.open,
    mode: st.mode,
    pickOriginActive: st.pickOriginActive,
    uniformScale: st.uniformScale,
    currentPivotMm,
    camera: deps.camera,
    getCamera: deps.getCamera,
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
    cancelPickOrigin,
    closeSession: st.closeSession,
  };
}
