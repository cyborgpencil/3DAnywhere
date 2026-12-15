import { useEffect, useMemo, useRef } from 'react';
import {
  IDENTITY_SCALE,
  isFeatureEnabled,
  isIdentityScale,
  isZeroVec3Deg,
  type CameraState,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  GizmoHandleId,
  GizmoMode,
  GizmoModifiers,
  GizmoSnapMode,
  MoveGizmoRenderState,
  WorldSolidMesh,
} from '@3da/render';
import type { ImperativeMoveGizmoSync } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import type { WorldViewModule } from '../world/worldViewLoader';
import { axisForHandle, primaryAxisFromDelta } from './moveGizmoAxis';
import type { MoveGizmoSessionDeps } from './useMoveGizmoSession';

export type MoveDerivedInput = {
  readonly open: boolean;
  readonly mode: GizmoMode;
  readonly editingFeatureId?: string | null | undefined;
  readonly pivotMm: Vec3Mm | null;
  readonly customOrigin?: boolean | undefined;
  readonly targetHandleIds: readonly string[];
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly scale: Vec3;
  readonly zLocked?: boolean | undefined;
  readonly snapMode: GizmoSnapMode;
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly lastActiveHandle: GizmoHandleId | null;
  readonly modifiers: GizmoModifiers;
  readonly typedBuffer: string | null;
  readonly pointerPx: { readonly x: number; readonly y: number } | null;
};

function hintForMode(mode: GizmoMode, typing: boolean): string {
  if (typing) return 'type a value · Tab next · Enter OK · Esc cancel';
  if (mode === 'rotate') return 'drag a ring or type an angle · click another body to switch';
  if (mode === 'scale') return 'drag an axis cube or center · click another body to switch';
  return 'drag arrows or planes · click another body to switch';
}

function projectImperativeGizmo(
  camera: CameraState,
  args: {
    readonly deps: MoveGizmoSessionDeps;
    readonly st: MoveDerivedInput;
    readonly currentPivotMm: Vec3Mm;
    readonly worldView: WorldViewModule;
    readonly snapStepMm: number | null;
    readonly snapDeg: number | null;
    readonly snapScaleStep: number | null;
  },
) {
  const { deps, st, currentPivotMm, worldView, snapStepMm, snapDeg, snapScaleStep } = args;
  const nextLayout = worldView.computeGizmoScreenLayout(currentPivotMm, camera, deps.viewport);
  const nextLabels = worldView.buildGizmoLabels(
    nextLayout,
    st.hoveredHandle,
    st.activeHandle,
    st.mode,
  );
  const nextAnchors = worldView.buildGizmoAnchors(nextLayout);
  const nextReadout = worldView.buildMoveReadout({
    activeHandle: st.activeHandle,
    lastActiveHandle: st.lastActiveHandle,
    deltaMm: st.deltaMm,
    rotationDeg: st.rotationDeg,
    scale: st.scale,
    units: deps.doc.units,
    snapMode: st.snapMode,
    snapStepMm,
    snapDeg,
    snapScaleStep,
    modifiers: st.modifiers,
    typedAxis: axisForHandle(st.activeHandle),
    typedBuffer: st.typedBuffer,
    pointerPx: st.pointerPx,
    layout: nextLayout,
  });
  return {
    labels: nextLabels,
    anchors: nextAnchors,
    readoutPos: nextReadout ? { x: nextReadout.x, y: nextReadout.y } : null,
  };
}

function useImperativeGizmoSync(args: {
  readonly deps: MoveGizmoSessionDeps;
  readonly st: MoveDerivedInput;
  readonly currentPivotMm: Vec3Mm | null;
  readonly worldView: WorldViewModule | null;
  readonly snapStepMm: number | null;
  readonly snapDeg: number | null;
  readonly snapScaleStep: number | null;
}): ImperativeMoveGizmoSync | undefined {
  const { deps, st, currentPivotMm, worldView, snapStepMm, snapDeg, snapScaleStep } = args;
  return useMemo<ImperativeMoveGizmoSync | undefined>(() => {
    if (
      !isFeatureEnabled('imperativeCameraOverlays') ||
      !st.open ||
      !currentPivotMm ||
      !worldView
    ) {
      return undefined;
    }
    return {
      host: deps.runtime.imperativeCamera,
      project: (camera: CameraState) =>
        projectImperativeGizmo(camera, {
          deps,
          st,
          currentPivotMm,
          worldView,
          snapStepMm,
          snapDeg,
          snapScaleStep,
        }),
    };
  }, [currentPivotMm, deps, snapDeg, snapScaleStep, snapStepMm, st, worldView]);
}

function buildMoveRenderState(
  st: MoveDerivedInput,
  snapStepMm: number | null,
): MoveGizmoRenderState | null {
  if (!st.open || !st.pivotMm) return null;
  const hasNonZero =
    Math.hypot(st.deltaMm.x, st.deltaMm.y, st.deltaMm.z) > 1e-6 ||
    !isZeroVec3Deg(st.rotationDeg) ||
    !isIdentityScale(st.scale);
  return {
    mode: st.mode,
    pivotMm: st.pivotMm,
    customOrigin: st.customOrigin,
    deltaMm: st.deltaMm,
    rotationDeg: st.rotationDeg,
    scale: st.scale,
    zLocked: st.zLocked,
    movingHandleIds: st.editingFeatureId ? [] : st.targetHandleIds,
    hoveredHandle:
      st.hoveredHandle ?? (st.activeHandle === null && hasNonZero ? st.lastActiveHandle : null),
    activeHandle: st.activeHandle,
    snapStepMm,
  };
}

