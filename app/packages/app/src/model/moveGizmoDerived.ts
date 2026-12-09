import { useEffect, useMemo, useRef } from 'react';
import { isZeroVec3Deg, type Vec3, type Vec3Mm } from '@3da/core';
import type {
  GizmoHandleId,
  GizmoModifiers,
  GizmoSnapMode,
  MoveGizmoRenderState,
  WorldSolidMesh,
} from '@3da/render';
import type { AppRuntime } from '../runtime';
import type { WorldViewModule } from '../world/worldViewLoader';
import { axisForHandle, primaryAxisFromDelta } from './moveGizmoAxis';
import type { MoveGizmoSessionDeps } from './useMoveGizmoSession';

export type MoveDerivedInput = {
  readonly open: boolean;
  readonly editingFeatureId?: string | null | undefined;
  readonly pivotMm: Vec3Mm | null;
  readonly targetHandleIds: readonly string[];
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg: Vec3;
  readonly zLocked?: boolean | undefined;
  readonly snapMode: GizmoSnapMode;
  readonly hoveredHandle: GizmoHandleId | null;
  readonly activeHandle: GizmoHandleId | null;
  readonly lastActiveHandle: GizmoHandleId | null;
  readonly modifiers: GizmoModifiers;
  readonly typedBuffer: string | null;
  readonly pointerPx: { readonly x: number; readonly y: number } | null;
};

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
  const layout = useMemo(
    () =>
      st.open && currentPivotMm && worldView
        ? worldView.computeGizmoScreenLayout(currentPivotMm, deps.camera, deps.viewport)
        : null,
    [currentPivotMm, deps.camera, deps.viewport, st.open, worldView],
  );
  const hasNonZero =
    Math.hypot(st.deltaMm.x, st.deltaMm.y, st.deltaMm.z) > 1e-6 || !isZeroVec3Deg(st.rotationDeg);
  const renderState: MoveGizmoRenderState | null =
    st.open && st.pivotMm
      ? {
          pivotMm: st.pivotMm,
          deltaMm: st.deltaMm,
          rotationDeg: st.rotationDeg,
          zLocked: st.zLocked,
          movingHandleIds: st.editingFeatureId ? [] : st.targetHandleIds,
          hoveredHandle:
            st.hoveredHandle ??
            (st.activeHandle === null && hasNonZero ? st.lastActiveHandle : null),
          activeHandle: st.activeHandle,
          snapStepMm,
        }
      : null;
  const labels = useMemo(
    () =>
      layout && worldView
        ? worldView.buildGizmoLabels(layout, st.hoveredHandle, st.activeHandle)
        : [],
    [layout, st.activeHandle, st.hoveredHandle, worldView],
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
            units: deps.doc.units,
            snapMode: st.snapMode,
            snapStepMm,
            snapDeg,
            modifiers: st.modifiers,
            typedAxis: axisForHandle(st.activeHandle),
            typedBuffer: st.typedBuffer,
            pointerPx: st.pointerPx,
            layout,
          })
        : null,
    [deps.doc.units, layout, snapDeg, snapStepMm, st, worldView],
  );
  const moveHint =
    st.typedBuffer !== null
      ? 'type a value · Tab next · Enter OK · Esc cancel'
      : 'drag an arrow or ring, or type a value';
  return { renderState, labels, anchors, activeAxis, readout, moveHint };
}

export function usePublishMoveGizmoPreview(
  runtime: AppRuntime,
  open: boolean,
  solids: readonly WorldSolidMesh[],
  targetHandleIds: readonly string[],
  deltaMm: Vec3Mm,
  rotationDeg: Vec3,
  pivotMm: Vec3Mm | null,
  editingFeatureId: string | null = null,
): void {
  const publishedRef = useRef(false);
  const hasTransform =
    editingFeatureId === null &&
    (Math.hypot(deltaMm.x, deltaMm.y, deltaMm.z) > 1e-6 || !isZeroVec3Deg(rotationDeg));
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
        ...(isZeroVec3Deg(rotationDeg) || !pivotMm ? {} : { rotationDeg, pivotMm }),
      });
    } else if (publishedRef.current) {
      publishedRef.current = false;
      store.set(null);
    }
  }, [deltaMm, hasTransform, movingSolids, open, pivotMm, rotationDeg, runtime]);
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
