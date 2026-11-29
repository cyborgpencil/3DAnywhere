import {
  createDefaultCamera,
  defaultUnitSettings,
  type SketchNode,
  type ToolManagerSnapshot,
} from '@3da/core';
import { sketchToScreen, DEFAULT_BASE_PX_PER_MM, type ViewportRect } from '@3da/ui';
import { describe, expect, it } from 'vitest';
import { XY_PLANE_FRAME } from '../../features/view-cube/src/index';
import {
  buildDimensionLeadersAndLabels,
  shouldShowSketchDimensions,
  type DimensionOverlayEditContext,
} from './sketchDimOverlayBuilders';
import { projectSketchToCanvas } from './sketchProjection';

const VIEWPORT: ViewportRect = { width: 752, height: 835 };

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

function lengthSketch(): SketchNode {
  return {
    id: 'sketch-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities: {
      p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
      p1: { id: 'p1', kind: 'point', xMm: 60, yMm: 0, construction: false },
      l0: {
        id: 'l0',
        kind: 'line',
        startPointId: 'p0',
        endPointId: 'p1',
        construction: false,
      },
    },
    dimensions: {
      d0: {
        id: 'd0',
        kind: 'length',
        entityIds: ['l0'],
        value: 60,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      },
    },
    constraints: {},
  };
}

function renderDims(camera = createDefaultCamera(), sketch: SketchNode | null = lengthSketch()) {
  return buildDimensionLeadersAndLabels({
    sketch,
    units: defaultUnitSettings(),
    toolSnapshot: EMPTY_TOOLS,
    editContext: EMPTY_EDIT,
    camera,
    viewport: VIEWPORT,
    planeFrame: XY_PLANE_FRAME,
  });
}

describe('shouldShowSketchDimensions', () => {
  it('shows dims while a sketch is being edited, even if the toggle is off', () => {
    expect(shouldShowSketchDimensions(true, false)).toBe(true);
    expect(shouldShowSketchDimensions(true, true)).toBe(true);
  });

  it('hides dims outside sketch editing unless the toggle is on', () => {
    expect(shouldShowSketchDimensions(false, false)).toBe(false);
    expect(shouldShowSketchDimensions(false, true)).toBe(true);
  });
});

describe('buildDimensionLeadersAndLabels projection', () => {
  it('projects leaders and labels through the 3D camera so they follow geometry', () => {
    const topCam = createDefaultCamera();
    const orbitCam = {
      ...topCam,
      position: { x: 140, y: 90, z: 160 },
    };
    const top = renderDims(topCam);
    const orbit = renderDims(orbitCam);
    expect(top.staticDimensions).toHaveLength(1);
    expect(orbit.staticDimensions).toHaveLength(1);
    expect(top.leaders).toHaveLength(1);
    const topLabel = top.staticDimensions[0];
    const orbitLabel = orbit.staticDimensions[0];
    if (!topLabel || !orbitLabel) {
      throw new Error('expected labels');
    }
    const frozen = sketchToScreen({ x: 30, y: 0 }, orbitCam, VIEWPORT, DEFAULT_BASE_PX_PER_MM);
    expect(orbitLabel.posPx).not.toEqual(topLabel.posPx);
    // 2D sketchToScreen ignores camera position, so a follow-through-camera
    // label must not land on that frozen screen point for the mid-line.
    expect(orbit.leaders[0] && 'lineStartPx' in orbit.leaders[0]).toBe(true);
    if (orbit.leaders[0] && orbit.leaders[0].kind === 'linear') {
      const expectedStart = projectSketchToCanvas(
        { x: 0, y: 0 },
        VIEWPORT,
        orbitCam,
        XY_PLANE_FRAME,
      );
      expect(orbit.leaders[0].ext1StartPx.x).toBeCloseTo(expectedStart.x, 5);
      expect(orbit.leaders[0].ext1StartPx.y).toBeCloseTo(expectedStart.y, 5);
      expect(orbit.leaders[0].lineStartPx).not.toEqual(frozen);
    }
  });

  it('matches 2D sketchToScreen in the default Top · Ortho view', () => {
    const cam = createDefaultCamera();
    const result = renderDims(cam);
    const leader = result.leaders[0];
    expect(leader?.kind).toBe('linear');
    if (leader?.kind === 'linear') {
      const expected = sketchToScreen({ x: 0, y: 0 }, cam, VIEWPORT, DEFAULT_BASE_PX_PER_MM);
      expect(leader.ext1StartPx).toEqual(expected);
    }
  });
});
