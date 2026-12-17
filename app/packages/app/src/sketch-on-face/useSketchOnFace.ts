import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isFaceOutlineReference,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type ToolManagerSnapshot,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import {
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  planSyncSketchFaceReferences,
} from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { createSketchOnFace } from '../sketchViewCubeHandlers';
import {
  buildFaceChromeElement,
  buildFaceContextMenuOption,
  computeActiveFaceChrome,
  computeUpdatedChip,
} from './faceChromeHelpers';
import { buildSketchPlaneMenu } from './sketchPlaneMenu';
import { useAutoSketchPlane } from './useAutoSketchPlane';
import { useNewSketchPicker } from './newSketchPlanePicker';
import { useChangeSketchPlane } from './useChangeSketchPlane';

export type SketchOnFaceDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId?: string | null | undefined;
  readonly toolSnapshot?: ToolManagerSnapshot | undefined;
  readonly extrudeOpen: boolean;
  readonly moveOpen: boolean;
  readonly built: RebuildResult | null;
  readonly builtMeshes: readonly BodyMeshView[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly autoPlaneLabel?: string | null | undefined;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (
    updater: (prev: readonly ModelSelectionRef[]) => readonly ModelSelectionRef[],
  ) => void;
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly onCreate3DSketch?: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useSyncFaceReferences(
  runtime: AppRuntime,
  doc: ProjectDocument,
  built: RebuildResult | null,
  builtMeshes: readonly BodyMeshView[],
  onReferencesUpdated: (sketchId: NodeId, featureName: string) => void,
): void {
  const lastSyncedRef = useRef<{
    built: RebuildResult | null;
    meshes: readonly BodyMeshView[];
  } | null>(null);
  useEffect(() => {
    if (lastSyncedRef.current?.built === built && lastSyncedRef.current.meshes === builtMeshes)
      return;
    lastSyncedRef.current = { built, meshes: builtMeshes };
    if (!built && builtMeshes.length === 0) return;
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'sketch') continue;
      const plane = doc.nodes[node.planeId];
      if (plane?.kind !== 'plane' || plane.source.kind !== 'face') continue;
      const hadExistingRefs = Object.values(node.entities).some((e) => isFaceOutlineReference(e));
      if (!hadExistingRefs && node.id !== doc.activeSketchId) continue;
      const plan = planSyncSketchFaceReferences({
        doc,
        sketchId: node.id,
        built,
        solids: builtMeshes,
        nextId: runtime.nextId,
        solver: runtime.solver,
      });
      if (plan?.changed && plan.commands.length > 0) {
        runtime.store.dispatchBatch('Update face references', [...plan.commands]);
        if (hadExistingRefs && plan.featureName) onReferencesUpdated(node.id, plan.featureName);
      }
    }
  }, [built, builtMeshes, doc, onReferencesUpdated, runtime]);
}

function useUpdatedReferenceNotice() {
  const [updatedNotice, setUpdatedNotice] = useState<{
    readonly sketchId: NodeId;
    readonly featureName: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );
  const onReferencesUpdated = useCallback((sketchId: NodeId, featureName: string) => {
    setUpdatedNotice({ sketchId, featureName });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setUpdatedNotice(null);
      timerRef.current = null;
    }, 4000);
  }, []);
  return { updatedNotice, onReferencesUpdated };
}

function executeCreateSketchOnFace(args: {
  readonly runtime: AppRuntime;
  readonly pickSolids: readonly BodyMeshView[] | readonly WorldSolidMesh[];
  readonly selectedFaceEval: ReturnType<typeof evaluateSelectedFaceForSketch>;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly silentIfNone: boolean;
}): boolean {
  if (!args.selectedFaceEval.ok) {
    if (!(args.silentIfNone && !args.selectedSolids.some((s) => s.kind === 'face'))) {
      args.showToast(args.selectedFaceEval.reason, 'warn');
    }
    return false;
  }
  const found = findFaceIdForPlane(
    args.pickSolids,
    args.selectedFaceEval.featureId,
    args.selectedFaceEval.plane,
  );
  const worldSegs = found ? extractFaceBoundarySegments(found.solid, found.faceId) : undefined;
  createSketchOnFace(args.runtime, args.selectedFaceEval, worldSegs);
  args.setOpenMenu('none');
  return true;
}

