import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  is3DSketch,
  type CameraState,
  type PlaneNode,
  type ProjectDocument,
  type ToolEvent,
  type ToolManagerSnapshot,
  type Vec3,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { WorldPlanePreview, WorldSolidMesh } from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import {
  framesCoplanar,
  resolveAutoSketchPlaneTarget,
  type AutoSketchPlaneTarget,
  type ExistingPickablePlane,
} from '../../../features/sketch-on-face/src/index';
import { viewModeFromCamera } from '../../../features/view-cube/src/index';
import { filtersForMode } from '../model/selectionFilters';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame, resolvePlaneNodeFrame } from '../sketchProjection';
import {
  createSketchOnBasePlane,
  createSketchOnFace,
  createSketchOnFreePlane,
  createSketchOnPlaneNode,
  createSketchOnViewPlane,
} from '../sketchViewCubeHandlers';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';

export const AUTO_PLANE_DRAW_TOOL_IDS = new Set<string>([
  'sketch.node',
  'sketch.line',
  'sketch.rect',
  'sketch.circle',
  'sketch.arc',
  'sketch.polygon',
  'sketch.ellipse',
  'sketch.spline',
]);

const AUTO_PLANE_PREVIEW_SIZE_MM = 64;
const AUTO_PLANE_PREVIEW_COLOR = 0x2ec4c6;

function isToolMidSession(snap: ToolManagerSnapshot): boolean {
  return snap.canLeave === 'needs-apply-or-discard';
}

function collectVisibleExistingPlanes(
  doc: ProjectDocument,
  built: RebuildResult | null,
): ExistingPickablePlane[] {
  const out: ExistingPickablePlane[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'plane') continue;
    if (node.source.kind === 'base' || node.source.kind === 'face') continue;
    if (!isNodeShown(doc, node.id)) continue;
    out.push({
      id: node.id,
      name: node.name,
      frame: resolvePlaneNodeFrame(doc, node.id, built),
    });
  }
  return out;
}

function fallbackCameraRay(
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  point: { readonly x: number; readonly y: number },
): { readonly origin: Vec3; readonly dir: Vec3 } {
  const dx = camera.target.x - camera.position.x;
  const dy = camera.target.y - camera.position.y;
  const dz = camera.target.z - camera.position.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const dir = { x: dx / len, y: dy / len, z: dz / len };
  const nx = viewport.width > 0 ? point.x / viewport.width - 0.5 : 0;
  const ny = viewport.height > 0 ? 0.5 - point.y / viewport.height : 0;
  return {
    origin: {
      x: camera.position.x + nx * 10,
      y: camera.position.y + ny * 10,
      z: camera.position.z,
    },
    dir,
  };
}

function pickAutoTarget(args: {
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly point: { readonly x: number; readonly y: number };
  readonly worldView: WorldViewModule | null;
}): AutoSketchPlaneTarget {
  const { doc, built, solids, camera, viewport, point, worldView } = args;
  const nonPreview = solids.filter((s) => !s.preview);
  const existingPlanes = collectVisibleExistingPlanes(doc, built);
  if (!worldView) {
    return resolveAutoSketchPlaneTarget({
      doc,
      built,
      solids: nonPreview,
      faceHit: null,
      existingPlanes,
      ray: fallbackCameraRay(camera, viewport, point),
      camera,
    });
  }
  const ray = worldView.screenRayAt(point, camera, viewport);
  let faceHit = worldView.pickWorldSolid({
    camera,
    viewport,
    pointerPx: point,
    solids: nonPreview,
    filters: filtersForMode('face'),
  });
  if (!faceHit && nonPreview.some((s) => !s.mesh.faceGroups || s.mesh.faceGroups.length === 0)) {
    faceHit = worldView.pickWorldSolid({
      camera,
      viewport,
      pointerPx: point,
      solids: nonPreview,
      filters: filtersForMode('body'),
    });
  }
  return resolveAutoSketchPlaneTarget({
    doc,
    built,
    solids: nonPreview,
    faceHit,
    existingPlanes,
    ray,
    camera,
  });
}

function applyAutoPlaneTarget(runtime: AppRuntime, target: AutoSketchPlaneTarget): void {
  switch (target.kind) {
    case 'linked-face':
      createSketchOnFace(runtime, target.evaluation, target.worldSegments, { lookAt: false });
      return;
    case 'free-face':
      createSketchOnFreePlane(runtime, target.frame, target.label, { lookAt: false });
      return;
    case 'existing-plane':
      createSketchOnPlaneNode(runtime, target.planeId, { lookAt: false });
      return;
    case 'ground':
      createSketchOnBasePlane(runtime, target.baseChoice, { lookAt: false });
      return;
    case 'view-plane':
      createSketchOnViewPlane(runtime, { lookAt: false, origin: target.frame.origin });
      return;
  }
}

