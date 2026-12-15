import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findBasePlaneId,
  getSketchNode,
  type BasePlaneName,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type ToolEvent,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { OpenMenuKind, PlaneChoiceOption, SelectedFaceOption } from '@3da/ui';
import { describeBlockedMove } from '../../../features/close-gap/src/index';
import {
  buildCameraViewPlaneFrame,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  planChangeSketchPlane,
  wouldSketchPlaneChangeCreateCycle,
  type SelectedFaceEvaluation,
  type SketchPlaneChangeTarget,
} from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import { filtersForMode } from '../model/selectionFilters';
import type { AppRuntime } from '../runtime';
import { lookAtActiveSketch } from '../sketchViewCubeHandlers';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';

export type ChangeSketchPlaneDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly built: RebuildResult | null;
  readonly builtMeshes: readonly BodyMeshView[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedFaceEval: SelectedFaceEvaluation;
  readonly setSelectedSolids: (
    updater: (prev: readonly ModelSelectionRef[]) => readonly ModelSelectionRef[],
  ) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function listNewSketchPlanes(doc: ProjectDocument): readonly PlaneChoiceOption[] {
  const out: PlaneChoiceOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (
      node.kind !== 'plane' ||
      node.source.kind === 'base' ||
      node.parentId !== doc.activeComponentId
    ) {
      continue;
    }
    out.push({ id: node.id, name: node.name });
  }
  return out;
}

function listExistingPlanesForSketch(
  doc: ProjectDocument,
  sketchId: NodeId | null,
): readonly PlaneChoiceOption[] {
  if (!sketchId) return [];
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) return [];
  const out: PlaneChoiceOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'plane' || node.source.kind === 'base' || node.id === sketch.planeId) {
      continue;
    }
    if (
      node.source.kind === 'face' &&
      wouldSketchPlaneChangeCreateCycle(doc, sketchId, node.source.featureId).cycle
    ) {
      continue;
    }
    out.push({ id: node.id, name: node.name });
  }
  return out;
}

function useTransientBlockedHint(openMenu: OpenMenuKind) {
  const [blockedHint, setBlockedHint] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const showTransientBlockedHint = useCallback((msg: string) => {
    setBlockedHint(msg);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setBlockedHint(null);
      timerRef.current = null;
    }, 4500);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );
  useEffect(() => {
    if (openMenu !== 'change-plane') setBlockedHint(null);
  }, [openMenu]);

  return { blockedHint, setBlockedHint, showTransientBlockedHint };
}

function executeSketchPlaneChange(
  deps: ChangeSketchPlaneDeps,
  target: SketchPlaneChangeTarget,
  onClearHint: () => void,
  onBlocked: (msg: string) => void,
): boolean {
  const sketchId = deps.doc.activeSketchId;
  if (!sketchId) return false;
  const plan = planChangeSketchPlane({
    doc: deps.doc,
    sketchId,
    target,
    built: deps.built,
    solids: deps.builtMeshes,
    nextId: deps.runtime.nextId,
    solver: deps.runtime.solver,
  });
  if (!plan.ok) {
    const msg =
      plan.reason === 'over-constrained' && plan.trialSketch
        ? describeBlockedMove(plan.trialSketch, plan.blockerIds ?? [], deps.doc.units).hintText
        : plan.message;
    onBlocked(msg);
    deps.showToast(msg, 'warn');
    return false;
  }
  deps.runtime.store.dispatchBatch('Change sketch plane', [...plan.commands]);
  deps.setSelectedSolids(() => []);
  deps.setOpenMenu('none');
  onClearHint();
  deps.runtime.setLockedFace(null);
  lookAtActiveSketch(deps.runtime);
  deps.showToast(`Sketch plane \u00b7 moved to ${plan.label}`);
  return true;
}

function useChangePlaneSelectedFace(
  doc: ProjectDocument,
  changePlaneOpen: boolean,
  selectedFaceEval: SelectedFaceEvaluation,
): SelectedFaceOption {
  return useMemo((): SelectedFaceOption => {
    if (!selectedFaceEval.ok) return { enabled: false, reason: selectedFaceEval.reason };
    if (changePlaneOpen && doc.activeSketchId !== null) {
      const cycle = wouldSketchPlaneChangeCreateCycle(
        doc,
        doc.activeSketchId,
        selectedFaceEval.featureId,
      );
      if (cycle.cycle) {
        return { enabled: false, reason: `${cycle.featureName} depends on this sketch` };
      }
    }
    return { enabled: true, label: selectedFaceEval.label };
  }, [changePlaneOpen, doc, selectedFaceEval]);
}

function pickChangePlaneTap(
  event: ToolEvent,
  changePlaneOpen: boolean,
  deps: Pick<
    ChangeSketchPlaneDeps,
    'camera' | 'viewport' | 'builtMeshes' | 'solids' | 'setSelectedSolids'
  >,
): boolean {
  if (!changePlaneOpen || event.kind !== 'tap') return false;
  const world = getLoadedWorldView();
  if (!world) {
    void loadWorldView().catch(() => undefined);
    return true;
  }
  const pickSolids =
    deps.solids && deps.solids.length > 0
      ? deps.solids.filter((s) => !s.preview)
      : deps.builtMeshes;
  const hit = world.pickWorldSolid({
    camera: deps.camera,
    viewport: deps.viewport,
    pointerPx: event.position,
    solids: pickSolids,
    filters: filtersForMode('face'),
  });
  deps.setSelectedSolids(() => (hit?.kind === 'face' ? [hit] : []));
  return true;
}

