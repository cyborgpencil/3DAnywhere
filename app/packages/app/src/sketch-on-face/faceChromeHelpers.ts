import { createElement, type ReactElement } from 'react';
import {
  getSketchNode,
  is3DSketch,
  isFeatureEnabled,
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
  ProjectedFaceSegment,
  ReferenceChipState,
  UpdatedChipState,
} from '@3da/ui';
import {
  type evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  formatFaceRoleLabel,
  resolveFacePlaneStatus,
  type FaceReferenceStatus,
  type WorldBoundarySegment,
} from '../../../features/sketch-on-face/src/index';
import {
  planeFrameFromNode,
  worldToSketch,
  type PlaneFrame,
} from '../../../features/view-cube/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import { useViewportProjector } from '../camera/ViewportOverlayLayer';
import { LazySketchFaceChrome } from '../panels/LazyPanels';
import type { AppRuntime } from '../runtime';
import { finishActiveSketch, lookAtActiveSketch } from '../sketchViewCubeHandlers';
import { projectSketchToCanvas } from '../sketchProjection';

export type ActiveFaceChromeState = {
  readonly sourceLabel: string | null;
  readonly outlineSegments: readonly ProjectedFaceSegment[];
  readonly errorMessage: string | null;
  readonly referenceChip: ReferenceChipState | null;
  readonly referenceStatus: FaceReferenceStatus;
  readonly autoMode?: boolean | undefined;
};

