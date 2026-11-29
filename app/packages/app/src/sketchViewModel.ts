import type {
  CameraState,
  ParamFieldState,
  Point2D,
  PreviewGeometry,
  ProjectDocument,
  Tool,
  ToolManagerSnapshot,
  Vec2Mm,
} from '@3da/core';
import type { RawPointerDevice } from '@3da/input';
import {
  computeThreePointArc,
  detectSketchProfiles,
  type SketchTopologyAnalysis,
} from '@3da/sketch';
import {
  DEFAULT_BASE_PX_PER_MM,
  computeGridLines,
  formatNumericValue,
  sketchToScreen,
  type ActiveToolPanelProps,
  type PopupPosition,
  type RailToolItem,
  type RenderArc,
  type RenderCircle,
  type RenderLine,
  type RenderPoint,
  type SketchSceneData,
  type UiIconName,
  type ViewportRect,
} from '@3da/ui';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import {
  buildAppliedGeometry,
  buildOverlayItems,
  getActiveSketchFromDoc,
} from './sketchOverlayBuilders';

const ICON_MAP: Readonly<Record<string, UiIconName>> = {
  line: 'line',
  rect: 'rect',
  circle: 'circle',
  node: 'node',
  point: 'node',
  arc: 'arc',
};

export function toUiIcon(icon: string): UiIconName {
  return ICON_MAP[icon] ?? 'node';
}

export function isSessionReadyToApply(
  toolId: string | null,
  paramValues: Readonly<Record<string, ParamFieldState>>,
  preview: PreviewGeometry | null,
): boolean {
  switch (toolId) {
    case 'sketch.node':
      return typeof paramValues.x?.value === 'number' && typeof paramValues.y?.value === 'number';
    case 'sketch.rect':
      return (
        typeof paramValues.width?.value === 'number' &&
        paramValues.width.value > 0 &&
        typeof paramValues.height?.value === 'number' &&
        paramValues.height.value > 0
      );
    case 'sketch.circle':
      return typeof paramValues.diameter?.value === 'number' && paramValues.diameter.value > 0;
    case 'sketch.arc':
      return (
        typeof paramValues.radius?.value === 'number' &&
        paramValues.radius.value > 0 &&
        typeof paramValues.sweep?.value === 'number' &&
        paramValues.sweep.value > 0
      );
    case 'sketch.line':
      return (preview?.segments.length ?? 0) > 0;
    default:
      return false;
  }
}

/** True when geometry is already placed (not mid-hover/drag) and empty tap should shrink popup to a pill. */
export function canShrinkOnEmptyTap(
  toolId: string | null,
  paramValues: Readonly<Record<string, ParamFieldState>>,
  preview: PreviewGeometry | null,
): boolean {
  if (!isSessionReadyToApply(toolId, paramValues, preview) || !preview) {
    return false;
  }
  switch (toolId) {
    case 'sketch.node':
      return (preview.dimensions?.length ?? 0) > 0;
    case 'sketch.rect':
      return preview.segments.length === 4 && preview.segments.every((s) => !s.dashed);
    case 'sketch.circle':
      return (
        (preview.circles?.length ?? 0) > 0 && (preview.circles?.every((c) => !c.dashed) ?? false)
      );
    case 'sketch.arc':
      return (preview.arcs?.length ?? 0) > 0 && (preview.arcs?.every((a) => !a.dashed) ?? false);
    case 'sketch.line':
      return Boolean(preview.closedPolygonMm);
    default:
      return false;
  }
}

export function buildContextualHint(
  activeToolId: string | null,
  analysis: SketchTopologyAnalysis | null,
  idleNode: IdleNodeSnapshot,
): string {
  switch (activeToolId) {
    case 'sketch.node':
      return 'Node · tap, or drag and release, to place one node · ✓ Apply keeps it';
    case 'sketch.line':
      return 'Line · tap nodes to chain segments · tap first node to close · ✓ Apply finishes';
    case 'sketch.rect':
      return 'Rectangle · 2-point corner · tap or drag two corners, or type W / H';
    case 'sketch.circle':
      return 'Circle · place center, then drag rim or type diameter Ø';
    case 'sketch.arc':
      return 'Arc · 3-point · place start, end, then bend middle node';
    default:
      break;
  }
  if (idleNode.dragState) {
    return idleNode.dragState.snap.closesLoop
      ? 'It snaps green to the open end · let go to merge the two nodes'
      : 'Drag the selected node · release to drop it';
  }
  if (idleNode.selectedPointId) {
    return 'Selected node · drag to move or close a shape · Delete removes';
  }
  if (analysis?.openShapeStatus) {
    return `${analysis.openShapeStatus} · tap an open end to select, then drag to close`;
  }
  return 'Pick a tool to start';
}