export function useMoveDerivedView(
  deps: MoveGizmoSessionDeps,
  st: MoveDerivedInput,
  currentPivotMm: Vec3Mm | null,
  worldView: WorldViewModule | null,
) {
  const snapStepMm = worldView
    ? worldView.resolveSnapStepMm(st.snapMode, deps.gridSizeMm, st.modifiers)
    : null;
  const snapDeg = worldView ? worldView.resolveAngleSnapDeg(st.snapMode, st.modifiers) : null;
  const snapScaleStep = worldView
    ? worldView.resolveScaleSnapStep(st.snapMode, st.modifiers)
    : null;
  const { camera: fallbackCamera, getCamera, viewport } = deps;
  const layout = useMemo(
    () =>
      st.open && currentPivotMm && worldView
        ? worldView.computeGizmoScreenLayout(
            currentPivotMm,
            getCamera?.() ?? fallbackCamera,
            viewport,
          )
        : null,
    [currentPivotMm, fallbackCamera, getCamera, st.open, viewport, worldView],
  );
  const renderState = buildMoveRenderState(st, snapStepMm);
  const labels = useMemo(
    () =>
      layout && worldView
        ? worldView.buildGizmoLabels(layout, st.hoveredHandle, st.activeHandle, st.mode)
        : [],
    [layout, st.activeHandle, st.hoveredHandle, st.mode, worldView],
  );
  const anchors = useMemo(
    () => (layout && worldView ? worldView.buildGizmoAnchors(layout) : null),
    [layout, worldView],
  );
  const activeAxis = primaryAxisFromDelta(st.activeHandle ?? st.lastActiveHandle, st.deltaMm);
  const readout = useMemo(
    () =>
      layout && worldView
        ? worldView.buildMoveReadout({
            activeHandle: st.activeHandle,
            lastActiveHandle: st.lastActiveHandle,
            deltaMm: st.deltaMm,
            rotationDeg: st.rotationDeg,
            scale: st.scale,
            units: deps.doc.units,
            snapMode: st.snapMode,
            snapStepMm,
            snapDeg,
            snapScaleStep,
            modifiers: st.modifiers,
            typedAxis: axisForHandle(st.activeHandle),
            typedBuffer: st.typedBuffer,
            pointerPx: st.pointerPx,
            layout,
          })
        : null,
    [deps.doc.units, layout, snapDeg, snapScaleStep, snapStepMm, st, worldView],
  );
  const moveHint = hintForMode(st.mode, st.typedBuffer !== null);
  const imperativeSync = useImperativeGizmoSync({
    deps,
    st,
    currentPivotMm,
    worldView,
    snapStepMm,
    snapDeg,
    snapScaleStep,
  });
  return { renderState, labels, anchors, activeAxis, readout, moveHint, imperativeSync };
}

export function usePublishMoveGizmoPreview(
  runtime: AppRuntime,
  open: boolean,
  solids: readonly WorldSolidMesh[],
  targetHandleIds: readonly string[],
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  scale: Vec3 = IDENTITY_SCALE,
  pivotMm: Vec3Mm | null = null,
  editingFeatureId: string | null = null,
): void {
  const publishedRef = useRef(false);
  const hasScale = !isIdentityScale(scale);
  const hasTransform =
    editingFeatureId === null &&
    (Math.hypot(deltaMm.x, deltaMm.y, deltaMm.z) > 1e-6 || !isZeroVec3Deg(rotationDeg) || hasScale);
  const movingSolids = useMemo(
    () =>
      open && hasTransform
        ? targetHandleIds
            .map((id) => solids.find((s) => s.handleId === id))
            .filter((s): s is WorldSolidMesh => s !== undefined)
        : [],
    [hasTransform, open, solids, targetHandleIds],
  );
  useEffect(() => {
    const store = runtime.model.externalToolPreview;
    if (open && hasTransform && movingSolids.length > 0) {
      publishedRef.current = true;
      store.set({
        editingFeatureId: null,
        tone: 'add',
        meshes: movingSolids,
        offsetMm: deltaMm,
        ...(isZeroVec3Deg(rotationDeg) || !pivotMm ? {} : { rotationDeg }),
        ...(hasScale && pivotMm ? { scale } : {}),
        ...(pivotMm && (!isZeroVec3Deg(rotationDeg) || hasScale) ? { pivotMm } : {}),
      });
    } else if (publishedRef.current) {
      publishedRef.current = false;
      store.set(null);
    }
  }, [deltaMm, hasScale, hasTransform, movingSolids, open, pivotMm, rotationDeg, runtime, scale]);
  useEffect(
    () => () => {
      if (publishedRef.current) {
        publishedRef.current = false;
        runtime.model.externalToolPreview.set(null);
      }
    },
    [runtime],
  );
}
