import {
  mmToDisplay,
  type CameraState,
  type NodeId,
  type ParamFieldState,
  type ParamSchema,
  type Point2D,
  type PreviewDimensionStyle,
  type PreviewOverConstraint,
  type SketchNode,
  type Tool,
  type ToolManagerSnapshot,
  type UnitSettings,
  type Vec2Mm,
} from '@3da/core';
import {
  CONSTRAINT_DEFINITIONS,
  computeConstraintIconPlacements,
  computeDimensionGeometry,
  formatDimensionDisplayValue,
  formatDimensionLabelText,
  type DimensionLeaderGeometry,
} from '@3da/sketch';
import {
  DEFAULT_BASE_PX_PER_MM,
  type ConstrainGridProps,
  type ConstraintIconOverlay,
  type DimensionStyleKind,
  type OverConstraintBannerProps,
  type PopupPickItem,
  type RenderDimensionLeader,
  type StaticDimensionOverlay,
  type ViewportRect,
} from '@3da/ui';
import type { PlaneFrame } from '../../features/view-cube/src/index';
import { createOverlayProjector, type OverlayProjector } from './overlayProjector';
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { MIRROR_TOOL_ID } from '../../features/sketch/src/mirror/manifest';
import { ELLIPSE_TOOL_ID } from '../../features/sketch/src/ellipse/manifest';
import { SPLINE_TOOL_ID } from '../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_ID } from '../../features/sketch/src/trim/manifest';

/** Dims are visible while editing a sketch; otherwise only when the user turns them on. */
export function shouldShowSketchDimensions(
  isEditingSketch: boolean,
  showSketchDimensions: boolean,
): boolean {
  return isEditingSketch || showSketchDimensions;
}

export function mapPreviewStyleToUi(style: PreviewDimensionStyle | undefined): DimensionStyleKind {
  switch (style) {
    case 'locked':
      return 'lock';
    case 'unlocked':
      return 'free';
    case 'reference':
      return 'ref';
    case 'editing':
      return 'on';
    case 'conflict':
      return 'bad';
    default:
      return 'live';
  }
}

function toRenderLeader(
  id: string,
  geom: DimensionLeaderGeometry,
  style: DimensionStyleKind,
  toScreen: (pt: Vec2Mm) => Point2D,
  pxPerMm: number,
): RenderDimensionLeader | null {
  if (geom.kind === 'linear') {
    return {
      id,
      kind: 'linear',
      style,
      ext1StartPx: toScreen(geom.ext1StartMm),
      ext1EndPx: toScreen(geom.ext1EndMm),
      ext2StartPx: toScreen(geom.ext2StartMm),
      ext2EndPx: toScreen(geom.ext2EndMm),
      lineStartPx: toScreen(geom.lineStartMm),
      lineEndPx: toScreen(geom.lineEndMm),
    };
  }
  if (geom.kind === 'diameter') {
    return {
      id,
      kind: 'diameter',
      style,
      rimAPx: toScreen(geom.rimAMm),
      rimBPx: toScreen(geom.rimBMm),
      leaderEndPx: toScreen(geom.leaderEndMm),
    };
  }
  if (geom.kind === 'radius') {
    return {
      id,
      kind: 'radius',
      style,
      centerPx: toScreen(geom.centerMm),
      rimPx: toScreen(geom.rimMm),
    };
  }
  if (geom.kind === 'arc-angle') {
    return {
      id,
      kind: 'arc-angle',
      style,
      centerPx: toScreen(geom.centerMm),
      ray1EndPx: toScreen(geom.ray1EndMm),
      ray2EndPx: toScreen(geom.ray2EndMm),
      arcStartPx: toScreen(geom.arcStartMm),
      arcEndPx: toScreen(geom.arcEndMm),
      arcRadiusPx: geom.arcRadiusMm * pxPerMm,
      sweepDeg: geom.sweepDeg,
      ccw: geom.ccw,
    };
  }
  return null;
}

export type DimensionOverlayEditContext = {
  readonly editingDimId: NodeId | null;
  readonly editingDraftValue: number | null;
  readonly editingIsOverConstrained: boolean;
};

