import { createElement, useCallback, useMemo, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import type {
  CanvasContextActions,
  OpenMenuKind,
  ProjectedFaceSegment,
  SelectedFaceOption,
} from '@3da/ui';
import {
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  formatFaceRoleLabel,
  resolveFacePlaneStatus,
} from '../../../features/sketch-on-face/src/index';
import { planeFrameFromNode, worldToSketch } from '../../../features/view-cube/src/index';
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
};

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
  if (!status.ok) {
    return {
      sourceLabel: null,
      outlineSegments: [],
      errorMessage: status.message,
    };
  }
  const featureName = featureNameFor(deps.doc, plane.source.featureId);
  const sourceLabel = formatFaceRoleLabel(plane.source.role, featureName, status.plane);
  const found = findFaceIdForPlane(deps.builtMeshes, plane.source.featureId, status.plane);
  if (!found) {
    return { sourceLabel, outlineSegments: [], errorMessage: null };
  }
  const frame = planeFrameFromNode({
    originMm: status.plane.originMm,
    normal: status.plane.normal,
    xAxis: status.plane.xAxis,
  });
  const worldSegs = extractFaceBoundarySegments(found.solid, found.faceId);
  const outlineSegments = worldSegs.map((seg) => {
    const p1 = projectSketchToCanvas(
      worldToSketch(seg.a, frame),
      deps.viewport,
      deps.camera,
      frame,
    );
    const p2 = projectSketchToCanvas(
      worldToSketch(seg.b, frame),
      deps.viewport,
      deps.camera,
      frame,
    );
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  });
  return { sourceLabel, outlineSegments, errorMessage: null };
}

/** Coordinates face-based sketch creation, reference outline projection, and broken-source errors. */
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

  const onCreateSketchOnFace = useCallback((): boolean => {
    if (!selectedFaceEval.ok) {
      showToast(selectedFaceEval.reason, 'warn');
      return false;
    }
    createSketchOnFace(runtime, selectedFaceEval);
    setOpenMenu('none');
    return true;
  }, [runtime, selectedFaceEval, setOpenMenu, showToast]);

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
