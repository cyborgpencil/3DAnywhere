import type {
  CameraState,
  NodeId,
  ProjectDocument,
  SketchNode,
  SnapResult,
  ToolManagerSnapshot,
} from '@3da/core';
import type { SketchTopologyAnalysis } from '@3da/sketch';
import type { RenderDimensionLeader, StaticDimensionOverlay, ViewportRect } from '@3da/ui';
import { XY_PLANE_FRAME, type PlaneFrame } from '../../features/view-cube/src/index';
import { resolvePlaneNodeFrame } from './sketchProjection';
import {
  buildConstraintIconOverlays,
  buildDimensionLeadersAndLabels,
  shouldShowSketchDimensions,
  type DimensionOverlayEditContext,
} from './sketchDimOverlayBuilders';
import { buildOverlayItems, getActiveSketchFromDoc } from './sketchOverlayBuilders';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { STEP1_SKETCH_TOOL_IDS } from '../../features/sketch/src/manifest';
import { ELLIPSE_TOOL_ID } from '../../features/sketch/src/ellipse/manifest';
import { MIRROR_TOOL_ID } from '../../features/sketch/src/mirror/manifest';
import { POLYGON_TOOL_ID } from '../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_ID } from '../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_ID } from '../../features/sketch/src/trim/manifest';

const GLYPH_PASS_THROUGH_TOOL_IDS: ReadonlySet<string> = new Set<string>([
  DIMENSION_TOOL_ID,
  ELLIPSE_TOOL_ID,
  MIRROR_TOOL_ID,
  POLYGON_TOOL_ID,
  SPLINE_TOOL_ID,
  TRIM_TOOL_ID,
  ...STEP1_SKETCH_TOOL_IDS,
]);

/**
 * Constraint glyphs take taps only when no tool needs picks on the geometry under them.
 * While Dimension or a drawing tool (Node, Line, Rect, Circle, Arc) is active, glyphs stay
 * visible but let taps through, so a mid-edge pick or a line started on an existing line reaches
 * the geometry (Chrome's touch adjustment otherwise retargets a nearby touch to the glyph).
 */
export function constraintGlyphsInteractive(
  activeToolId: string | null,
  auxPickActive = false,
): boolean {
  return (
    !auxPickActive && (activeToolId === null || !GLYPH_PASS_THROUGH_TOOL_IDS.has(activeToolId))
  );
}

function planeFrameForSketch(doc: ProjectDocument, sketch: SketchNode): PlaneFrame {
  return resolvePlaneNodeFrame(doc, sketch.planeId);
}

/** Active sketch while editing; every sketch when the "show dimensions" toggle is on. */
export function sketchesForDimensionOverlay(
  doc: ProjectDocument,
  showSketchDimensions: boolean,
): readonly SketchNode[] {
  const active = getActiveSketchFromDoc(doc);
  if (!shouldShowSketchDimensions(active !== null, showSketchDimensions)) {
    return [];
  }
  if (active) {
    return [active];
  }
  const sketches: SketchNode[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'sketch') {
      sketches.push(node);
    }
  }
  return sketches;
}

/** Builds leaders and labels for the sketches that should be visible in the current session. */
export function buildDocumentDimensionOverlays(deps: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly editContext: DimensionOverlayEditContext;
  readonly showSketchDimensions: boolean;
  readonly previewSketch?: SketchNode | null | undefined;
  readonly blockedIds?: ReadonlySet<NodeId> | undefined;
}): {
  readonly leaders: readonly RenderDimensionLeader[];
  readonly staticDimensions: readonly StaticDimensionOverlay[];
} {
  const leaders: RenderDimensionLeader[] = [];
  const staticDimensions: StaticDimensionOverlay[] = [];
  for (const rawSketch of sketchesForDimensionOverlay(deps.doc, deps.showSketchDimensions)) {
    const sketch =
      deps.previewSketch && deps.previewSketch.id === rawSketch.id ? deps.previewSketch : rawSketch;
    const part = buildDimensionLeadersAndLabels({
      sketch,
      units: deps.doc.units,
      toolSnapshot: deps.toolSnapshot,
      editContext: deps.editContext,
      camera: deps.camera,
      viewport: deps.viewport,
      planeFrame: planeFrameForSketch(deps.doc, sketch),
      blockedIds: deps.blockedIds,
    });
    leaders.push(...part.leaders);
    staticDimensions.push(...part.staticDimensions);
  }
  return { leaders, staticDimensions };
}

/** Overlay badges, dimension leaders/labels, and constraint icons for the viewport. */
export function buildViewportOverlaysAndLeaders(deps: {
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
  readonly showSketchDimensions: boolean;
  readonly auxPickActive?: boolean | undefined;
  readonly blockedIds?: ReadonlySet<NodeId> | undefined;
}) {
  const activePlaneFrame = deps.activeSketch
    ? planeFrameForSketch(deps.doc, deps.activeSketch)
    : XY_PLANE_FRAME;
  const overlays = buildOverlayItems({
    sketch: deps.activeSketch,
    analysis: deps.analysis,
    toolSnapshot: deps.toolSnapshot,
    idleNode: deps.idleNode,
    activeSnap: deps.activeSnap,
    camera: deps.camera,
    viewport: deps.viewport,
    planeFrame: activePlaneFrame,
  });
  const dimRender = buildDocumentDimensionOverlays({
    doc: deps.doc,
    camera: deps.camera,
    viewport: deps.viewport,
    toolSnapshot: deps.toolSnapshot,
    editContext: deps.editContext,
    showSketchDimensions: deps.showSketchDimensions,
    previewSketch: deps.activeSketch,
    blockedIds: deps.blockedIds,
  });
  const constraintIcons = buildConstraintIconOverlays({
    sketch: deps.activeSketch,
    visible: deps.constraintIconsVisible,
    selectedConstraintId: deps.selectedConstraintId,
    camera: deps.camera,
    viewport: deps.viewport,
    planeFrame: activePlaneFrame,
    interactive: constraintGlyphsInteractive(deps.toolSnapshot.activeToolId, deps.auxPickActive),
    blockedIds: deps.blockedIds,
  });
  return { overlays, dimRender, constraintIcons };
}
