import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  getSketchNode,
  isFaceOutlineReference,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type {
  CanvasContextActions,
  OpenMenuKind,
  ProjectedFaceSegment,
  ReferenceChipState,
  UpdatedChipState,
} from '@3da/ui';
import {
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  formatFaceRoleLabel,
  planSyncSketchFaceReferences,
  resolveFacePlaneStatus,
  type FaceReferenceStatus,
  type WorldBoundarySegment,
} from '../../../features/sketch-on-face/src/index';
import {
  planeFrameFromNode,
  worldToSketch,
  type PlaneFrame,
} from '../../../features/view-cube/src/index';
import { LazySketchFaceChrome } from '../panels/LazyPanels';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { projectSketchToCanvas } from '../sketchProjection';
import { createSketchOnFace, lookAtActiveSketch } from '../sketchViewCubeHandlers';
import { useNewSketchPicker } from './newSketchPlanePicker';
import { useChangeSketchPlane } from './useChangeSketchPlane';

export type SketchOnFaceDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly extrudeOpen: boolean;
  readonly moveOpen: boolean;
  readonly built: RebuildResult | null;
  readonly builtMeshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (
    updater: (prev: readonly ModelSelectionRef[]) => readonly ModelSelectionRef[],
  ) => void;
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

type ActiveFaceChromeState = {
  readonly sourceLabel: string | null;
  readonly outlineSegments: readonly ProjectedFaceSegment[];
  readonly errorMessage: string | null;
  readonly referenceChip: ReferenceChipState | null;
  readonly referenceStatus: FaceReferenceStatus;
};

function projectOutlineSegments(
  worldSegs: readonly WorldBoundarySegment[],
  frame: PlaneFrame,
  viewport: { readonly width: number; readonly height: number },
  camera: CameraState,
): ProjectedFaceSegment[] {
  return worldSegs.map((seg) => {
    const p1 = projectSketchToCanvas(worldToSketch(seg.a, frame), viewport, camera, frame);
    const p2 = projectSketchToCanvas(worldToSketch(seg.b, frame), viewport, camera, frame);
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  });
}