export type AutoSketchPlaneDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly openMenu: OpenMenuKind;
  readonly activeToolId: string | null;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly built: RebuildResult | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function processAutoPlaneEvent(
  cur: AutoSketchPlaneDeps,
  event: ToolEvent,
  setHoveredTarget: (next: AutoSketchPlaneTarget | null) => void,
): boolean {
  if (cur.uiMode !== 'sketch' || cur.openMenu !== 'none') return false;
  if (!cur.activeToolId || !AUTO_PLANE_DRAW_TOOL_IDS.has(cur.activeToolId)) return false;
  if (isToolMidSession(cur.toolSnapshot)) return false;

  if (event.kind === 'hoverEnd') {
    setHoveredTarget(null);
    return false;
  }

  const activeDoc = cur.runtime.store.getDocument();
  const activeSketchNode =
    activeDoc.activeSketchId !== null ? activeDoc.nodes[activeDoc.activeSketchId] : undefined;
  if (is3DSketch(activeSketchNode)) {
    setHoveredTarget(null);
    return false;
  }
  const camera = cur.runtime.store.getCamera();
  const hasSketch = activeDoc.activeSketchId !== null;
  const activeFrame = hasSketch ? getActivePlaneFrame(activeDoc, cur.built) : null;
  if (hasSketch && activeFrame && viewModeFromCamera(camera, activeFrame.normal) === 'sketch') {
    return false;
  }
  if (event.kind !== 'hover' && event.kind !== 'tap' && event.kind !== 'dragStart') return false;

  const worldView = getLoadedWorldView();
  if (!worldView) void loadWorldView().catch(() => undefined);
  const target = pickAutoTarget({
    doc: activeDoc,
    built: cur.built,
    solids: cur.solids,
    camera,
    viewport: cur.viewport,
    point: event.position,
    worldView,
  });
  const canRetarget =
    target.kind === 'linked-face' ||
    target.kind === 'free-face' ||
    target.kind === 'existing-plane';
  const retargetChanged = Boolean(
    hasSketch && canRetarget && activeFrame && !framesCoplanar(activeFrame, target.frame),
  );
  if (event.kind === 'hover') {
    setHoveredTarget(!hasSketch || retargetChanged ? target : null);
    return !hasSketch;
  }
  if (!hasSketch || retargetChanged) {
    applyAutoPlaneTarget(cur.runtime, target);
    cur.showToast(`Sketching on ${target.label}`);
  }
  setHoveredTarget(null);
  return false;
}

/**
 * Phase A Sketch Anywhere auto-plane controller:
 * previews the candidate plane under the pointer and creates/switches to it on first tap/drag.
 */
export function useAutoSketchPlane(deps: AutoSketchPlaneDeps) {
  const { runtime, uiMode, openMenu, activeToolId, doc } = deps;
  const [hoveredTarget, setHoveredTarget] = useState<AutoSketchPlaneTarget | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const isAutoDrawTool = activeToolId !== null && AUTO_PLANE_DRAW_TOOL_IDS.has(activeToolId);
  const needsWorldView = uiMode === 'sketch' && (doc.activeSketchId === null || isAutoDrawTool);

  useEffect(() => {
    if (needsWorldView && !getLoadedWorldView()) void loadWorldView().catch(() => undefined);
  }, [needsWorldView]);

  useEffect(() => {
    if (uiMode !== 'sketch' || !isAutoDrawTool || openMenu !== 'none') setHoveredTarget(null);
  }, [uiMode, isAutoDrawTool, openMenu]);

  useEffect(() => {
    runtime.setToolEventInterceptor((event) =>
      processAutoPlaneEvent(depsRef.current, event, setHoveredTarget),
    );
    return () => {
      runtime.setToolEventInterceptor(null);
    };
  }, [runtime]);

  const ensureDefaultPlaneForTypedApply = useCallback(() => {
    const cur = depsRef.current;
    if (cur.runtime.store.getDocument().activeSketchId !== null) return;
    const baseChoice = cur.runtime.store.getCamera().position.z >= 0 ? 'XY' : 'XY-';
    createSketchOnBasePlane(cur.runtime, baseChoice, { lookAt: false });
    cur.showToast(`Sketching on ${baseChoice === 'XY' ? 'Ground (XY)' : 'Ground (XY Bottom)'}`);
  }, []);

  const autoPlanePreview = useMemo<WorldPlanePreview | null>(() => {
    if (!hoveredTarget || uiMode !== 'sketch' || !isAutoDrawTool || openMenu !== 'none')
      return null;
    return {
      id: 'auto-sketch-plane',
      frame: hoveredTarget.frame,
      sizeMm: AUTO_PLANE_PREVIEW_SIZE_MM,
      tintColor: AUTO_PLANE_PREVIEW_COLOR,
      fillOpacity: 0.2,
      hovered: true,
    };
  }, [hoveredTarget, isAutoDrawTool, openMenu, uiMode]);

  const autoPlaneLabel = hoveredTarget?.label ?? null;
  const autoPlaneHint =
    uiMode === 'sketch' && doc.activeSketchId === null
      ? autoPlaneLabel
        ? `Auto plane · ${autoPlaneLabel} — tap to draw`
        : isAutoDrawTool
          ? 'Auto plane · tap face, plane, or ground'
          : null
      : null;

  return { autoPlanePreview, autoPlaneLabel, autoPlaneHint, ensureDefaultPlaneForTypedApply };
}

export function describeActivePlaneLabel(doc: ProjectDocument): {
  readonly isBase: boolean;
  readonly label: string;
} {
  const sketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  if (sketch?.kind !== 'sketch') return { isBase: true, label: '' };
  const plane: PlaneNode | undefined =
    doc.nodes[sketch.planeId]?.kind === 'plane'
      ? (doc.nodes[sketch.planeId] as PlaneNode)
      : undefined;
  if (!plane || plane.source.kind === 'base') {
    return { isBase: true, label: plane?.name ?? 'XY Plane' };
  }
  return { isBase: false, label: plane.name };
}