function leaderAnchorInFront(geom: DimensionLeaderGeometry, projector: OverlayProjector): boolean {
  if (geom.kind === 'linear') {
    return (
      projector.isInFrontOfCamera(geom.ext1StartMm) &&
      projector.isInFrontOfCamera(geom.ext1EndMm) &&
      projector.isInFrontOfCamera(geom.ext2StartMm) &&
      projector.isInFrontOfCamera(geom.ext2EndMm)
    );
  }
  if (geom.kind === 'diameter') {
    return (
      projector.isInFrontOfCamera(geom.rimAMm) &&
      projector.isInFrontOfCamera(geom.rimBMm) &&
      projector.isInFrontOfCamera(geom.leaderEndMm)
    );
  }
  if (geom.kind === 'radius') {
    return projector.isInFrontOfCamera(geom.centerMm) && projector.isInFrontOfCamera(geom.rimMm);
  }
  if (geom.kind === 'arc-angle') {
    return (
      projector.isInFrontOfCamera(geom.centerMm) &&
      projector.isInFrontOfCamera(geom.ray1EndMm) &&
      projector.isInFrontOfCamera(geom.ray2EndMm)
    );
  }
  return projector.isInFrontOfCamera(geom.pointMm);
}

function appendPreviewLeaders(
  sketch: SketchNode,
  toolSnapshot: ToolManagerSnapshot,
  projector: OverlayProjector,
  pxPerMm: number,
  leaders: RenderDimensionLeader[],
): void {
  if (toolSnapshot.activeToolId !== DIMENSION_TOOL_ID || !toolSnapshot.preview) {
    return;
  }
  const entityIds = toolSnapshot.preview.highlightedEntityIds ?? [];
  for (const [idx, pDim] of (toolSnapshot.preview.dimensions ?? []).entries()) {
    if (!pDim.dimKind || entityIds.length === 0) {
      continue;
    }
    const geom = computeDimensionGeometry(sketch, {
      kind: pDim.dimKind,
      entityIds,
      labelOffsetMm: pDim.positionMm,
    });
    if (geom && leaderAnchorInFront(geom, projector)) {
      const leader = toRenderLeader(
        `ld-pv-${String(idx)}`,
        geom,
        mapPreviewStyleToUi(pDim.style),
        projector.toScreen,
        pxPerMm,
      );
      if (leader) {
        leaders.push(leader);
      }
    }
  }
}

function formatStaticDimensionText(
  sketch: SketchNode,
  dim: SketchNode['dimensions'][string],
  effectiveVal: number,
  units: UnitSettings,
): string {
  const hasRef = dim.entityIds.some((id) => sketch.entities[id]?.reference === true);
  if (dim.kind === 'distance' && hasRef) {
    const num = formatDimensionDisplayValue(dim.kind, effectiveVal, units);
    return dim.reference ? `(${num} ${units.displayUnit})` : `${num} ${units.displayUnit}`;
  }
  return formatDimensionLabelText(dim.kind, effectiveVal, units, dim.reference);
}