function computeReferenceChip(args: {
  readonly sketch: SketchNode;
  readonly frame: PlaneFrame;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly camera: CameraState;
  readonly status: FaceReferenceStatus;
  readonly sourceLabel: string;
}): ReferenceChipState | null {
  const refPoints = Object.values(args.sketch.entities).filter(
    (e): e is Extract<SketchNode['entities'][string], { readonly kind: 'point' }> =>
      e.kind === 'point' && isFaceOutlineReference(e),
  );
  if (refPoints.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  for (const pt of refPoints) {
    const p = projectSketchToCanvas(
      { x: pt.xMm, y: pt.yMm },
      args.viewport,
      args.camera,
      args.frame,
    );
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  const x = Math.max(88, Math.min(args.viewport.width - 360, minX));
  const y = Math.max(92, Math.min(args.viewport.height - 84, minY - 34));
  if (args.status === 'fixed-copy') {
    return {
      status: 'fixed-copy',
      text: '⚠ Fixed copy · face not found · not linked',
      posPx: { x, y },
    };
  }
  return {
    status: 'linked',
    text: `🔒 Reference · ${args.sourceLabel} · linked`,
    posPx: { x, y },
  };
}

function computeActiveFaceChrome(deps: SketchOnFaceDeps): ActiveFaceChromeState | null {
  if (deps.uiMode !== 'sketch' || deps.doc.activeSketchId === null) {
    return null;
  }
  const sketch = getSketchNode(deps.doc, deps.doc.activeSketchId);
  if (!sketch) return null;
  const plane = deps.doc.nodes[sketch.planeId];
  if (plane?.kind !== 'plane' || plane.source.kind !== 'face') {
    return null;
  }
  const status = resolveFacePlaneStatus(deps.doc, deps.built, plane.source);
  const featureName = featureNameFor(deps.doc, plane.source.featureId);
  const sourceLabel = formatFaceRoleLabel(
    plane.source.role,
    featureName,
    status.ok ? status.plane : undefined,
  );
  if (!status.ok) {
    const referenceStatus: FaceReferenceStatus =
      status.reason === 'not-built' ? 'pending' : 'fixed-copy';
    const frame = planeFrameFromNode(plane);
    return {
      sourceLabel: null,
      outlineSegments: [],
      errorMessage: status.message,
      referenceChip: computeReferenceChip({
        sketch,
        frame,
        viewport: deps.viewport,
        camera: deps.camera,
        status: referenceStatus,
        sourceLabel,
      }),
      referenceStatus,
    };
  }
  const frame = planeFrameFromNode(status.plane);
  const found = findFaceIdForPlane(deps.builtMeshes, plane.source.featureId, status.plane);
  if (!found) {
    const waiting =
      deps.builtMeshes.length === 0 &&
      Boolean(deps.built?.featureReports.some((report) => !report.skipped));
    const referenceStatus: FaceReferenceStatus = waiting ? 'pending' : 'fixed-copy';
    return {
      sourceLabel,
      outlineSegments: [],
      errorMessage: null,
      referenceChip: computeReferenceChip({
        sketch,
        frame,
        viewport: deps.viewport,
        camera: deps.camera,
        status: referenceStatus,
        sourceLabel,
      }),
      referenceStatus,
    };
  }
  const hasRefEntities = Object.values(sketch.entities).some((e) => isFaceOutlineReference(e));
  const worldSegs = hasRefEntities ? [] : extractFaceBoundarySegments(found.solid, found.faceId);
  const outlineSegments = projectOutlineSegments(worldSegs, frame, deps.viewport, deps.camera);
  return {
    sourceLabel,
    outlineSegments,
    errorMessage: null,
    referenceChip: computeReferenceChip({
      sketch,
      frame,
      viewport: deps.viewport,
      camera: deps.camera,
      status: 'linked',
      sourceLabel,
    }),
    referenceStatus: 'linked',
  };
}

function computeUpdatedChip(args: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly updatedNotice: { readonly sketchId: NodeId; readonly featureName: string } | null;
  readonly referenceStatus: FaceReferenceStatus | undefined;
}): UpdatedChipState | null {
  if (args.referenceStatus !== 'linked' || !args.updatedNotice) return null;
  const activeId = args.doc.activeSketchId;
  if (!activeId || args.updatedNotice.sketchId !== activeId) return null;
  const sketch = getSketchNode(args.doc, activeId);
  const plane = sketch ? args.doc.nodes[sketch.planeId] : undefined;
  if (!sketch || plane?.kind !== 'plane') return null;
  const refPoints = Object.values(sketch.entities).filter(
    (e): e is Extract<SketchNode['entities'][string], { readonly kind: 'point' }> =>
      e.kind === 'point' && isFaceOutlineReference(e),
  );
  if (refPoints.length === 0) return null;
  const frame = planeFrameFromNode(plane);
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of refPoints) {
    const p = projectSketchToCanvas({ x: pt.xMm, y: pt.yMm }, args.viewport, args.camera, frame);
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(maxX) || !Number.isFinite(maxY)) return null;
  return {
    text: `↻ updated from ${args.updatedNotice.featureName}`,
    posPx: {
      x: Math.max(88, Math.min(args.viewport.width - 360, maxX - 120)),
      y: Math.max(92, Math.min(args.viewport.height - 84, maxY + 16)),
    },
  };
}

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
    if (lastSyncedRef.current?.built === built && lastSyncedRef.current.meshes === builtMeshes) {
      return;
    }
    lastSyncedRef.current = { built, meshes: builtMeshes };
    if (!built && builtMeshes.length === 0) return;
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'sketch') continue;
      const plane = doc.nodes[node.planeId];
      if (plane?.kind !== 'plane' || plane.source.kind !== 'face') continue;
      const hadExistingRefs = Object.values(node.entities).some((e) => isFaceOutlineReference(e));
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
        if (hadExistingRefs && plan.featureName) {
          onReferencesUpdated(node.id, plan.featureName);
        }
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

function pickNewSketchHookArgs(deps: SketchOnFaceDeps) {
  return {
    runtime: deps.runtime,
    doc: deps.doc,
    camera: deps.camera,
    viewport: deps.viewport,
    openMenu: deps.openMenu,
    setOpenMenu: deps.setOpenMenu,
    built: deps.built,
    builtMeshes: deps.builtMeshes,
    setSelectedSolids: deps.setSelectedSolids,
    showToast: deps.showToast,
  };
}

