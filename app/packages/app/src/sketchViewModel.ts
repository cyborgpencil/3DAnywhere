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
  buildProfileRegions,
  computeThreePointArc,
  detectSketchProfiles,
  type SketchTopologyAnalysis,
} from '@3da/sketch';
import {
  DEFAULT_BASE_PX_PER_MM,
  computeGridLines,
  type ActiveToolPanelProps,
  type CanvasCursorKind,
  type RailToolItem,
  type RenderArc,
  type RenderBlockedDrag,
  type RenderCircle,
  type RenderLine,
  type RenderPoint,
  type RenderProfileRegion,
  type RenderSketchImage,
  type SketchSceneData,
  type ViewportRect,
} from '@3da/ui';
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import { isActiveSketchShown } from './worldSketchBuilder';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { createOverlayProjector, type OverlayProjector } from './overlayProjector';
import { buildViewportHint } from './sketchViewportHint';

export { buildContextualHint } from './sketchViewportHint';
import {
  buildStep2ToolPanelOverrides,
  convertParamValuesForDisplay,
  type DimensionOverlayEditContext,
} from './sketchDimOverlayBuilders';
import { buildViewportOverlaysAndLeaders } from './sketchDimDocumentOverlays';
import {
  buildAppliedGeometry,
  buildIdleDragPreviewSketch,
  getActiveSketchFromDoc,
  resolveBlockedVisuals,
  type MoveEntityPreview,
} from './sketchOverlayBuilders';
import { toUiIcon } from './manifest/toUiIcon';
import { getActivePlaneFrame } from './sketchProjection';

export { toUiIcon };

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
    case 'sketch.polygon':
      return typeof paramValues.radius?.value === 'number' && paramValues.radius.value > 0;
    case 'sketch.ellipse':
      return (
        typeof paramValues.major?.value === 'number' &&
        paramValues.major.value > 0 &&
        typeof paramValues.minor?.value === 'number' &&
        paramValues.minor.value > 0
      );
    case 'sketch.spline':
      return typeof paramValues.pointCount?.value === 'number' && paramValues.pointCount.value >= 2;
    case 'sketch.mirror':
      return paramValues.ready?.value === 'true';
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
    case 'sketch.polygon':
      return preview.segments.length > 0 && preview.segments.some((s) => !s.dashed);
    case 'sketch.ellipse':
      return Boolean(preview.closedPolygonMm);
    case 'sketch.line':
      return Boolean(preview.closedPolygonMm);
    default:
      return false;
  }
}

/** Resolves the desktop pointer cursor shape for the canvas from tool and node hover/drag state. */
export function resolveCanvasCursor(
  activeToolId: string | null,
  idleNode: IdleNodeSnapshot,
): CanvasCursorKind {
  if (activeToolId !== null) return 'crosshair';
  if (idleNode.dragState !== null) return 'grabbing';
  if (idleNode.hoveredPointId !== null) return 'grab';
  return 'default';
}

export function buildRailToolGroups(
  tools: readonly Tool[],
  activeToolId: string | null,
): readonly RailToolItem[] {
  return tools
    .filter((t) => t.rail.group !== 'hidden')
    .slice()
    .sort((a, b) => a.rail.order - b.rail.order)
    .map((t) => ({
      id: t.id,
      label: t.label,
      icon: toUiIcon(t.rail.icon),
      active: t.id === activeToolId,
    }));
}