/** Builds SVG dimension leaders and HTML dimension labels for applied dims and Dimension preview. */
export function buildDimensionLeadersAndLabels(deps: {
  readonly sketch: SketchNode | null;
  readonly units: UnitSettings;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly editContext: DimensionOverlayEditContext;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly planeFrame?: PlaneFrame | undefined;
  readonly blockedIds?: ReadonlySet<NodeId> | undefined;
}): {
  readonly leaders: readonly RenderDimensionLeader[];
  readonly staticDimensions: readonly StaticDimensionOverlay[];
} {
  const leaders: RenderDimensionLeader[] = [];
  const staticDimensions: StaticDimensionOverlay[] = [];
  if (!deps.sketch) {
    return { leaders, staticDimensions };
  }
  const projector = createOverlayProjector({
    camera: deps.camera,
    viewport: deps.viewport,
    planeFrame: deps.planeFrame,
  });
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * deps.camera.zoom;
  const hasActiveDimPick =
    deps.toolSnapshot.activeToolId === DIMENSION_TOOL_ID &&
    (deps.toolSnapshot.preview?.highlightedEntityIds?.length ?? 0) > 0;
  const interactive =
    deps.toolSnapshot.activeToolId === null ||
    (deps.toolSnapshot.activeToolId === DIMENSION_TOOL_ID && !hasActiveDimPick);

  for (const dim of Object.values(deps.sketch.dimensions)) {
    const geom = computeDimensionGeometry(deps.sketch, dim);
    const isEditing = deps.editContext.editingDimId === dim.id;
    const isBlocked = Boolean(deps.blockedIds?.has(dim.id));
    const style: DimensionStyleKind =
      isBlocked || (isEditing && deps.editContext.editingIsOverConstrained)
        ? 'bad'
        : isEditing
          ? 'on'
          : dim.reference
            ? 'ref'
            : dim.locked
              ? 'lock'
              : 'free';
    if (geom && leaderAnchorInFront(geom, projector)) {
      const leader = toRenderLeader(`ld-${dim.id}`, geom, style, projector.toScreen, pxPerMm);
      if (leader) {
        leaders.push(leader);
      }
    }
    const effectiveVal =
      isEditing && deps.editContext.editingDraftValue !== null
        ? deps.editContext.editingDraftValue
        : dim.value;
    const labelPosMm = geom ? geom.labelPosMm : dim.labelOffsetMm;
    const posPx = projector.projectAnchor(labelPosMm);
    if (posPx) {
      staticDimensions.push({
        id: dim.id,
        text: formatStaticDimensionText(deps.sketch, dim, effectiveVal, deps.units),
        posPx,
        anchorMm: labelPosMm,
        locked: dim.locked,
        reference: dim.reference,
        style,
        interactive,
        isEditing,
      });
    }
  }

  appendPreviewLeaders(deps.sketch, deps.toolSnapshot, projector, pxPerMm, leaders);
  return { leaders, staticDimensions };
}

/** Builds screen-space constraint icon overlays when constraint icons are visible (or blocking). */
export function buildConstraintIconOverlays(deps: {
  readonly sketch: SketchNode | null;
  readonly visible: boolean;
  readonly selectedConstraintId: NodeId | null;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly planeFrame?: PlaneFrame | undefined;
  readonly interactive?: boolean | undefined;
  readonly blockedIds?: ReadonlySet<NodeId> | undefined;
}): readonly ConstraintIconOverlay[] {
  if (!deps.sketch) {
    return [];
  }
  const hasBlocked = Boolean(deps.blockedIds && deps.blockedIds.size > 0);
  if (!deps.visible && !hasBlocked) {
    return [];
  }
  const projector = createOverlayProjector({
    camera: deps.camera,
    viewport: deps.viewport,
    planeFrame: deps.planeFrame,
  });
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * deps.camera.zoom;
  const interactive = deps.interactive !== false;
  const icons: ConstraintIconOverlay[] = [];
  for (const item of computeConstraintIconPlacements(deps.sketch, pxPerMm)) {
    const blocked = Boolean(deps.blockedIds?.has(item.id));
    if (!deps.visible && !blocked) {
      continue;
    }
    const basePx = projector.projectAnchor(item.anchorMm);
    if (!basePx) {
      continue;
    }
    icons.push({
      id: item.id,
      kind: item.kind,
      glyph: item.glyph,
      description: item.description,
      posPx: { x: basePx.x + item.offsetPx.x, y: basePx.y + item.offsetPx.y },
      anchorMm: item.anchorMm,
      offsetPx: item.offsetPx,
      selected: item.id === deps.selectedConstraintId,
      interactive,
      blocked,
    });
  }
  return icons;
}

