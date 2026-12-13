import { useCallback, useRef, useState } from 'react';
import { IDENTITY_SCALE, type MoveFeature, type Vec3, type Vec3Mm } from '@3da/core';
import type {
  GizmoHandleId,
  GizmoMode,
  GizmoModifiers,
  GizmoSnapMode,
  WorldSolidMesh,
} from '@3da/render';
import { NO_MODS, ZERO_DELTA, ZERO_ROT, type DragOrigin } from './moveGizmoHooks';

export function useMoveTransientRefs() {
  const deltaRef = useRef<Vec3Mm>(ZERO_DELTA);
  const rotationRef = useRef<Vec3>(ZERO_ROT);
  const scaleRef = useRef<Vec3>(IDENTITY_SCALE);
  const uniformScaleRef = useRef(true);
  const modeRef = useRef<GizmoMode>('move');
  const typedBufferRef = useRef<string | null>(null);
  const dragRef = useRef<DragOrigin | null>(null);
  const applyingRef = useRef(false);
  const pendingReselectRef = useRef<readonly string[] | null>(null);
  const targetFeatureIdsRef = useRef<readonly string[]>([]);
  return {
    deltaRef,
    rotationRef,
    scaleRef,
    uniformScaleRef,
    modeRef,
    typedBufferRef,
    dragRef,
    applyingRef,
    pendingReselectRef,
    targetFeatureIdsRef,
  };
}

function useMoveHandleUiState() {
  const [hoveredHandle, setHoveredHandle] = useState<GizmoHandleId | null>(null);
  const [activeHandle, setActiveHandle] = useState<GizmoHandleId | null>(null);
  const [lastActiveHandle, setLastActiveHandle] = useState<GizmoHandleId | null>(null);
  const [modifiers, setModifiers] = useState<GizmoModifiers>(NO_MODS);
  const [typedBuffer, setTypedBuffer] = useState<string | null>(null);
  const [pointerPx, setPointerPx] = useState<{ readonly x: number; readonly y: number } | null>(
    null,
  );
  const resetUi = useCallback(() => {
    setHoveredHandle(null);
    setActiveHandle(null);
    setLastActiveHandle(null);
    setModifiers(NO_MODS);
    setTypedBuffer(null);
    setPointerPx(null);
  }, []);
  return {
    hoveredHandle,
    setHoveredHandle,
    activeHandle,
    setActiveHandle,
    lastActiveHandle,
    setLastActiveHandle,
    modifiers,
    setModifiers,
    typedBuffer,
    setTypedBuffer,
    pointerPx,
    setPointerPx,
    resetUi,
  };
}

function useMoveTransformStates(refs: ReturnType<typeof useMoveTransientRefs>) {
  const [deltaMm, setDeltaMm] = useState<Vec3Mm>(ZERO_DELTA);
  const [rotationDeg, setRotationDeg] = useState<Vec3>(ZERO_ROT);
  const [scale, setScale] = useState<Vec3>(IDENTITY_SCALE);
  const [uniformScale, setUniformScale] = useState(true);
  const [snapMode, setSnapMode] = useState<GizmoSnapMode>('1mm');
  const setDeltaSync = useCallback(
    (next: Vec3Mm) => {
      refs.deltaRef.current = next;
      setDeltaMm(next);
    },
    [refs.deltaRef],
  );
  const setRotationSync = useCallback(
    (next: Vec3) => {
      refs.rotationRef.current = next;
      setRotationDeg(next);
    },
    [refs.rotationRef],
  );
  const setScaleSync = useCallback(
    (next: Vec3) => {
      refs.scaleRef.current = next;
      setScale(next);
    },
    [refs.scaleRef],
  );
  const setUniformScaleSync = useCallback(
    (next: boolean) => {
      refs.uniformScaleRef.current = next;
      setUniformScale(next);
    },
    [refs.uniformScaleRef],
  );
  return {
    deltaMm,
    setDeltaMm,
    rotationDeg,
    setRotationDeg,
    scale,
    setScale,
    uniformScale,
    setUniformScaleSync,
    snapMode,
    setSnapMode,
    setDeltaSync,
    setRotationSync,
    setScaleSync,
  };
}

/** Manages transient state, refs, and resets for a 3D Transform gizmo session. */
export function useMoveSessionState() {
  const [open, setOpen] = useState(false);
  const [mode, setModeState] = useState<GizmoMode>('move');
  const [editingFeature, setEditingFeature] = useState<MoveFeature | null>(null);
  const editingFeatureRef = useRef<MoveFeature | null>(null);
  const [priorMeshes, setPriorMeshes] = useState<readonly WorldSolidMesh[]>([]);
  const [pivotMm, setPivotMm] = useState<Vec3Mm | null>(null);
  const [targetHandleIds, setTargetHandleIds] = useState<readonly string[]>([]);
  const { resetUi, ...handleUi } = useMoveHandleUiState();
  const refs = useMoveTransientRefs();
  const tx = useMoveTransformStates(refs);
  const setMode = useCallback(
    (next: GizmoMode) => {
      refs.modeRef.current = next;
      refs.dragRef.current = null;
      refs.typedBufferRef.current = null;
      handleUi.setHoveredHandle(null);
      handleUi.setActiveHandle(null);
      handleUi.setLastActiveHandle(null);
      handleUi.setTypedBuffer(null);
      handleUi.setModifiers(NO_MODS);
      setModeState(next);
    },
    [handleUi, refs.dragRef, refs.modeRef, refs.typedBufferRef],
  );
  const resetTransient = useCallback(() => {
    refs.dragRef.current = null;
    refs.applyingRef.current = false;
    refs.typedBufferRef.current = null;
    refs.deltaRef.current = ZERO_DELTA;
    refs.rotationRef.current = ZERO_ROT;
    refs.scaleRef.current = IDENTITY_SCALE;
    tx.setDeltaMm(ZERO_DELTA);
    tx.setRotationDeg(ZERO_ROT);
    tx.setScale(IDENTITY_SCALE);
    resetUi();
  }, [refs, resetUi, tx]);
  const closeSession = useCallback(() => {
    resetTransient();
    editingFeatureRef.current = null;
    refs.targetFeatureIdsRef.current = [];
    setEditingFeature(null);
    setPriorMeshes([]);
    setOpen(false);
    setPivotMm(null);
    setTargetHandleIds([]);
  }, [refs.targetFeatureIdsRef, resetTransient]);
  return {
    open,
    setOpen,
    mode,
    setMode,
    editingFeature,
    setEditingFeature,
    editingFeatureRef,
    priorMeshes,
    setPriorMeshes,
    pivotMm,
    setPivotMm,
    targetHandleIds,
    setTargetHandleIds,
    ...tx,
    ...handleUi,
    ...refs,
    resetTransient,
    closeSession,
  };
}

export type MoveState = ReturnType<typeof useMoveSessionState>;