export function buildToolSummary(
  tool: Tool,
  paramValues: Readonly<Record<string, ParamFieldState>>,
): string {
  const num = (key: string): string =>
    typeof paramValues[key]?.value === 'number' ? formatNumericValue(paramValues[key].value) : '—';
  if (tool.id === 'sketch.rect') {
    return `Rectangle · ${num('width')} × ${num('height')}`;
  }
  if (tool.id === 'sketch.circle') {
    return `Circle · Ø ${num('diameter')}`;
  }
  if (tool.id === 'sketch.arc') {
    return `Arc · R ${num('radius')}`;
  }
  if (tool.id === 'sketch.node') {
    return `Node · ${num('x')}, ${num('y')}`;
  }
  return tool.label;
}

export function getToolPopupNote(toolId: string): string | undefined {
  if (toolId === 'sketch.node') {
    return 'Typed X / Y lock as dimensions from the origin. Node stays on after ✓.';
  }
  if (toolId === 'sketch.line') {
    return 'Line chains from the last node. Tapping the first node closes the loop; only ✓ Apply finishes.';
  }
  return undefined;
}

export function buildRailToolGroups(
  tools: readonly Tool[],
  activeToolId: string | null,
): { readonly upper: readonly RailToolItem[]; readonly lower: readonly RailToolItem[] } {
  const byGroup = (group: Tool['rail']['group']): RailToolItem[] =>
    tools
      .filter((t) => t.rail.group === group)
      .slice()
      .sort((a, b) => a.rail.order - b.rail.order)
      .map((t) => ({
        id: t.id,
        label: t.label,
        icon: toUiIcon(t.rail.icon),
        active: t.id === activeToolId,
      }));
  return { upper: byGroup('right-upper'), lower: byGroup('right-lower') };
}

function buildPreviewRenderables(
  preview: PreviewGeometry | null,
  camera: CameraState,
  viewport: ViewportRect,
) {
  const toScreen = (pt: Vec2Mm): Point2D =>
    sketchToScreen(pt, camera, viewport, DEFAULT_BASE_PX_PER_MM);
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * camera.zoom;

  const previewLines: RenderLine[] = (preview?.segments ?? []).map((seg, i) => ({
    id: `pv-seg-${String(i)}`,
    startPx: toScreen(seg.startMm),
    endPx: toScreen(seg.endMm),
    construction: seg.construction,
    dashed: seg.dashed,
    preview: true,
  }));

  const previewCircles: RenderCircle[] = (preview?.circles ?? []).map((cir, i) => ({
    id: `pv-cir-${String(i)}`,
    centerPx: toScreen(cir.centerMm),
    radiusPx: (cir.diameterMm / 2) * pxPerMm,
    construction: cir.construction,
    dashed: cir.dashed,
    preview: true,
  }));

  const previewArcs: RenderArc[] = (preview?.arcs ?? []).map((arc, i) => {
    const geom = computeThreePointArc(arc.startMm, arc.endMm, arc.midMm);
    return {
      id: `pv-arc-${String(i)}`,
      startPx: toScreen(arc.startMm),
      endPx: toScreen(arc.endMm),
      radiusPx: arc.radiusMm * pxPerMm,
      sweepDeg: arc.sweepDeg,
      ccw: geom.ccw,
      construction: arc.construction,
      dashed: arc.dashed,
      preview: true,
    };
  });

  const previewPoints: RenderPoint[] = (preview?.points ?? []).map((pt, i) => ({
    id: pt.id ?? `pv-pt-${String(i)}`,
    posPx: toScreen(pt.positionMm),
  }));

  return {
    previewLines,
    previewCircles,
    previewArcs,
    previewPoints,
    previewPolygonPx: preview?.closedPolygonMm ? preview.closedPolygonMm.map(toScreen) : null,
  };
}