function buildFaceOutputs(
  deps: SketchOnFaceDeps,
  activeFaceChrome: ReturnType<typeof computeActiveFaceChrome>,
  updatedChip: ReturnType<typeof computeUpdatedChip>,
  updatedNotice: { readonly sketchId: NodeId; readonly featureName: string } | null,
  changePlane: ReturnType<typeof useChangeSketchPlane>,
  newSketchPicker: ReturnType<typeof useNewSketchPicker>,
  autoPlane: ReturnType<typeof useAutoSketchPlane>,
  selectedFaceEval: ReturnType<typeof evaluateSelectedFaceForSketch>,
  onCreateSketchOnFace: (opts?: { readonly silentIfNone?: boolean }) => boolean,
) {
  return {
    ...changePlane,
    ...autoPlane,
    onCreateSketchOnFace,
    onCreateSketchOnViewPlane: newSketchPicker.onCreateSketchOnViewPlane,
    onHoverViewPlane: newSketchPicker.onHoverViewPlane,
    newSketchPlanePreviews: newSketchPicker.planePreviews,
    onNewSketchCanvasHover: newSketchPicker.onCanvasHover,
    onNewSketchCanvasTap: newSketchPicker.onCanvasTap,
    onTap: (event: Parameters<typeof changePlane.onTap>[0]) =>
      changePlane.onTap(event) || newSketchPicker.onAuxEvent(event),
    contextMenuOption: buildFaceContextMenuOption(
      deps.uiMode,
      deps.extrudeOpen,
      deps.selectedSolids,
      selectedFaceEval,
      onCreateSketchOnFace,
    ),
    faceChrome: buildFaceChromeElement(
      activeFaceChrome,
      updatedChip,
      deps.runtime,
      changePlane.onStartChangePlane,
      autoPlane.autoPlaneLabel ?? deps.autoPlaneLabel,
      () => {
        deps.setOpenMenu('new-sketch');
      },
      deps.onCreate3DSketch,
      { deps, updatedNotice },
    ),
    sketchPlaneMenu: buildSketchPlaneMenu({
      uiMode: deps.uiMode,
      doc: deps.doc,
      runtime: deps.runtime,
      activeFaceChrome,
      autoPlaneLabel: autoPlane.autoPlaneLabel ?? deps.autoPlaneLabel,
      setOpenMenu: deps.setOpenMenu,
      onStartChangePlane: changePlane.onStartChangePlane,
      onChangeSketchBasePlane: changePlane.onChangeSketchBasePlane,
      onCreate3DSketch: deps.onCreate3DSketch,
      showToast: deps.showToast,
    }),
    facePlaneError: activeFaceChrome?.errorMessage ?? null,
    referenceBroken: activeFaceChrome?.referenceStatus === 'fixed-copy',
  };
}

/** Coordinates face-based sketch creation, auto-plane selection, reference sync, and broken-source errors. */
export function useSketchOnFace(deps: SketchOnFaceDeps) {
  const { runtime, doc, built, builtMeshes, solids, selectedSolids, setOpenMenu, showToast } = deps;
  const { updatedNotice, onReferencesUpdated } = useUpdatedReferenceNotice();
  const pickSolids = useMemo(
    () => (solids && solids.length > 0 ? solids.filter((s) => !s.preview) : builtMeshes),
    [builtMeshes, solids],
  );
  const selectedFaceEval = useMemo(
    () => evaluateSelectedFaceForSketch({ doc, built, solids: pickSolids, selectedSolids }),
    [doc, built, pickSolids, selectedSolids],
  );
  const shared = {
    runtime,
    doc,
    camera: deps.camera,
    viewport: deps.viewport,
    openMenu: deps.openMenu,
    setOpenMenu,
    built,
    builtMeshes,
    solids,
    setSelectedSolids: deps.setSelectedSolids,
    showToast,
  };
  const changePlane = useChangeSketchPlane({ ...shared, uiMode: deps.uiMode, selectedFaceEval });
  const newSketchPicker = useNewSketchPicker(shared);
  const autoPlane = useAutoSketchPlane({
    ...shared,
    uiMode: deps.uiMode,
    activeToolId: deps.activeToolId ?? null,
    toolSnapshot: deps.toolSnapshot ?? runtime.toolManager.getSnapshot(),
    solids: pickSolids,
  });
  useSyncFaceReferences(runtime, doc, built, builtMeshes, onReferencesUpdated);
  const onCreateSketchOnFace = useCallback(
    (opts?: { readonly silentIfNone?: boolean }): boolean =>
      executeCreateSketchOnFace({
        runtime,
        pickSolids,
        selectedFaceEval,
        selectedSolids,
        setOpenMenu,
        showToast,
        silentIfNone: opts?.silentIfNone ?? false,
      }),
    [pickSolids, runtime, selectedFaceEval, selectedSolids, setOpenMenu, showToast],
  );
  const activeFaceChrome = useMemo(() => computeActiveFaceChrome(deps), [deps]);
  const updatedChip = useMemo(
    () =>
      computeUpdatedChip({
        doc,
        camera: deps.camera,
        viewport: deps.viewport,
        updatedNotice,
        referenceStatus: activeFaceChrome?.referenceStatus,
      }),
    [activeFaceChrome?.referenceStatus, deps.camera, deps.viewport, doc, updatedNotice],
  );
  return buildFaceOutputs(
    deps,
    activeFaceChrome,
    updatedChip,
    updatedNotice,
    changePlane,
    newSketchPicker,
    autoPlane,
    selectedFaceEval,
    onCreateSketchOnFace,
  );
}