/** Converts length param values from internal mm to displayUnit for ToolPopup rendering. */
export function convertParamValuesForDisplay(
  params: ParamSchema,
  paramValues: Readonly<Record<string, ParamFieldState>>,
  units: UnitSettings,
): Readonly<Record<string, ParamFieldState>> {
  if (units.displayUnit === 'mm') {
    return paramValues;
  }
  const next: Record<string, ParamFieldState> = { ...paramValues };
  for (const param of params) {
    if (param.kind !== 'length') {
      continue;
    }
    const field = paramValues[param.key];
    if (field && typeof field.value === 'number') {
      next[param.key] = { ...field, value: mmToDisplay(field.value, units.displayUnit) };
    }
  }
  return next;
}

/** Over-constraint banner (DESIGN.md §8): explains the conflict; ✓ Apply stays greyed, ✗ Cancel drops it. */
function buildOverConstraintBanner(
  over: PreviewOverConstraint | undefined,
): OverConstraintBannerProps | undefined {
  return over ? { message: over.message } : undefined;
}

function buildDimensionPanelExtras(activeTool: Tool, toolSnapshot: ToolManagerSnapshot) {
  const pv = toolSnapshot.paramValues;
  const mode = typeof pv.mode?.value === 'string' ? pv.mode.value : 'none';
  const arcShow = typeof pv.arcShow?.value === 'string' ? pv.arcShow.value : 'both';
  const dimType = typeof pv.dimType?.value === 'string' ? pv.dimType.value : 'driving';
  const pick1 = typeof pv.pick1?.value === 'string' ? pv.pick1.value : '—';
  const pick2 = typeof pv.pick2?.value === 'string' ? pv.pick2.value : '—';
  const isRefTarget = pv.isReferenceTarget?.value === 'true';
  const fromPick = typeof pv.fromPick?.value === 'string' ? pv.fromPick.value : '—';
  const toPick = typeof pv.toPick?.value === 'string' ? pv.toPick.value : '—';

  const visibleKeys = new Set<string>(['precision', 'dimType']);
  if (mode === 'arc') {
    visibleKeys.add('arcShow');
    if (arcShow === 'both' || arcShow === 'radius') visibleKeys.add('radius');
    if (arcShow === 'both' || arcShow === 'angle') visibleKeys.add('sweep');
  } else {
    visibleKeys.add('value');
  }
  const params = isRefTarget
    ? activeTool.params
        .filter((p) => p.key === 'value' || p.key === 'dimType')
        .map((p) => ({ ...p, label: p.key === 'value' ? 'Distance' : 'Kind' }))
    : activeTool.params.filter((p) => visibleKeys.has(p.key));
  const picks: PopupPickItem[] = isRefTarget
    ? [
        { label: 'From', value: fromPick },
        { label: 'To', value: toPick },
      ]
    : pick2 !== '—' || pick1.startsWith('Node ')
      ? [
          { label: 'Pick 1', value: pick1 },
          { label: 'Pick 2', value: pick2 },
        ]
      : [{ label: 'Pick 1', value: pick1 }];
  const readOnlyFieldKeys =
    dimType === 'reference' ? new Set<string>(['value', 'radius', 'sweep']) : undefined;
  const title =
    pick1 !== '—' && pick2 === '—'
      ? `Dimension · ${pick1}`
      : pick1 !== '—' && pick2 !== '—'
        ? `Dimension · ${pick1} → ${pick2}`
        : 'Dimension';

  return {
    title,
    params,
    picks,
    readOnlyFieldKeys,
    overConstraint: buildOverConstraintBanner(toolSnapshot.preview?.overConstraint),
  };
}

