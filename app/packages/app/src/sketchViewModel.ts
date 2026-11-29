import type {
  CameraState,
  NodeId,
  ParamFieldState,
  Point2D,
  PreviewGeometry,
  ProjectDocument,
  SnapResult,
  Tool,
  ToolManagerSnapshot,
  UnitSettings,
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
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import {
  buildConstraintIconOverlays,
  buildDimensionLeadersAndLabels,
  buildStep2ToolPanelOverrides,
  convertParamValuesForDisplay,
  type DimensionOverlayEditContext,
} from './sketchDimOverlayBuilders';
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
  dim: 'dim',
  constraint: 'constraint',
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
    case DIMENSION_TOOL_ID:
      return paramValues.mode?.value !== undefined && paramValues.mode.value !== 'none';
    case CONSTRAIN_TOOL_ID:
      return (
        typeof paramValues.constraintKind?.value === 'string' &&
        paramValues.constraintKind.value.length > 0 &&
        !preview?.overConstraint
      );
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
  selectedConstraintId: NodeId | null = null,
  editingDimId: NodeId | null = null,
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
    case DIMENSION_TOOL_ID:
      return 'Dimension · pick a line, circle, arc, or two items · drag or tap to place · ✓ Apply';
    case CONSTRAIN_TOOL_ID:
      return 'Constrain · pick geometry, choose a constraint type, then ✓ Apply';
    default:
      break;
  }
  if (editingDimId) {
    return 'Edit dimension · type a locked value and ✓ Apply to update geometry';
  }
  if (selectedConstraintId) {
    return 'Constraint selected · tap Delete or press Delete / Backspace to remove';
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
  if (tool.id === DIMENSION_TOOL_ID) {
    const pick1 = typeof paramValues.pick1?.value === 'string' ? paramValues.pick1.value : '—';
    return pick1 !== '—' ? `Dimension · ${pick1}` : 'Dimension';
  }
  if (tool.id === CONSTRAIN_TOOL_ID) {
    const kind =
      typeof paramValues.constraintKind?.value === 'string' ? paramValues.constraintKind.value : '';
    return kind ? `Constrain · ${kind}` : 'Constrain';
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
  if (toolId === DIMENSION_TOOL_ID) {
    return 'Typed sizes lock (orange). One tap on a lock toggles locked/unlocked. Dimension stays on after ✓.';
  }
  if (toolId === CONSTRAIN_TOOL_ID) {
    return 'Types that do not fit your picks are greyed. Tap a constraint icon on the sketch to delete it.';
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

function assembleViewportScene(deps: {
  readonly viewport: ViewportRect;
  readonly camera: CameraState;
  readonly gridSizeMm: number;
  readonly toScreen: (pt: Vec2Mm) => Point2D;
  readonly closedPolygonsPx: readonly (readonly Point2D[])[];
  readonly applied: ReturnType<typeof buildAppliedGeometry>;
  readonly preview: ReturnType<typeof buildPreviewRenderables>;
  readonly dimensionLeaders: ReturnType<typeof buildDimensionLeadersAndLabels>['leaders'];
  readonly activeSnap: SnapResult | null;
  readonly idleNode: IdleNodeSnapshot;
  readonly lastInputDevice: RawPointerDevice;
}): SketchSceneData {
  return {
    viewport: deps.viewport,
    originPx: deps.toScreen({ x: 0, y: 0 }),
    gridLines: computeGridLines(
      deps.camera,
      deps.viewport,
      deps.gridSizeMm,
      DEFAULT_BASE_PX_PER_MM,
    ),
    closedPolygonsPx: deps.closedPolygonsPx,
    previewPolygonPx: deps.preview.previewPolygonPx,
    appliedLines: deps.applied.appliedLines,
    appliedCircles: deps.applied.appliedCircles,
    appliedArcs: deps.applied.appliedArcs,
    appliedPoints: deps.applied.appliedPoints,
    previewLines: deps.preview.previewLines,
    previewCircles: deps.preview.previewCircles,
    previewArcs: deps.preview.previewArcs,
    previewPoints: deps.preview.previewPoints,
    dimensionLeaders: deps.dimensionLeaders,
    snap:
      deps.activeSnap && deps.activeSnap.kind !== 'none'
        ? { posPx: deps.toScreen(deps.activeSnap.positionMm), result: deps.activeSnap }
        : null,
    loupeTargetPx:
      deps.idleNode.dragState && deps.lastInputDevice === 'touch'
        ? deps.toScreen(deps.idleNode.dragState.currentMm)
        : null,
  };
}

function buildViewportOverlaysAndLeaders(deps: {
  readonly activeSketch: ReturnType<typeof getActiveSketchFromDoc>;
  readonly analysis: SketchTopologyAnalysis | null;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly idleNode: IdleNodeSnapshot;
  readonly activeSnap: SnapResult | null;
  readonly constraintIconsVisible: boolean;
  readonly selectedConstraintId: NodeId | null;
  readonly editContext: DimensionOverlayEditContext;
}) {
  const overlays = buildOverlayItems({
    sketch: deps.activeSketch,
    analysis: deps.analysis,
    toolSnapshot: deps.toolSnapshot,
    idleNode: deps.idleNode,
    activeSnap: deps.activeSnap,
    camera: deps.camera,
    viewport: deps.viewport,
  });
  const dimRender = buildDimensionLeadersAndLabels({
    sketch: deps.activeSketch,
    units: deps.doc.units,
    toolSnapshot: deps.toolSnapshot,
    editContext: deps.editContext,
    camera: deps.camera,
    viewport: deps.viewport,
  });
  const constraintIcons = buildConstraintIconOverlays({
    sketch: deps.activeSketch,
    visible: deps.constraintIconsVisible,
    selectedConstraintId: deps.selectedConstraintId,
    camera: deps.camera,
    viewport: deps.viewport,
    interactive: deps.toolSnapshot.activeToolId !== DIMENSION_TOOL_ID,
  });
  return { overlays, dimRender, constraintIcons };
}

export function buildSketchViewportModel(deps: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly gridSizeMm: number;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly idleNode: IdleNodeSnapshot;
  readonly lastInputDevice: RawPointerDevice;
  readonly constraintIconsVisible: boolean;
  readonly selectedConstraintId: NodeId | null;
  readonly editContext: DimensionOverlayEditContext;
}) {
  const { doc, camera, viewport, toolSnapshot, idleNode } = deps;
  const activeSketch = getActiveSketchFromDoc(doc);
  const analysis = activeSketch ? detectSketchProfiles(activeSketch) : null;
  const toScreen = (pt: Vec2Mm): Point2D =>
    sketchToScreen(pt, camera, viewport, DEFAULT_BASE_PX_PER_MM);
  const closedPolygonsPx = (analysis?.profiles ?? [])
    .filter((p) => p.kind === 'polygon')
    .map((p) => p.polygonMm.map(toScreen));
  const highlightedIds = new Set(toolSnapshot.preview?.highlightedEntityIds ?? []);
  const applied = buildAppliedGeometry(
    activeSketch,
    analysis,
    idleNode,
    camera,
    viewport,
    highlightedIds,
  );
  const preview = buildPreviewRenderables(toolSnapshot.preview, camera, viewport);
  const activeSnap = toolSnapshot.preview?.snap ?? idleNode.dragState?.snap ?? null;
  const { overlays, dimRender, constraintIcons } = buildViewportOverlaysAndLeaders({
    activeSketch,
    analysis,
    doc,
    camera,
    viewport,
    toolSnapshot,
    idleNode,
    activeSnap,
    constraintIconsVisible: deps.constraintIconsVisible,
    selectedConstraintId: deps.selectedConstraintId,
    editContext: deps.editContext,
  });
  const scene = assembleViewportScene({
    viewport,
    camera,
    gridSizeMm: deps.gridSizeMm,
    toScreen,
    closedPolygonsPx,
    applied,
    preview,
    dimensionLeaders: dimRender.leaders,
    activeSnap,
    idleNode,
    lastInputDevice: deps.lastInputDevice,
  });
  return {
    sketchName: activeSketch?.name ?? 'Sketch 1',
    hasClosedProfile: (analysis?.profiles.length ?? 0) > 0,
    scene,
    overlays: {
      ...overlays,
      staticDimensions: dimRender.staticDimensions,
      constraintIcons,
      openEndBadges: applied.openEndBadges,
    },
    hint: buildContextualHint(
      toolSnapshot.activeToolId,
      analysis,
      idleNode,
      deps.selectedConstraintId,
      deps.editContext.editingDimId,
    ),
  };
}

export function buildActiveToolPanelProps(deps: {
  readonly activeTool: Tool | null;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly units: UnitSettings;
  readonly collapsed: boolean;
  readonly position: PopupPosition | null;
  readonly defaultPosition: PopupPosition;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCollapse: () => void;
  readonly onExpand: () => void;
  readonly onMove: (pos: PopupPosition) => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectConstraintKind?: ((kind: string) => void) | undefined;
  readonly onSwapOverConstraint?: ((conflictDimId: NodeId) => void) | undefined;
}): ActiveToolPanelProps | null {
  if (!deps.activeTool || deps.activeTool.rail.group === 'hidden') return null;
  const overrides = buildStep2ToolPanelOverrides({
    activeTool: deps.activeTool,
    toolSnapshot: deps.toolSnapshot,
    onSelectConstraintKind: deps.onSelectConstraintKind,
    onSwapOverConstraint: deps.onSwapOverConstraint,
  });
  const effectiveParams = overrides.params ?? deps.activeTool.params;
  const displayValues = convertParamValuesForDisplay(
    effectiveParams,
    deps.toolSnapshot.paramValues,
    deps.units,
  );
  return {
    title:
      overrides.title ?? (deps.activeTool.label === 'Rect' ? 'Rectangle' : deps.activeTool.label),
    icon: toUiIcon(deps.activeTool.rail.icon),
    summary: buildToolSummary(deps.activeTool, displayValues),
    params: effectiveParams,
    paramValues: displayValues,
    readyToApply: isSessionReadyToApply(
      deps.activeTool.id,
      deps.toolSnapshot.paramValues,
      deps.toolSnapshot.preview,
    ),
    collapsed: deps.collapsed,
    displayUnit: deps.units.displayUnit,
    displayPrecision: deps.units.precision,
    picks: overrides.picks,
    constrainGrid: overrides.constrainGrid,
    overConstraint: overrides.overConstraint,
    readOnlyFieldKeys: overrides.readOnlyFieldKeys,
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