type FaceChromeDeps = {
  readonly uiMode: 'sketch' | 'part';
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly builtMeshes: readonly BodyMeshView[];
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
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
  const includeSketchPt = (ptMm: { readonly x: number; readonly y: number }) => {
    const p = projectSketchToCanvas(ptMm, args.viewport, args.camera, args.frame);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
  };
  for (const pt of refPoints) {
    includeSketchPt({ x: pt.xMm, y: pt.yMm });
  }
  for (const ent of Object.values(args.sketch.entities)) {
    if (ent.kind !== 'circle' || !isFaceOutlineReference(ent)) continue;
    const center = args.sketch.entities[ent.centerPointId];
    if (center?.kind !== 'point') continue;
    const r = ent.diameterMm / 2;
    includeSketchPt({ x: center.xMm - r, y: center.yMm + r });
    includeSketchPt({ x: center.xMm + r, y: center.yMm - r });
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  const x = Math.max(88, Math.min(args.viewport.width - 360, minX));
  const y = Math.max(92, Math.min(args.viewport.height - 84, minY - 34));
  return args.status === 'fixed-copy'
    ? { status: 'fixed-copy', text: '⚠ Fixed copy · face not found · not linked', posPx: { x, y } }
    : { status: 'linked', text: `🔒 Reference · ${args.sourceLabel} · linked`, posPx: { x, y } };
}

function computeFaceLinkedChrome(
  deps: FaceChromeDeps,
  sketch: SketchNode,
  plane: Extract<ProjectDocument['nodes'][string], { readonly kind: 'plane' }>,
): ActiveFaceChromeState {
  if (plane.source.kind !== 'face') {
    return {
      sourceLabel: plane.name,
      outlineSegments: [],
      errorMessage: null,
      referenceChip: null,
      referenceStatus: 'linked',
    };
  }
  const status = resolveFacePlaneStatus(deps.doc, deps.built, plane.source);
  const sourceLabel = formatFaceRoleLabel(
    plane.source.role,
    featureNameFor(deps.doc, plane.source.featureId),
    status.ok ? status.plane : undefined,
  );
  if (!status.ok) {
    const referenceStatus: FaceReferenceStatus =
      status.reason === 'not-built' ? 'pending' : 'fixed-copy';
    return {
      sourceLabel: null,
      outlineSegments: [],
      errorMessage: status.message,
      referenceChip: computeReferenceChip({
        sketch,
        frame: planeFrameFromNode(plane),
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
      deps.builtMeshes.length === 0 && Boolean(deps.built?.featureReports.some((r) => !r.skipped));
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
  return {
    sourceLabel,
    outlineSegments: projectOutlineSegments(worldSegs, frame, deps.viewport, deps.camera),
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

export function computeActiveFaceChrome(deps: FaceChromeDeps): ActiveFaceChromeState | null {
  if (deps.uiMode !== 'sketch') return null;
  if (deps.doc.activeSketchId === null) {
    return {
      sourceLabel: null,
      outlineSegments: [],
      errorMessage: null,
      referenceChip: null,
      referenceStatus: 'linked',
      autoMode: true,
    };
  }
  const sketch = getSketchNode(deps.doc, deps.doc.activeSketchId);
  if (!sketch || is3DSketch(sketch)) return null;
  const plane = deps.doc.nodes[sketch.planeId];
  if (plane?.kind !== 'plane') return null;
  if (plane.source.kind === 'base' && !isFeatureEnabled('drawMode')) return null;
  return computeFaceLinkedChrome(deps, sketch, plane);
}

export function computeUpdatedChip(args: {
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

export function buildFaceContextMenuOption(
  uiMode: 'sketch' | 'part',
  extrudeOpen: boolean,
  selectedSolids: readonly ModelSelectionRef[],
  selectedFaceEval: ReturnType<typeof evaluateSelectedFaceForSketch>,
  onCreateSketchOnFace: () => boolean,
): CanvasContextActions['sketchOnFace'] {
  if (uiMode !== 'part' || extrudeOpen || !selectedSolids.some((item) => item.kind === 'face'))
    return undefined;
  return {
    enabled: selectedFaceEval.ok,
    reason: selectedFaceEval.ok ? undefined : selectedFaceEval.reason,
    onSketchOnFace: () => {
      onCreateSketchOnFace();
    },
  };
}

export function buildFaceChromeElement(
  activeFaceChrome: ActiveFaceChromeState | null,
  updatedChip: UpdatedChipState | null,
  runtime: AppRuntime,
  onChangePlane: () => void,
  autoPlaneLabel?: string | null,
  onPickPlane?: () => void,
  onCreate3DSketch?: () => void,
  liveArgs?: {
    readonly deps: FaceChromeDeps;
    readonly updatedNotice: { readonly sketchId: NodeId; readonly featureName: string } | null;
  },
): ReactElement | null {
  if (!activeFaceChrome) return null;
  if (
    liveArgs &&
    !activeFaceChrome.autoMode &&
    (activeFaceChrome.referenceChip !== null ||
      activeFaceChrome.outlineSegments.length > 0 ||
      updatedChip !== null)
  ) {
    return createElement(LiveSketchFaceChrome, {
      deps: liveArgs.deps,
      updatedNotice: liveArgs.updatedNotice,
      runtime,
      onChangePlane,
      autoPlaneLabel,
      onPickPlane,
      onCreate3DSketch,
    });
  }
  const finishHandler = isFeatureEnabled('drawMode')
    ? () => {
        finishActiveSketch(runtime);
      }
    : undefined;
  return createElement(LazySketchFaceChrome, {
    sourceLabel: activeFaceChrome.sourceLabel,
    outlineSegments: activeFaceChrome.outlineSegments,
    errorMessage: activeFaceChrome.errorMessage,
    referenceChip: activeFaceChrome.referenceChip,
    updatedChip,
    autoMode: activeFaceChrome.autoMode,
    autoPlaneLabel,
    onPickPlane,
    onCreate3DSketch,
    onLookAtPlane: () => {
      lookAtActiveSketch(runtime);
    },
    onChangePlane,
    onFinishSketch: finishHandler,
  });
}

function LiveSketchFaceChrome(props: {
  readonly deps: FaceChromeDeps;
  readonly updatedNotice: { readonly sketchId: NodeId; readonly featureName: string } | null;
  readonly runtime: AppRuntime;
  readonly onChangePlane: () => void;
  readonly autoPlaneLabel?: string | null | undefined;
  readonly onPickPlane?: (() => void) | undefined;
  readonly onCreate3DSketch?: (() => void) | undefined;
}): ReactElement | null {
  const { camera } = useViewportProjector(props.deps.camera, props.deps.viewport);
  const activeFaceChrome = computeActiveFaceChrome({ ...props.deps, camera });
  if (!activeFaceChrome) return null;
  const updatedChip = computeUpdatedChip({
    doc: props.deps.doc,
    camera,
    viewport: props.deps.viewport,
    updatedNotice: props.updatedNotice,
    referenceStatus: activeFaceChrome.referenceStatus,
  });
  const finishHandler = isFeatureEnabled('drawMode')
    ? () => {
        finishActiveSketch(props.runtime);
      }
    : undefined;
  return createElement(LazySketchFaceChrome, {
    sourceLabel: activeFaceChrome.sourceLabel,
    outlineSegments: activeFaceChrome.outlineSegments,
    errorMessage: activeFaceChrome.errorMessage,
    referenceChip: activeFaceChrome.referenceChip,
    updatedChip,
    autoMode: activeFaceChrome.autoMode,
    autoPlaneLabel: props.autoPlaneLabel,
    onPickPlane: props.onPickPlane,
    onCreate3DSketch: props.onCreate3DSketch,
    onLookAtPlane: () => {
      lookAtActiveSketch(props.runtime);
    },
    onChangePlane: props.onChangePlane,
    onFinishSketch: finishHandler,
  });
}