function buildPreviewRenderables(
  preview: PreviewGeometry | null,
  camera: CameraState,
  toScreen: (pt: Vec2Mm) => Point2D,
) {
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * camera.zoom;

  const previewLines: RenderLine[] = (preview?.segments ?? []).map((seg, i) => ({
    id: `pv-seg-${String(i)}`,
    startPx: toScreen(seg.startMm),
    endPx: toScreen(seg.endMm),
    construction: seg.construction,
    dashed: seg.dashed,
    tone: seg.tone,
    preview: true,
  }));

  const previewCircles: RenderCircle[] = (preview?.circles ?? []).map((cir, i) => ({
    id: `pv-cir-${String(i)}`,
    centerPx: toScreen(cir.centerMm),
    radiusPx: (cir.diameterMm / 2) * pxPerMm,
    construction: cir.construction,
    dashed: cir.dashed,
    tone: cir.tone,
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
      tone: arc.tone,
      preview: true,
    };
  });

  const previewPoints: RenderPoint[] = (preview?.points ?? []).map((pt, i) => ({
    id: pt.id ?? `pv-pt-${String(i)}`,
    posPx: toScreen(pt.positionMm),
    tone: pt.tone,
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
  readonly projector: OverlayProjector;
  readonly closedRegionsPx: readonly RenderProfileRegion[];
  readonly applied: ReturnType<typeof buildAppliedGeometry>;
  readonly preview: ReturnType<typeof buildPreviewRenderables>;
  readonly dimensionLeaders: ReturnType<
    typeof buildViewportOverlaysAndLeaders
  >['dimRender']['leaders'];
  readonly activeSnap: SnapResult | null;
  readonly idleNode: IdleNodeSnapshot;
  readonly lastInputDevice: RawPointerDevice;
  readonly blockedDrag: RenderBlockedDrag | null;
  readonly showGrid?: boolean | undefined;
  readonly tempSnapGridView?: string | null | undefined;
  readonly images?: readonly RenderSketchImage[] | undefined;
}): SketchSceneData {
  const snapPosPx =
    deps.activeSnap && deps.activeSnap.kind !== 'none'
      ? deps.projector.projectAnchor(deps.activeSnap.positionMm)
      : null;
  const rawCs = deps.activeSnap?.crossSection;
  const centerPx = rawCs ? deps.projector.projectAnchor(rawCs.centerMm) : null;
  const topPx = rawCs ? deps.projector.projectAnchor(rawCs.topMm) : null;
  const rightPx = rawCs ? deps.projector.projectAnchor(rawCs.rightMm) : null;
  const bottomPx = rawCs ? deps.projector.projectAnchor(rawCs.bottomMm) : null;
  const leftPx = rawCs ? deps.projector.projectAnchor(rawCs.leftMm) : null;
  const crossSectionPx =
    rawCs && snapPosPx && centerPx && topPx && rightPx && bottomPx && leftPx
      ? {
          shape: rawCs.shape,
          centerPx,
          topPx,
          rightPx,
          bottomPx,
          leftPx,
        }
      : undefined;
  const loupeTargetPx =
    deps.idleNode.dragState && deps.lastInputDevice === 'touch'
      ? deps.projector.projectAnchor(deps.idleNode.dragState.currentMm)
      : null;
  return {
    viewport: deps.viewport,
    originPx: deps.projector.toScreen({ x: 0, y: 0 }),
    gridLines:
      deps.showGrid === false
        ? []
        : computeGridLines(deps.camera, deps.viewport, deps.gridSizeMm, DEFAULT_BASE_PX_PER_MM),
    tempGridLines: deps.tempSnapGridView
      ? computeGridLines(deps.camera, deps.viewport, deps.gridSizeMm, DEFAULT_BASE_PX_PER_MM)
      : [],
    tempGridView: deps.tempSnapGridView ?? null,
    closedRegionsPx: deps.closedRegionsPx,
    previewPolygonPx: deps.preview.previewPolygonPx,
    appliedLines: deps.applied.appliedLines,
    appliedCircles: deps.applied.appliedCircles,
    appliedArcs: deps.applied.appliedArcs,
    appliedSplines: deps.applied.appliedSplines,
    appliedPoints: deps.applied.appliedPoints,
    previewLines: deps.preview.previewLines,
    previewCircles: deps.preview.previewCircles,
    previewArcs: deps.preview.previewArcs,
    previewPoints: deps.preview.previewPoints,
    dimensionLeaders: deps.dimensionLeaders,
    snap:
      snapPosPx && deps.activeSnap
        ? {
            posPx: snapPosPx,
            result: deps.activeSnap,
            ...(crossSectionPx ? { crossSectionPx } : {}),
          }
        : null,
    loupeTargetPx,
    blockedDrag: deps.blockedDrag,
    images: deps.images,
  };
}

function buildClosedRegionsPx(
  analysis: SketchTopologyAnalysis | null,
  toScreen: (pt: Vec2Mm) => Point2D,
  hoveredProfileId: string | null,
): RenderProfileRegion[] {
  return buildProfileRegions(analysis?.profiles ?? []).map((region) => ({
    id: region.outer.id,
    outerPx: region.outer.polygonMm.map(toScreen),
    holesPx: region.holes.map((hole) => hole.polygonMm.map(toScreen)),
    hovered: hoveredProfileId === region.outer.id,
  }));
}

export type SketchViewportModelDeps = {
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
  readonly showSketchDimensions: boolean;
  readonly measureHint?: string | null | undefined;
  readonly showGrid?: boolean | undefined;
  readonly tempSnapGridView?: string | null | undefined;
  readonly sketchSelection?:
    { readonly entityIds: readonly string[]; readonly hoveredEntityId: string | null } | undefined;
  readonly moveHighlightIds?: readonly NodeId[] | undefined;
  readonly moveEntityPreview?: MoveEntityPreview | null | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly tintByLayer?: boolean | undefined;
  readonly suppressIdleHover?: boolean | undefined;
  readonly auxPickActive?: boolean | undefined;
  readonly images?: readonly RenderSketchImage[] | undefined;
};

function buildHighlightSet(
  deps: SketchViewportModelDeps,
  activeSketch: ReturnType<typeof buildIdleDragPreviewSketch>,
): Set<string> {
  if (deps.tintByLayer) return new Set();
  const ids = new Set(deps.toolSnapshot.preview?.highlightedEntityIds ?? []);
  for (const id of deps.sketchSelection?.entityIds ?? []) ids.add(id);
  const hover = deps.sketchSelection?.hoveredEntityId;
  if (hover && activeSketch?.entities[hover]?.kind !== 'point') ids.add(hover);
  for (const id of deps.moveHighlightIds ?? []) ids.add(id);
  return ids;
}

function resolveSketchContext(deps: SketchViewportModelDeps) {
  const { doc, camera, viewport, toolSnapshot, idleNode } = deps;
  const rawActive = getActiveSketchFromDoc(doc);
  const visibleActive = rawActive && isActiveSketchShown(doc, rawActive) ? rawActive : null;
  const activeSketch = buildIdleDragPreviewSketch(
    visibleActive,
    idleNode.dragState,
    deps.moveEntityPreview,
  );
  const analysis = activeSketch ? detectSketchProfiles(activeSketch) : null;
  const planeFrame = getActivePlaneFrame(doc);
  const projector = createOverlayProjector({ camera, viewport, planeFrame });
  const blocked = resolveBlockedVisuals(
    activeSketch,
    idleNode,
    toolSnapshot.activeToolId,
    doc.units,
    projector,
    deps.moveEntityPreview?.blockerIds,
  );
  return { activeSketch, analysis, planeFrame, projector, blocked };
}

export function buildSketchViewportModel(deps: SketchViewportModelDeps) {
  const { camera, viewport, toolSnapshot, idleNode } = deps;
  const { activeSketch, analysis, planeFrame, projector, blocked } = resolveSketchContext(deps);
  const applied = buildAppliedGeometry(
    activeSketch,
    analysis,
    idleNode,
    camera,
    viewport,
    buildHighlightSet(deps, activeSketch),
    planeFrame,
    blocked.blockedEntityIds,
    blocked.blockedPointId,
    deps.referenceBroken,
    deps.tintByLayer,
  );
  const preview = buildPreviewRenderables(toolSnapshot.preview, camera, projector.toScreen);
  const activeSnap = toolSnapshot.preview?.snap ?? idleNode.dragState?.snap ?? null;
  const { overlays, dimRender, constraintIcons } = buildViewportOverlaysAndLeaders({
    ...deps,
    activeSketch,
    analysis,
    activeSnap,
    blockedIds: blocked.blockedIds,
  });
  const hoveredProfileId =
    toolSnapshot.activeToolId === null && !deps.suppressIdleHover
      ? idleNode.hoveredProfileId
      : null;
  const scene = assembleViewportScene({
    viewport,
    camera,
    gridSizeMm: deps.gridSizeMm,
    showGrid: deps.showGrid,
    tempSnapGridView: deps.tempSnapGridView,
    projector,
    closedRegionsPx: buildClosedRegionsPx(analysis, projector.toScreen, hoveredProfileId),
    applied,
    preview,
    dimensionLeaders: dimRender.leaders,
    activeSnap,
    idleNode,
    lastInputDevice: deps.lastInputDevice,
    blockedDrag: blocked.blockedDrag,
    images: deps.images,
  });
  const selectedConstraintLabel = constraintIcons.find((ic) => ic.selected)?.description ?? null;
  const hasClosedProfile = (analysis?.profiles.length ?? 0) > 0;
  return {
    sketchName: activeSketch?.name ?? 'Sketch 1',
    hasClosedProfile,
    hasExtrudableGeometry: hasClosedProfile || (analysis?.openPaths.length ?? 0) > 0,
    scene,
    overlays: {
      ...(deps.tintByLayer ? { ...overlays, profileTags: [] } : overlays),
      staticDimensions: dimRender.staticDimensions,
      constraintIcons,
      openEndBadges: applied.openEndBadges,
    },
    hint: buildViewportHint(
      toolSnapshot,
      analysis,
      idleNode,
      activeSnap,
      activeSketch ? deps : { ...deps, sketchSelection: undefined },
      selectedConstraintLabel,
      blocked.blockedHint,
    ),
  };
}

export function buildActiveToolPanelProps(deps: {
  readonly activeTool: Tool | null;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly units: UnitSettings;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectConstraintKind?: ((kind: string) => void) | undefined;
}): ActiveToolPanelProps | null {
  if (!deps.activeTool || deps.activeTool.rail.group === 'hidden') return null;
  const overrides = buildStep2ToolPanelOverrides({
    activeTool: deps.activeTool,
    toolSnapshot: deps.toolSnapshot,
    onSelectConstraintKind: deps.onSelectConstraintKind,
  });
  const effectiveParams = overrides.params ?? deps.activeTool.params;
  const displayValues = convertParamValuesForDisplay(
    effectiveParams,
    deps.toolSnapshot.paramValues,
    deps.units,
  );
  return {
    title: overrides.title ?? deps.activeTool.label,
    params: effectiveParams,
    paramValues: displayValues,
    readyToApply: isSessionReadyToApply(
      deps.activeTool.id,
      deps.toolSnapshot.paramValues,
      deps.toolSnapshot.preview,
    ),
    displayUnit: deps.units.displayUnit,
    displayPrecision: deps.units.precision,
    picks: overrides.picks,
    constrainGrid: overrides.constrainGrid,
    overConstraint: overrides.overConstraint,
    readOnlyFieldKeys: overrides.readOnlyFieldKeys,
    onApply: deps.onApply,
    onCancel: deps.onCancel,
    onOpenField: deps.onOpenField,
  };
}
