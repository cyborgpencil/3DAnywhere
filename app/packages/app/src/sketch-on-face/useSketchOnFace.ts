import { createElement, useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type SketchNode } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type {
  CanvasContextActions,
  OpenMenuKind,
  ProjectedFaceSegment,
  ReferenceChipState,
  SelectedFaceOption,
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
      e.kind === 'point' && e.reference === true,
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
  const hasRefEntities = Object.values(sketch.entities).some((e) => e.reference === true);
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

function useSyncFaceReferences(
  runtime: AppRuntime,
  doc: ProjectDocument,
  built: RebuildResult | null,
  builtMeshes: readonly BodyMeshView[],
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
      }
    }
  }, [built, builtMeshes, doc, runtime]);
}

/** Coordinates face-based sketch creation, reference outline sync, and broken-source errors. */
export function useSketchOnFace(deps: SketchOnFaceDeps) {
  const { runtime, doc, built, builtMeshes, selectedSolids, setOpenMenu, showToast } = deps;

  const selectedFaceEval = useMemo(
    () =>
      evaluateSelectedFaceForSketch({
        doc,
        built,
        solids: builtMeshes,
        selectedSolids,
      }),
    [doc, built, builtMeshes, selectedSolids],
  );

  const selectedFaceOption: SelectedFaceOption = selectedFaceEval.ok
    ? { enabled: true, label: selectedFaceEval.label }
    : { enabled: false, reason: selectedFaceEval.reason };

  useSyncFaceReferences(runtime, doc, built, builtMeshes);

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

  const hasFaceSelection =
    deps.uiMode === 'part' &&
    !deps.extrudeOpen &&
    selectedSolids.some((item) => item.kind === 'face');

  const contextMenuOption: CanvasContextActions['sketchOnFace'] = hasFaceSelection
    ? {
        enabled: selectedFaceEval.ok,
        reason: selectedFaceEval.ok ? undefined : selectedFaceEval.reason,
        onSketchOnFace: () => {
          onCreateSketchOnFace();
        },
      }
    : undefined;

  const faceChrome: ReactElement | null = activeFaceChrome
    ? createElement(LazySketchFaceChrome, {
        sourceLabel: activeFaceChrome.sourceLabel,
        outlineSegments: activeFaceChrome.outlineSegments,
        errorMessage: activeFaceChrome.errorMessage,
        referenceChip: activeFaceChrome.referenceChip,
        onLookAtPlane: () => {
          lookAtActiveSketch(runtime);
        },
      })
    : null;

  return {
    selectedFaceOption,
    onCreateSketchOnFace,
    contextMenuOption,
    faceChrome,
    facePlaneError: activeFaceChrome?.errorMessage ?? null,
    referenceBroken: activeFaceChrome?.referenceStatus === 'fixed-copy',
  };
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
