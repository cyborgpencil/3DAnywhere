import {
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  defaultUnitSettings,
  findBasePlaneId,
  setActiveSketchCommand,
  type SketchNode,
  type SnapResult,
  type ToolManagerSnapshot,
} from '@3da/core';
import { computeDimensionGeometry, detectSketchProfiles } from '@3da/sketch';
import { DEFAULT_BASE_PX_PER_MM, sketchToScreen, type ViewportRect } from '@3da/ui';
import { describe, expect, it } from 'vitest';
import { CONSTRAIN_TOOL_ID } from '../../features/3d-view/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { POLYGON_TOOL_ID } from '../../features/sketch/src/polygon/manifest';
import {
  ARC_TOOL_ID,
  CIRCLE_TOOL_ID,
  LINE_TOOL_ID,
  NODE_TOOL_ID,
  RECT_TOOL_ID,
} from '../../features/sketch/src/index';
import {
  XY_PLANE_FRAME,
  cameraForNamedView,
  planeFrameFromNode,
  type PlaneFrame,
} from '../../features/view-cube/src/index';
import { createOverlayProjector } from './overlayProjector';
import { constraintGlyphsInteractive } from './sketchDimDocumentOverlays';
import {
  buildConstraintIconOverlays,
  buildDimensionLeadersAndLabels,
  type DimensionOverlayEditContext,
} from './sketchDimOverlayBuilders';
import { buildAppliedGeometry, buildOverlayItems } from './sketchOverlayBuilders';
import { projectSketchToCanvas } from './sketchProjection';
import { buildSketchViewportModel } from './sketchViewModel';

const VIEWPORT: ViewportRect = { width: 752, height: 835 };

function topCamForDrag() {
  return createDefaultCamera();
}

const XZ_FRAME: PlaneFrame = planeFrameFromNode({
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 1, z: 0 },
  xAxis: { x: 1, y: 0, z: 0 },
});

const YZ_FRAME: PlaneFrame = planeFrameFromNode({
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 1, y: 0, z: 0 },
  xAxis: { x: 0, y: 1, z: 0 },
});

const EMPTY_TOOLS: ToolManagerSnapshot = {
  activeToolId: null,
  activeToolLabel: null,
  canLeave: 'ok',
  preview: null,
  paramValues: {},
};

const EMPTY_EDIT: DimensionOverlayEditContext = {
  editingDimId: null,
  editingDraftValue: null,
  editingIsOverConstrained: false,
};

const EMPTY_IDLE: IdleNodeSnapshot = {
  selectedPointId: null,
  hoveredPointId: null,
  hoveredProfileId: null,
  dragState: null,
  lastOutcome: null,
  pendingBlockedFix: null,
};

function sampleMixedSketch(offsetX = 0): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities: {
      p0: { id: 'p0', kind: 'point', xMm: offsetX, yMm: 0, construction: false },
      p1: { id: 'p1', kind: 'point', xMm: offsetX + 30, yMm: 0, construction: false },
      p2: { id: 'p2', kind: 'point', xMm: offsetX, yMm: 20, construction: false },
      l0: { id: 'l0', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
      l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p0', construction: false },
      p3: { id: 'p3', kind: 'point', xMm: offsetX + 40, yMm: 0, construction: false },
      p4: { id: 'p4', kind: 'point', xMm: offsetX + 60, yMm: 0, construction: false },
      l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
    },
    dimensions: {
      d0: {
        id: 'd0',
        kind: 'length',
        entityIds: ['l0'],
        value: 30,
        locked: true,
        reference: false,
        labelOffsetMm: { x: offsetX + 15, y: -8 },
      },
    },
    constraints: {
      c0: { id: 'c0', kind: 'horizontal', entityIds: ['l0'] },
    },
  };
}

function assertDistWithin(
  actual: { readonly x: number; readonly y: number },
  expected: { readonly x: number; readonly y: number },
  maxPx: number,
): void {
  expect(Math.hypot(actual.x - expected.x, actual.y - expected.y)).toBeLessThanOrEqual(maxPx);
}

