import {
  getSketchNode,
  type CameraState,
  type NodeId,
  type Point2D,
  type ProjectDocument,
  type SketchNode,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import {
  computeConstraintIconPlacements,
  computeDimensionGeometry,
  detectSketchProfiles,
} from '@3da/sketch';
import { cameraBasis, sketchToWorld, type PlaneFrame } from '../../features/view-cube/src/index';
import { CANVAS_PX_PER_MM, projectSketchToCanvas, resolvePlaneNodeFrame } from './sketchProjection';

export type TestUniversalSnapTargetSnapshot = {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly featureId: string | null;
  readonly faceId?: number | undefined;
  readonly quadrant?: string | undefined;
  readonly normal?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly worldMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly circleAxisU?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleAxisV?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleCenterMm?:
    { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly crossSection?:
    | {
        readonly shape: 'circle' | 'rect';
        readonly centerMm: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisU: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisV: { readonly x: number; readonly y: number; readonly z: number };
        readonly halfU: number;
        readonly halfV: number;
      }
    | undefined;
  readonly screen: { readonly x: number; readonly y: number; readonly visible: boolean };
};

export type HarnessOverlayAnchor = {
  readonly id: string;
  readonly expectedCenterPx: Point2D;
  readonly visible: boolean;
};

export type HarnessOverlaySnapshot = {
  readonly constraintIcons: readonly HarnessOverlayAnchor[];
  readonly staticDimensions: readonly HarnessOverlayAnchor[];
  readonly profileTags: readonly (HarnessOverlayAnchor & { readonly closed: boolean })[];
  readonly openEndBadges: readonly HarnessOverlayAnchor[];
  readonly selectedNode: HarnessOverlayAnchor | null;
};

const EMPTY_OVERLAYS: HarnessOverlaySnapshot = {
  constraintIcons: [],
  staticDimensions: [],
  profileTags: [],
  openEndBadges: [],
  selectedNode: null,
};

function planeFrameForSketch(doc: ProjectDocument, sketch: SketchNode): PlaneFrame {
  return resolvePlaneNodeFrame(doc, sketch.planeId);
}

function dotVec(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function isVisibleAnchor(
  ptMm: Vec2Mm,
  posPx: Point2D,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  frame: PlaneFrame,
): boolean {
  const world = sketchToWorld(ptMm, frame);
  const basis = cameraBasis(camera);
  const depth = dotVec(
    {
      x: world.x - camera.position.x,
      y: world.y - camera.position.y,
      z: world.z - camera.position.z,
    },
    basis.look,
  );
  if (!Number.isFinite(depth) || depth <= 0.1) {
    return false;
  }
  return (
    Number.isFinite(posPx.x) &&
    Number.isFinite(posPx.y) &&
    posPx.x >= 0 &&
    posPx.x <= viewport.width &&
    posPx.y >= 0 &&
    posPx.y <= viewport.height
  );
}

function buildProfileAnchorEntries(
  sketch: SketchNode,
  analysis: ReturnType<typeof detectSketchProfiles>,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  frame: PlaneFrame,
  proj: (pt: Vec2Mm) => Point2D,
): readonly (HarnessOverlayAnchor & { readonly closed: boolean })[] {
  const tags: (HarnessOverlayAnchor & { readonly closed: boolean })[] = analysis.profiles.map(
    (p) => {
      const pos = proj(p.centroidMm);
      return {
        id: p.id,
        expectedCenterPx: p.kind === 'circle' ? { x: pos.x, y: pos.y - 26 } : pos,
        closed: true,
        visible: isVisibleAnchor(p.centroidMm, pos, camera, viewport, frame),
      };
    },
  );
  for (const op of analysis.openPaths) {
    if (op.kind !== 'arc') continue;
    const arcEnt = sketch.entities[op.entityIds[0] ?? ''];
    const midPt = arcEnt?.kind === 'arc' ? sketch.entities[arcEnt.midPointId] : undefined;
    if (midPt?.kind === 'point') {
      const ptMm = { x: midPt.xMm, y: midPt.yMm };
      const pos = proj(ptMm);
      tags.push({
        id: op.id,
        expectedCenterPx: { x: pos.x, y: pos.y + 38 },
        closed: false,
        visible: isVisibleAnchor(ptMm, pos, camera, viewport, frame),
      });
    }
  }
  return tags;
}

function buildOpenEndAnchorEntries(
  sketch: SketchNode,
  openEndPointIds: readonly string[],
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  frame: PlaneFrame,
  proj: (pt: Vec2Mm) => Point2D,
): readonly HarnessOverlayAnchor[] {
  const openEnds = new Set(openEndPointIds);
  const openEndBadges: HarnessOverlayAnchor[] = [];
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point' && openEnds.has(ent.id)) {
      const ptMm = { x: ent.xMm, y: ent.yMm };
      const pos = proj(ptMm);
      openEndBadges.push({
        id: ent.id,
        expectedCenterPx: { x: pos.x, y: pos.y - 24 },
        visible: isVisibleAnchor(ptMm, pos, camera, viewport, frame),
      });
    }
  }
  return openEndBadges;
}

function buildSelectedNodeAnchor(
  sketch: SketchNode,
  selectedPointId: NodeId | null,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  frame: PlaneFrame,
  proj: (pt: Vec2Mm) => Point2D,
): HarnessOverlayAnchor | null {
  if (!selectedPointId) {
    return null;
  }
  const ent = sketch.entities[selectedPointId];
  if (ent?.kind !== 'point') {
    return null;
  }
  const ptMm = { x: ent.xMm, y: ent.yMm };
  const pos = proj(ptMm);
  return {
    id: ent.id,
    expectedCenterPx: { x: pos.x, y: pos.y + 26 },
    visible: isVisibleAnchor(ptMm, pos, camera, viewport, frame),
  };
}

/** Computes independent 3D-projected overlay anchor ground truth for the active sketch. */
export function buildHarnessOverlayAnchors(
  doc: ProjectDocument,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  selectedPointId: NodeId | null = null,
): HarnessOverlaySnapshot {
  const sketch = doc.activeSketchId !== null ? getSketchNode(doc, doc.activeSketchId) : undefined;
  if (!sketch) {
    return EMPTY_OVERLAYS;
  }
  const frame = planeFrameForSketch(doc, sketch);
  const proj = (pt: Vec2Mm): Point2D => projectSketchToCanvas(pt, viewport, camera, frame);
  const pxPerMm = CANVAS_PX_PER_MM * camera.zoom;

  const constraintIcons = computeConstraintIconPlacements(sketch, pxPerMm).map((item) => {
    const base = proj(item.anchorMm);
    return {
      id: item.id,
      expectedCenterPx: { x: base.x + item.offsetPx.x, y: base.y + item.offsetPx.y },
      visible: isVisibleAnchor(item.anchorMm, base, camera, viewport, frame),
    };
  });

  const staticDimensions = Object.values(sketch.dimensions).map((dim) => {
    const geom = computeDimensionGeometry(sketch, dim);
    const anchorMm = geom ? geom.labelPosMm : dim.labelOffsetMm;
    const pos = proj(anchorMm);
    return {
      id: dim.id,
      expectedCenterPx: pos,
      visible: isVisibleAnchor(anchorMm, pos, camera, viewport, frame),
    };
  });

  const analysis = detectSketchProfiles(sketch);
  return {
    constraintIcons,
    staticDimensions,
    profileTags: buildProfileAnchorEntries(sketch, analysis, camera, viewport, frame, proj),
    openEndBadges: buildOpenEndAnchorEntries(
      sketch,
      analysis.openEndPointIds,
      camera,
      viewport,
      frame,
      proj,
    ),
    selectedNode: buildSelectedNodeAnchor(sketch, selectedPointId, camera, viewport, frame, proj),
  };
}

export function summarizeModelRebuild(
  lastRebuild: {
    readonly status: string;
    readonly error?: { readonly message: string } | null | undefined;
    readonly shapes: readonly {
      readonly featureId: string | null;
      readonly volumeMm3: number;
      readonly boundingBoxMm: unknown;
      readonly faceCount: number;
    }[];
  } | null,
) {
  if (!lastRebuild) return null;
  return {
    status: lastRebuild.status,
    error: lastRebuild.error?.message ?? null,
    shapes: lastRebuild.shapes.map((sh) => ({
      featureId: sh.featureId,
      volumeMm3: sh.volumeMm3,
      boundingBoxMm: sh.boundingBoxMm,
      faceCount: sh.faceCount,
    })),
  };
}

export function summarizeLaunch<TStatus extends string>(launchState: {
  readonly status: TStatus;
  readonly activeProjectId: string | null;
  readonly recovery: unknown;
  readonly persisted: boolean | null;
}) {
  return {
    status: launchState.status,
    activeProjectId: launchState.activeProjectId,
    hasRecovery: launchState.recovery !== null,
    persisted: launchState.persisted,
  };
}