/** Coordinates face-based sketch creation, reference outline sync, and broken-source errors. */
export function useSketchOnFace(deps: SketchOnFaceDeps) {
  const { runtime, doc, built, builtMeshes, selectedSolids, setOpenMenu, showToast } = deps;
  const { updatedNotice, onReferencesUpdated } = useUpdatedReferenceNotice();

  const selectedFaceEval = useMemo(
    () => evaluateSelectedFaceForSketch({ doc, built, solids: builtMeshes, selectedSolids }),
    [doc, built, builtMeshes, selectedSolids],
  );

  const changePlane = useChangeSketchPlane(buildChangeSketchPlaneArgs(deps, selectedFaceEval));
  const newSketchPicker = useNewSketchPicker(pickNewSketchHookArgs(deps));

  useSyncFaceReferences(runtime, doc, built, builtMeshes, onReferencesUpdated);

  const onCreateSketchOnFace = useCallback((): boolean => {
    if (!selectedFaceEval.ok) {
      showToast(selectedFaceEval.reason, 'warn');
      return false;
    }
    const found = findFaceIdForPlane(
      builtMeshes,
      selectedFaceEval.featureId,
      selectedFaceEval.plane,
    );
    const worldSegs = found ? extractFaceBoundarySegments(found.solid, found.faceId) : undefined;
    createSketchOnFace(runtime, selectedFaceEval, worldSegs);
    setOpenMenu('none');
    return true;
  }, [builtMeshes, runtime, selectedFaceEval, setOpenMenu, showToast]);

  const activeFaceChrome = useMemo(() => computeActiveFaceChrome(deps), [deps]);
  const contextMenuOption = buildFaceContextMenuOption(
    deps.uiMode,
    deps.extrudeOpen,
    selectedSolids,
    selectedFaceEval,
    onCreateSketchOnFace,
  );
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
  const faceChrome = buildFaceChromeElement(
    activeFaceChrome,
    updatedChip,
    runtime,
    changePlane.onStartChangePlane,
  );
  return {
    selectedFaceOption: changePlane.selectedFaceOption,
    existingPlanes: changePlane.existingPlanes,
    onCreateSketchOnFace,
    onCreateSketchOnViewPlane: newSketchPicker.onCreateSketchOnViewPlane,
    onHoverViewPlane: newSketchPicker.onHoverViewPlane,
    newSketchPlanePreviews: newSketchPicker.planePreviews,
    onNewSketchCanvasHover: newSketchPicker.onCanvasHover,
    onNewSketchCanvasTap: newSketchPicker.onCanvasTap,
    onChangeSketchBasePlane: changePlane.onChangeSketchBasePlane,
    onChangeSketchOnFace: changePlane.onChangeSketchOnFace,
    onChangeSketchPlane: changePlane.onChangeSketchPlane,
    onTap: (event: Parameters<typeof changePlane.onTap>[0]) =>
      changePlane.onTap(event) || newSketchPicker.onAuxEvent(event),
    changePlaneHint: changePlane.changePlaneHint,
    contextMenuOption,
    faceChrome,
    facePlaneError: activeFaceChrome?.errorMessage ?? null,
    referenceBroken: activeFaceChrome?.referenceStatus === 'fixed-copy',
  };
}

function buildChangeSketchPlaneArgs(
  deps: SketchOnFaceDeps,
  selectedFaceEval: ReturnType<typeof evaluateSelectedFaceForSketch>,
) {
  return {
    runtime: deps.runtime,
    doc: deps.doc,
    camera: deps.camera,
    viewport: deps.viewport,
    uiMode: deps.uiMode,
    openMenu: deps.openMenu,
    setOpenMenu: deps.setOpenMenu,
    built: deps.built,
    builtMeshes: deps.builtMeshes,
    selectedFaceEval,
    setSelectedSolids: deps.setSelectedSolids,
    showToast: deps.showToast,
  };
}

function buildFaceContextMenuOption(
  uiMode: 'sketch' | 'part',
  extrudeOpen: boolean,
  selectedSolids: readonly ModelSelectionRef[],
  selectedFaceEval: ReturnType<typeof evaluateSelectedFaceForSketch>,
  onCreateSketchOnFace: () => boolean,
): CanvasContextActions['sketchOnFace'] {
  if (uiMode !== 'part' || extrudeOpen || !selectedSolids.some((item) => item.kind === 'face')) {
    return undefined;
  }
  return {
    enabled: selectedFaceEval.ok,
    reason: selectedFaceEval.ok ? undefined : selectedFaceEval.reason,
    onSketchOnFace: () => {
      onCreateSketchOnFace();
    },
  };
}

function buildFaceChromeElement(
  activeFaceChrome: ReturnType<typeof computeActiveFaceChrome>,
  updatedChip: UpdatedChipState | null,
  runtime: AppRuntime,
  onChangePlane: () => void,
): ReactElement | null {
  if (!activeFaceChrome) return null;
  return createElement(LazySketchFaceChrome, {
    sourceLabel: activeFaceChrome.sourceLabel,
    outlineSegments: activeFaceChrome.outlineSegments,
    errorMessage: activeFaceChrome.errorMessage,
    referenceChip: activeFaceChrome.referenceChip,
    updatedChip,
    onLookAtPlane: () => {
      lookAtActiveSketch(runtime);
    },
    onChangePlane,
  });
}

/** Timeline features live on their component, not in `doc.nodes`; fall back to the id. */
function featureNameFor(
  doc: { readonly nodes: Readonly<Record<string, unknown>> },
  featureId: string,
): string {
  for (const node of Object.values(doc.nodes)) {
    const n = node as {
      readonly kind?: string;
      readonly features?: readonly { readonly id: string; readonly name: string }[];
    };
    if (n.kind !== 'component' || n.features === undefined) continue;
    const hit = n.features.find((f) => f.id === featureId);
    if (hit !== undefined) return hit.name;
  }
  return featureId;
}