function triggerFacePlaneChange(
  selectedFaceEval: SelectedFaceEvaluation,
  builtMeshes: readonly BodyMeshView[],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  applyChange: (target: SketchPlaneChangeTarget) => boolean,
): boolean {
  if (!selectedFaceEval.ok) {
    showToast(selectedFaceEval.reason, 'warn');
    return false;
  }
  const found = findFaceIdForPlane(builtMeshes, selectedFaceEval.featureId, selectedFaceEval.plane);
  const worldSegments = found ? extractFaceBoundarySegments(found.solid, found.faceId) : undefined;
  return applyChange({ kind: 'face', evaluation: selectedFaceEval, worldSegments });
}

function resolveListedPlanes(
  doc: ProjectDocument,
  changePlaneOpen: boolean,
  openMenu: OpenMenuKind,
) {
  if (changePlaneOpen) return listExistingPlanesForSketch(doc, doc.activeSketchId);
  return openMenu === 'new-sketch' ? listNewSketchPlanes(doc) : [];
}

function applyViewPlaneChange(
  camera: CameraState,
  applyChange: (target: SketchPlaneChangeTarget) => boolean,
): void {
  const base = buildCameraViewPlaneFrame(camera);
  applyChange({ kind: 'view-plane', frame: { ...base, origin: camera.target } });
}

function handleChangePlaneTapEvent(
  event: ToolEvent,
  changePlaneOpen: boolean,
  deps: ChangeSketchPlaneDeps,
): boolean {
  return pickChangePlaneTap(event, changePlaneOpen, {
    camera: deps.runtime.store.getCamera(),
    viewport: deps.viewport,
    builtMeshes: deps.builtMeshes,
    solids: deps.solids,
    setSelectedSolids: deps.setSelectedSolids,
  });
}

/** Coordinates SP2 `Change…` plane re-pick for face-based sketches (single undo batch). */
export function useChangeSketchPlane(deps: ChangeSketchPlaneDeps) {
  const {
    doc,
    uiMode,
    openMenu,
    setOpenMenu,
    builtMeshes,
    setSelectedSolids,
    showToast,
    selectedFaceEval,
  } = deps;
  const { blockedHint, setBlockedHint, showTransientBlockedHint } =
    useTransientBlockedHint(openMenu);
  const changePlaneOpen = uiMode === 'sketch' && openMenu === 'change-plane';

  const onStartChangePlane = useCallback(() => {
    if (deps.runtime.store.getDocument().activeSketchId === null) return;
    void loadWorldView().catch(() => undefined);
    setBlockedHint(null);
    setSelectedSolids(() => []);
    setOpenMenu('change-plane');
  }, [deps.runtime, setBlockedHint, setOpenMenu, setSelectedSolids]);

  const applyChange = useCallback(
    (target: SketchPlaneChangeTarget): boolean =>
      executeSketchPlaneChange(
        deps,
        target,
        () => {
          setBlockedHint(null);
        },
        showTransientBlockedHint,
      ),
    [deps, setBlockedHint, showTransientBlockedHint],
  );

  const onChangeSketchBasePlane = useCallback(
    (plane: BasePlaneName) => {
      const planeId = findBasePlaneId(doc, plane);
      if (planeId) applyChange({ kind: 'plane', planeId });
    },
    [applyChange, doc],
  );

  const onChangeSketchOnFace = useCallback(
    (): boolean => triggerFacePlaneChange(selectedFaceEval, builtMeshes, showToast, applyChange),
    [applyChange, builtMeshes, selectedFaceEval, showToast],
  );

  const onChangeSketchPlane = useCallback(
    (planeId: NodeId) => {
      applyChange({ kind: 'plane', planeId });
    },
    [applyChange],
  );

  const onChangeSketchViewPlane = useCallback(() => {
    applyViewPlaneChange(deps.runtime.store.getCamera(), applyChange);
  }, [applyChange, deps.runtime]);

  const onTap = useCallback(
    (event: ToolEvent): boolean => handleChangePlaneTapEvent(event, changePlaneOpen, deps),
    [changePlaneOpen, deps],
  );

  const selectedFaceOption = useChangePlaneSelectedFace(doc, changePlaneOpen, selectedFaceEval);
  const existingPlanes = useMemo(
    () => resolveListedPlanes(doc, changePlaneOpen, openMenu),
    [changePlaneOpen, doc, openMenu],
  );
  const changePlaneHint = changePlaneOpen
    ? (blockedHint ?? 'Change plane · pick a face or choose a plane')
    : blockedHint;

  return {
    selectedFaceOption,
    existingPlanes,
    onStartChangePlane,
    onChangeSketchBasePlane,
    onChangeSketchOnFace,
    onChangeSketchPlane,
    onChangeSketchViewPlane,
    onTap,
    changePlaneHint,
  };
}