function buildConstrainPanelExtras(
  toolSnapshot: ToolManagerSnapshot,
  onSelectConstraintKind?: (kind: string) => void,
) {
  const pv = toolSnapshot.paramValues;
  const pick1 = typeof pv.pick1?.value === 'string' ? pv.pick1.value : '—';
  const pick2 = typeof pv.pick2?.value === 'string' ? pv.pick2.value : '—';
  const pick3 = typeof pv.pick3?.value === 'string' ? pv.pick3.value : '—';
  const pickSummary = typeof pv.pickSummary?.value === 'string' ? pv.pickSummary.value : '';
  const selectedKind = typeof pv.constraintKind?.value === 'string' ? pv.constraintKind.value : '';
  const applicableRaw =
    typeof pv.applicableKinds?.value === 'string' ? pv.applicableKinds.value : '';
  const applicableSet = new Set(applicableRaw.split(',').filter(Boolean));

  const picks: PopupPickItem[] = [
    { label: 'Pick 1', value: pick1 },
    { label: 'Pick 2', value: pick2 },
  ];
  if (pick3 !== '—') {
    picks.push({ label: 'Pick 3', value: pick3 });
  }
  const constrainGrid: ConstrainGridProps = {
    items: CONSTRAINT_DEFINITIONS.map((def) => ({
      kind: def.kind,
      label: def.label,
      glyph: def.glyph,
      applicable: applicableSet.has(def.kind),
      selected: selectedKind === def.kind,
    })),
    onSelect: (kind) => {
      onSelectConstraintKind?.(kind);
    },
  };
  return {
    title: pickSummary ? `Constrain · ${pickSummary}` : 'Constrain',
    params: [] as ParamSchema,
    picks,
    constrainGrid,
    overConstraint: buildOverConstraintBanner(toolSnapshot.preview?.overConstraint),
  };
}

function buildMirrorPanelExtras(activeTool: Tool, toolSnapshot: ToolManagerSnapshot) {
  const pv = toolSnapshot.paramValues;
  const mirrorLineLabel =
    typeof pv.mirrorLineLabel?.value === 'string' ? pv.mirrorLineLabel.value : '—';
  const selectedSummary =
    typeof pv.selectedSummary?.value === 'string' ? pv.selectedSummary.value : '—';
  const keepOriginal = pv.keepOriginal?.value;
  const axisKind = pv.axisKind?.value;
  const hideSymmetric = keepOriginal === 'no' || axisKind === 'x' || axisKind === 'y';
  const params = hideSymmetric
    ? activeTool.params.filter((p) => p.key !== 'keepSymmetric')
    : activeTool.params;
  const picks: PopupPickItem[] = [
    { label: 'Mirror line', value: mirrorLineLabel },
    { label: 'Selected', value: selectedSummary },
  ];
  return { title: 'Mirror', params, picks };
}

function buildTrimPanelExtras(activeTool: Tool) {
  return { title: 'Trim', params: activeTool.params };
}

function buildSplinePanelExtras(activeTool: Tool) {
  return { title: 'Spline', params: activeTool.params };
}

function buildEllipsePanelExtras(activeTool: Tool) {
  return { title: 'Ellipse', params: activeTool.params };
}

/** Computes Step 2 popup customizations (Dimension picks/over-constraint, Constrain 11-type grid). */
export function buildStep2ToolPanelOverrides(deps: {
  readonly activeTool: Tool;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly onSelectConstraintKind?: ((kind: string) => void) | undefined;
}): {
  readonly title?: string | undefined;
  readonly params?: ParamSchema | undefined;
  readonly picks?: readonly PopupPickItem[] | undefined;
  readonly constrainGrid?: ConstrainGridProps | undefined;
  readonly overConstraint?: OverConstraintBannerProps | undefined;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
} {
  if (deps.activeTool.id === DIMENSION_TOOL_ID) {
    return buildDimensionPanelExtras(deps.activeTool, deps.toolSnapshot);
  }
  if (deps.activeTool.id === CONSTRAIN_TOOL_ID) {
    return buildConstrainPanelExtras(deps.toolSnapshot, deps.onSelectConstraintKind);
  }
  if (deps.activeTool.id === MIRROR_TOOL_ID) {
    return buildMirrorPanelExtras(deps.activeTool, deps.toolSnapshot);
  }
  if (deps.activeTool.id === TRIM_TOOL_ID) {
    return buildTrimPanelExtras(deps.activeTool);
  }
  if (deps.activeTool.id === SPLINE_TOOL_ID) {
    return buildSplinePanelExtras(deps.activeTool);
  }
  if (deps.activeTool.id === ELLIPSE_TOOL_ID) {
    return buildEllipsePanelExtras(deps.activeTool);
  }
  return {};
}