export function buildSketchViewportModel(deps: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly gridSizeMm: number;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly idleNode: IdleNodeSnapshot;
  readonly lastInputDevice: RawPointerDevice;
}) {
  const activeSketch = getActiveSketchFromDoc(deps.doc);
  const analysis = activeSketch ? detectSketchProfiles(activeSketch) : null;
  const toScreen = (pt: Vec2Mm): Point2D =>
    sketchToScreen(pt, deps.camera, deps.viewport, DEFAULT_BASE_PX_PER_MM);
  const closedPolygonsPx = (analysis?.profiles ?? [])
    .filter((p) => p.kind === 'polygon')
    .map((p) => p.polygonMm.map(toScreen));
  const applied = buildAppliedGeometry(
    activeSketch,
    analysis,
    deps.idleNode,
    deps.camera,
    deps.viewport,
  );
  const preview = buildPreviewRenderables(deps.toolSnapshot.preview, deps.camera, deps.viewport);
  const activeSnap = deps.toolSnapshot.preview?.snap ?? deps.idleNode.dragState?.snap ?? null;
  const overlays = buildOverlayItems({
    sketch: activeSketch,
    analysis,
    toolSnapshot: deps.toolSnapshot,
    idleNode: deps.idleNode,
    activeSnap,
    camera: deps.camera,
    viewport: deps.viewport,
  });

  const scene: SketchSceneData = {
    viewport: deps.viewport,
    originPx: toScreen({ x: 0, y: 0 }),
    gridLines: computeGridLines(
      deps.camera,
      deps.viewport,
      deps.gridSizeMm,
      DEFAULT_BASE_PX_PER_MM,
    ),
    closedPolygonsPx,
    previewPolygonPx: preview.previewPolygonPx,
    appliedLines: applied.appliedLines,
    appliedCircles: applied.appliedCircles,
    appliedArcs: applied.appliedArcs,
    appliedPoints: applied.appliedPoints,
    previewLines: preview.previewLines,
    previewCircles: preview.previewCircles,
    previewArcs: preview.previewArcs,
    previewPoints: preview.previewPoints,
    snap:
      activeSnap && activeSnap.kind !== 'none'
        ? { posPx: toScreen(activeSnap.positionMm), result: activeSnap }
        : null,
    loupeTargetPx:
      deps.idleNode.dragState && deps.lastInputDevice === 'touch'
        ? toScreen(deps.idleNode.dragState.currentMm)
        : null,
  };

  return {
    sketchName: activeSketch?.name ?? 'Sketch 1',
    hasClosedProfile: (analysis?.profiles.length ?? 0) > 0,
    scene,
    overlays: { ...overlays, openEndBadges: applied.openEndBadges },
    hint: buildContextualHint(deps.toolSnapshot.activeToolId, analysis, deps.idleNode),
  };
}

export function buildActiveToolPanelProps(deps: {
  readonly activeTool: Tool | null;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly displayUnit: string;
  readonly collapsed: boolean;
  readonly position: PopupPosition | null;
  readonly defaultPosition: PopupPosition;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCollapse: () => void;
  readonly onExpand: () => void;
  readonly onMove: (pos: PopupPosition) => void;
  readonly onOpenField: (key: string) => void;
}): ActiveToolPanelProps | null {
  if (!deps.activeTool || deps.activeTool.rail.group === 'hidden') {
    return null;
  }
  return {
    title: deps.activeTool.label === 'Rect' ? 'Rectangle' : deps.activeTool.label,
    icon: toUiIcon(deps.activeTool.rail.icon),
    summary: buildToolSummary(deps.activeTool, deps.toolSnapshot.paramValues),
    params: deps.activeTool.params,
    paramValues: deps.toolSnapshot.paramValues,
    readyToApply: isSessionReadyToApply(
      deps.activeTool.id,
      deps.toolSnapshot.paramValues,
      deps.toolSnapshot.preview,
    ),
    collapsed: deps.collapsed,
    displayUnit: deps.displayUnit,
    note: getToolPopupNote(deps.activeTool.id),
    position: deps.position,
    defaultPosition: deps.defaultPosition,
    onApply: deps.onApply,
    onCancel: deps.onCancel,
    onCollapse: deps.onCollapse,
    onExpand: deps.onExpand,
    onMove: deps.onMove,
    onOpenField: deps.onOpenField,
  };
}