function verifyOverlayProjector(): void {
  const pannedCam = {
    ...createDefaultCamera(),
    position: { x: 12.5, y: -7.25, z: 200 },
    target: { x: 12.5, y: -7.25, z: 0 },
    zoom: 1.75,
  };
  const orthoXy = createOverlayProjector({
    camera: pannedCam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  for (const pt of [
    { x: 0, y: 0 },
    { x: 30, y: 20 },
    { x: -18.5, y: 42.25 },
  ]) {
    const expected = sketchToScreen(pt, pannedCam, VIEWPORT, DEFAULT_BASE_PX_PER_MM);
    expect(orthoXy.toScreen(pt)).toEqual(expected);
    expect(orthoXy.projectAnchor(pt)).toEqual(expected);
    expect(orthoXy.isOnScreen(pt)).toBe(true);
  }

  const pt = { x: 25, y: 15 };
  for (const view of ['iso-ne', 'iso-se'] as const) {
    for (const proj of ['orthographic', 'perspective'] as const) {
      const cam = cameraForNamedView(view, { x: 0, y: 0, z: 0 }, 200, proj, 1.2);
      for (const planeFrame of [XY_PLANE_FRAME, XZ_FRAME, YZ_FRAME]) {
        const projector = createOverlayProjector({ camera: cam, viewport: VIEWPORT, planeFrame });
        const expected = projectSketchToCanvas(pt, VIEWPORT, cam, planeFrame);
        assertDistWithin(projector.toScreen(pt), expected, 0.5);
        const anchor = projector.projectAnchor(pt);
        expect(anchor).not.toBeNull();
        if (anchor) assertDistWithin(anchor, expected, 0.5);
        const frozen = sketchToScreen(pt, cam, VIEWPORT, DEFAULT_BASE_PX_PER_MM);
        expect(
          Math.hypot(projector.toScreen(pt).x - frozen.x, projector.toScreen(pt).y - frozen.y),
        ).toBeGreaterThan(2);
      }
    }
  }

  // Behind camera on XZ plane (world = (0, 0, 400) while cam is at (0, -120, 50) looking at origin).
  const behindPersp = {
    ...createDefaultCamera(),
    position: { x: 0, y: -120, z: 50 },
    target: { x: 0, y: 0, z: 0 },
    up: { x: 0, y: 0, z: 1 },
    projection: 'perspective' as const,
  };
  const pPersp = createOverlayProjector({
    camera: behindPersp,
    viewport: VIEWPORT,
    planeFrame: XZ_FRAME,
  });
  expect(pPersp.isInFrontOfCamera({ x: 0, y: -400 })).toBe(false);
  expect(pPersp.isOnScreen({ x: 0, y: -400 })).toBe(false);
  expect(pPersp.projectAnchor({ x: 0, y: -400 })).toBeNull();

  // Orthographic cameras use symmetric near = -far, so negative-depth anchors are in front of the
  // frustum (only clipped by viewport bounds, matching syncThreeCamera).
  const pOrtho = createOverlayProjector({
    camera: { ...behindPersp, projection: 'orthographic' as const },
    viewport: VIEWPORT,
    planeFrame: XZ_FRAME,
  });
  expect(pOrtho.isInFrontOfCamera({ x: 0, y: -400 })).toBe(true);
  expect(pOrtho.isOnScreen({ x: 0, y: -400 })).toBe(false);
  expect(pOrtho.projectAnchor({ x: 0, y: -400 })).toBeNull();

  const defaultProj = createOverlayProjector({
    camera: createDefaultCamera(),
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  for (const offCanvas of [
    { x: 500, y: 0 },
    { x: -500, y: 0 },
    { x: 0, y: 500 },
    { x: 0, y: -500 },
  ]) {
    expect(defaultProj.isOnScreen(offCanvas)).toBe(false);
    expect(defaultProj.projectAnchor(offCanvas)).toBeNull();
  }

  const wide: ViewportRect = { width: 1280, height: 720 };
  const isoPersp = cameraForNamedView('iso-se', { x: 0, y: 0, z: 0 }, 200, 'perspective', 1);
  const pWide = createOverlayProjector({
    camera: isoPersp,
    viewport: wide,
    planeFrame: XY_PLANE_FRAME,
  });
  expect(pWide.projectAnchor({ x: 20, y: 10 })).toEqual(
    projectSketchToCanvas({ x: 20, y: 10 }, wide, isoPersp, XY_PLANE_FRAME),
  );
}

function verifyBuildersInIsoAndFastPath(): void {
  const sketch = sampleMixedSketch();
  const analysis = detectSketchProfiles(sketch);
  const snap: SnapResult = {
    kind: 'point',
    positionMm: { x: 30, y: 0 },
    targetId: 'p1',
    label: 'Snap · node',
    closesLoop: false,
  };
  const toolsWithLive: ToolManagerSnapshot = {
    activeToolId: 'sketch.rect',
    activeToolLabel: 'Rect',
    canLeave: 'ok',
    paramValues: {},
    preview: {
      segments: [],
      points: [],
      snap,
      dimensions: [
        {
          label: 'W',
          value: '30.00',
          unit: 'mm',
          locked: false,
          positionMm: { x: 15, y: 0 },
        },
      ],
    },
  };

  for (const proj of ['orthographic', 'perspective'] as const) {
    const isoCam = cameraForNamedView('iso-se', { x: 0, y: 0, z: 0 }, 200, proj, 1);
    for (const frame of [XY_PLANE_FRAME, XZ_FRAME]) {
      const applied = buildAppliedGeometry(
        sketch,
        analysis,
        EMPTY_IDLE,
        isoCam,
        VIEWPORT,
        new Set(),
        frame,
      );
      expect(applied.openEndBadges).toHaveLength(2);
      const badge0 = applied.openEndBadges[0];
      const pt = badge0 ? sketch.entities[badge0.id] : undefined;
      if (badge0 && pt?.kind === 'point') {
        assertDistWithin(
          badge0.posPx,
          projectSketchToCanvas({ x: pt.xMm, y: pt.yMm }, VIEWPORT, isoCam, frame),
          0.5,
        );
      }

      const overlays = buildOverlayItems({
        sketch,
        analysis,
        toolSnapshot: toolsWithLive,
        idleNode: { ...EMPTY_IDLE, selectedPointId: 'p1' },
        activeSnap: snap,
        camera: isoCam,
        viewport: VIEWPORT,
        planeFrame: frame,
      });
      expect(overlays.profileTags).toHaveLength(1);
      const centroid = analysis.profiles[0]?.centroidMm;
      if (overlays.profileTags[0] && centroid) {
        assertDistWithin(
          overlays.profileTags[0].posPx,
          projectSketchToCanvas(centroid, VIEWPORT, isoCam, frame),
          0.5,
        );
      }
      const expectedSel = projectSketchToCanvas({ x: 30, y: 0 }, VIEWPORT, isoCam, frame);
      expect(overlays.selectedNodePosPx).not.toBeNull();
      if (overlays.selectedNodePosPx)
        assertDistWithin(overlays.selectedNodePosPx, expectedSel, 0.5);
      expect(overlays.liveFields).toHaveLength(1);
      const expectedFieldBase = projectSketchToCanvas({ x: 15, y: 0 }, VIEWPORT, isoCam, frame);
      if (overlays.liveFields[0]) {
        assertDistWithin(
          overlays.liveFields[0].posPx,
          { x: expectedFieldBase.x, y: expectedFieldBase.y + 24 },
          0.5,
        );
      }

      const dimRes = buildDimensionLeadersAndLabels({
        sketch,
        units: defaultUnitSettings(),
        toolSnapshot: EMPTY_TOOLS,
        editContext: EMPTY_EDIT,
        camera: isoCam,
        viewport: VIEWPORT,
        planeFrame: frame,
      });
      const dim = sketch.dimensions.d0;
      const geom = dim ? computeDimensionGeometry(sketch, dim) : null;
      expect(dimRes.staticDimensions).toHaveLength(1);
      if (dimRes.staticDimensions[0] && geom) {
        assertDistWithin(
          dimRes.staticDimensions[0].posPx,
          projectSketchToCanvas(geom.labelPosMm, VIEWPORT, isoCam, frame),
          0.5,
        );
      }

      const icons = buildConstraintIconOverlays({
        sketch,
        visible: true,
        selectedConstraintId: null,
        camera: isoCam,
        viewport: VIEWPORT,
        planeFrame: frame,
      });
      expect(icons).toHaveLength(1);
      const projectedAnchor = projectSketchToCanvas({ x: 15, y: 0 }, VIEWPORT, isoCam, frame);
      if (icons[0]) {
        assertDistWithin(icons[0].posPx, { x: projectedAnchor.x, y: projectedAnchor.y - 14 }, 0.5);
      }
    }
  }

  // Snap ring + loupe target in buildSketchViewportModel on iso camera.
  const store = createDocumentStore(
    createDocument({ displayUnit: defaultUnitSettings().displayUnit }),
  );
  const xyId = findBasePlaneId(store.getDocument(), 'XY') ?? '';
  store.dispatch(createSketchCommand({ id: 'sk-1', planeId: xyId }));
  const isoCam = cameraForNamedView('iso-se', { x: 0, y: 0, z: 0 }, 200, 'perspective', 1);
  const vm = buildSketchViewportModel({
    doc: store.getDocument(),
    camera: isoCam,
    viewport: VIEWPORT,
    gridSizeMm: 5,
    toolSnapshot: toolsWithLive,
    idleNode: {
      ...EMPTY_IDLE,
      dragState: {
        pointId: 'p0',
        currentMm: { x: 12, y: 8 },
        targetMm: { x: 12, y: 8 },
        solvedPositions: { p0: { x: 12, y: 8 }, p1: { x: 42, y: 8 } },
        snap,
        blocked: false,
        blockerIds: [],
      },
    },
    lastInputDevice: 'touch',
    constraintIconsVisible: true,
    selectedConstraintId: null,
    editContext: EMPTY_EDIT,
    showSketchDimensions: false,
  });
  expect(vm.scene.snap).not.toBeNull();
  if (vm.scene.snap) {
    assertDistWithin(
      vm.scene.snap.posPx,
      projectSketchToCanvas({ x: 30, y: 0 }, VIEWPORT, isoCam, XY_PLANE_FRAME),
      0.5,
    );
  }
  expect(vm.scene.loupeTargetPx).not.toBeNull();
  if (vm.scene.loupeTargetPx) {
    assertDistWithin(
      vm.scene.loupeTargetPx,
      projectSketchToCanvas({ x: 12, y: 8 }, VIEWPORT, isoCam, XY_PLANE_FRAME),
      0.5,
    );
  }
  const dragApplied = buildAppliedGeometry(
    sketch,
    analysis,
    {
      ...EMPTY_IDLE,
      dragState: {
        pointId: 'p0',
        currentMm: { x: 10, y: 5 },
        targetMm: { x: 10, y: 5 },
        solvedPositions: { p0: { x: 10, y: 5 }, p1: { x: 40, y: 5 } },
        snap,
        blocked: false,
        blockerIds: [],
      },
    },
    topCamForDrag(),
    VIEWPORT,
  );
  expect(dragApplied.appliedPoints.find((p) => p.id === 'p1')?.posPx).toEqual(
    sketchToScreen({ x: 40, y: 5 }, topCamForDrag(), VIEWPORT, DEFAULT_BASE_PX_PER_MM),
  );

  // Blocked drag & pending fix: orange bad style on blocker dim/constraint + dashed indicator + hint.
  const blockedDoc = createDocument({ displayUnit: defaultUnitSettings().displayUnit });
  const blockedPlaneId = findBasePlaneId(blockedDoc, 'XY') ?? '';
  const blockedStore = createDocumentStore(blockedDoc);
  blockedStore.dispatch(createSketchCommand({ id: 'sk-1', planeId: blockedPlaneId }));
  blockedStore.replaceDocument({
    ...blockedStore.getDocument(),
    nodes: { ...blockedStore.getDocument().nodes, 'sk-1': sketch },
    activeSketchId: 'sk-1',
  });
  const blockedVm = buildSketchViewportModel({
    doc: blockedStore.getDocument(),
    camera: topCamForDrag(),
    viewport: VIEWPORT,
    gridSizeMm: 5,
    toolSnapshot: EMPTY_TOOLS,
    idleNode: {
      ...EMPTY_IDLE,
      dragState: {
        pointId: 'p1',
        currentMm: { x: 30, y: 0 },
        targetMm: { x: 55, y: 10 },
        solvedPositions: { p0: { x: 0, y: 0 }, p1: { x: 30, y: 0 }, p2: { x: 0, y: 20 } },
        snap,
        blocked: true,
        blockerIds: ['d0', 'c0'],
      },
    },
    lastInputDevice: 'mouse',
    constraintIconsVisible: false,
    selectedConstraintId: null,
    editContext: EMPTY_EDIT,
    showSketchDimensions: true,
  });
  expect(blockedVm.hint).toBe('Blocked: 30.00 mm on Line 1 holds this node (+1 more)');
  expect(blockedVm.overlays.staticDimensions.find((d) => d.id === 'd0')?.style).toBe('bad');
  expect(blockedVm.overlays.constraintIcons.map((c) => ({ id: c.id, blocked: c.blocked }))).toEqual(
    [{ id: 'c0', blocked: true }],
  );
  expect(blockedVm.scene.appliedLines.find((l) => l.id === 'l0')?.blocked).toBe(true);
  expect(blockedVm.scene.appliedPoints.find((p) => p.id === 'p1')?.blocked).toBe(true);
  expect(blockedVm.scene.blockedDrag).toEqual({
    nodePosPx: sketchToScreen({ x: 30, y: 0 }, topCamForDrag(), VIEWPORT, DEFAULT_BASE_PX_PER_MM),
    targetPosPx: sketchToScreen(
      { x: 55, y: 10 },
      topCamForDrag(),
      VIEWPORT,
      DEFAULT_BASE_PX_PER_MM,
    ),
  });

  // Top · Ortho XY fast path remains pixel-identical to sketchToScreen.
  const topCam = topCamForDrag();
  const topOverlays = buildOverlayItems({
    sketch,
    analysis,
    toolSnapshot: EMPTY_TOOLS,
    idleNode: { ...EMPTY_IDLE, selectedPointId: 'p1' },
    activeSnap: null,
    camera: topCam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  expect(topOverlays.selectedNodePosPx).toEqual(
    sketchToScreen({ x: 30, y: 0 }, topCam, VIEWPORT, DEFAULT_BASE_PX_PER_MM),
  );
  const topIcons = buildConstraintIconOverlays({
    sketch,
    visible: true,
    selectedConstraintId: null,
    camera: topCam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  const expectedIcon = sketchToScreen({ x: 15, y: 0 }, topCam, VIEWPORT, DEFAULT_BASE_PX_PER_MM);
  expect(topIcons[0]?.posPx).toEqual({ x: expectedIcon.x, y: expectedIcon.y - 14 });
}

function verifyHiddenWhenClosedOrOffCanvas(): void {
  const sketch = sampleMixedSketch();
  const analysis = detectSketchProfiles(sketch);
  const cam = createDefaultCamera();

  const noSketch = buildOverlayItems({
    sketch: null,
    analysis,
    toolSnapshot: EMPTY_TOOLS,
    idleNode: EMPTY_IDLE,
    activeSnap: null,
    camera: cam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  expect(noSketch.profileTags).toHaveLength(0);
  expect(noSketch.liveFields).toHaveLength(0);
  expect(noSketch.selectedNodePosPx).toBeNull();
  expect(
    buildConstraintIconOverlays({
      sketch: null,
      visible: true,
      selectedConstraintId: null,
      camera: cam,
      viewport: VIEWPORT,
      planeFrame: XY_PLANE_FRAME,
    }),
  ).toHaveLength(0);

  const store = createDocumentStore(
    createDocument({ displayUnit: defaultUnitSettings().displayUnit }),
  );
  const xyId = findBasePlaneId(store.getDocument(), 'XY') ?? '';
  store.dispatch(createSketchCommand({ id: 'sk-open', planeId: xyId }));
  store.dispatch(setActiveSketchCommand(null));
  const vmClosed = buildSketchViewportModel({
    doc: store.getDocument(),
    camera: cam,
    viewport: VIEWPORT,
    gridSizeMm: 5,
    toolSnapshot: EMPTY_TOOLS,
    idleNode: EMPTY_IDLE,
    lastInputDevice: 'mouse',
    constraintIconsVisible: true,
    selectedConstraintId: null,
    editContext: EMPTY_EDIT,
    showSketchDimensions: true,
  });
  expect(vmClosed.overlays.constraintIcons).toHaveLength(0);
  expect(vmClosed.overlays.profileTags).toHaveLength(0);
  expect(vmClosed.overlays.openEndBadges).toHaveLength(0);

  const farSketch = sampleMixedSketch(1000);
  const farAnalysis = detectSketchProfiles(farSketch);
  const farApplied = buildAppliedGeometry(
    farSketch,
    farAnalysis,
    EMPTY_IDLE,
    cam,
    VIEWPORT,
    new Set(),
    XY_PLANE_FRAME,
  );
  const farOverlays = buildOverlayItems({
    sketch: farSketch,
    analysis: farAnalysis,
    toolSnapshot: EMPTY_TOOLS,
    idleNode: EMPTY_IDLE,
    activeSnap: null,
    camera: cam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  const farDims = buildDimensionLeadersAndLabels({
    sketch: farSketch,
    units: defaultUnitSettings(),
    toolSnapshot: EMPTY_TOOLS,
    editContext: EMPTY_EDIT,
    camera: cam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  const farIcons = buildConstraintIconOverlays({
    sketch: farSketch,
    visible: true,
    selectedConstraintId: null,
    camera: cam,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
  expect(farApplied.openEndBadges).toHaveLength(0);
  expect(farOverlays.profileTags).toHaveLength(0);
  expect(farDims.staticDimensions).toHaveLength(0);
  expect(farIcons).toHaveLength(0);
}

describe('constraintGlyphsInteractive and plane-aware overlay projection', () => {
  it('routes glyph interactivity and all 3D sketch overlays through createOverlayProjector', () => {
    expect(constraintGlyphsInteractive(null)).toBe(true);
    expect(constraintGlyphsInteractive(null, true)).toBe(false);
    expect(constraintGlyphsInteractive(CONSTRAIN_TOOL_ID, true)).toBe(false);
    expect(constraintGlyphsInteractive(CONSTRAIN_TOOL_ID)).toBe(true);
    for (const id of [
      DIMENSION_TOOL_ID,
      LINE_TOOL_ID,
      ARC_TOOL_ID,
      CIRCLE_TOOL_ID,
      RECT_TOOL_ID,
      NODE_TOOL_ID,
      POLYGON_TOOL_ID,
    ]) {
      expect(constraintGlyphsInteractive(id)).toBe(false);
    }

    verifyOverlayProjector();
    verifyBuildersInIsoAndFastPath();
    verifyHiddenWhenClosedOrOffCanvas();
  });
});
