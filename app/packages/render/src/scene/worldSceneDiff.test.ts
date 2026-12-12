import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState } from '@3da/core';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import { createDisplayScene, createIdentityMat4, writeTranslationMat4 } from './displayScene';
import { planWorldSceneUpdate, type WorldSceneInput } from './worldSceneDiff';
import type { WorldSolidMesh } from './worldSolids';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const camera: CameraState = {
  position: v(100, -100, 100),
  target: v(0, 0, 0),
  up: v(0, 0, 1),
  projection: 'orthographic',
  zoom: 1,
};
const solid: WorldSolidMesh = {
  handleId: 'h1',
  featureId: 'f1',
  mesh: {
    positionsMm: new Float32Array(9),
    normals: new Float32Array(9),
    indices: new Uint32Array([0, 1, 2]),
    triangleCount: 1,
  },
};
const base: WorldSceneInput = {
  camera,
  viewport: { width: 800, height: 600 },
  frame: { origin: v(0, 0, 0), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) },
  gridSizeMm: 5,
  lines: [{ start: v(0, 0, 0), end: v(10, 0, 0) }],
  polylines: [{ points: [v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)], closed: true }],
  points: [{ position: v(0, 0, 0) }],
  solids: [solid],
  selectedSolids: [],
  hoveredSolids: [],
  moveGizmo: null,
};
const gizmo: MoveGizmoRenderState = {
  pivotMm: v(0, 0, 0),
  deltaMm: v(0, 0, 0),
  movingHandleIds: ['h1'],
  hoveredHandle: null,
  activeHandle: null,
  snapStepMm: null,
};

describe('planWorldSceneUpdate', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('builds every layer and draws on the first update', () => {
    const plan = planWorldSceneUpdate(null, base);
    expect(plan.rebuild).toEqual([
      'grid',
      'images',
      'points',
      'sketch',
      'solids',
      'marks',
      'overlay',
    ]);
    expect(plan.redraw).toBe(true);
  });

  it('does nothing for a new props object with equal content (no redraw)', () => {
    const copy: WorldSceneInput = {
      ...base,
      camera: { ...camera, position: { ...camera.position } },
      viewport: { ...base.viewport },
      lines: base.lines.map((l) => ({ start: { ...l.start }, end: { ...l.end } })),
      polylines: base.polylines.map((p) => ({ ...p, points: [...p.points] })),
      points: [...base.points],
      solids: [{ ...solid }],
      selectedSolids: [],
      hoveredSolids: [],
    };
    expect(planWorldSceneUpdate(base, copy)).toEqual({
      rebuild: [],
      cameraChanged: false,
      viewportChanged: false,
      redraw: false,
    });
  });

  it('redraws on a camera change without rebuilding any layer', () => {
    const plan = planWorldSceneUpdate(base, { ...base, camera: { ...camera, zoom: 2 } });
    expect(plan.rebuild).toEqual([]);
    expect(plan.cameraChanged).toBe(true);
    expect(plan.redraw).toBe(true);
  });

  it('redraws on a resize without rebuilding', () => {
    const plan = planWorldSceneUpdate(base, { ...base, viewport: { width: 900, height: 600 } });
    expect(plan).toMatchObject({ rebuild: [], viewportChanged: true, redraw: true });
  });

  it('rebuilds only the layer whose inputs changed', () => {
    expect(planWorldSceneUpdate(base, { ...base, gridSizeMm: 10 }).rebuild).toEqual(['grid']);
    expect(planWorldSceneUpdate(base, { ...base, showGrid: false }).rebuild).toEqual(['grid']);
    expect(
      planWorldSceneUpdate(base, { ...base, lines: [{ start: v(0, 0, 0), end: v(11, 0, 0) }] })
        .rebuild,
    ).toEqual(['sketch']);
    expect(
      planWorldSceneUpdate(base, { ...base, hoveredSolids: [{ kind: 'body', handleId: 'h1' }] })
        .rebuild,
    ).toEqual(['solids', 'marks']);
    expect(
      planWorldSceneUpdate(base, { ...base, solids: [{ ...solid, mesh: { ...solid.mesh } }] })
        .rebuild,
    ).toEqual(['solids', 'marks']);
    expect(planWorldSceneUpdate(base, { ...base, selectMode: 'vertex' }).rebuild).toEqual([
      'marks',
    ]);
    expect(planWorldSceneUpdate(base, { ...base, xray: true }).rebuild).toEqual([
      'solids',
      'marks',
    ]);
    expect(
      planWorldSceneUpdate(
        { ...base, hoveredSolids: [{ kind: 'vertex', handleId: 'h1', vertexId: 1 }] },
        { ...base, hoveredSolids: [{ kind: 'vertex', handleId: 'h1', vertexId: 2 }] },
      ).rebuild,
    ).toEqual(['solids', 'marks']);
  });

  it('rebuilds only the screen-sized Move overlay when the gizmo or camera moves (solids stay stationary)', () => {
    const withGizmo = { ...base, moveGizmo: gizmo };
    expect(planWorldSceneUpdate(base, withGizmo).rebuild).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withGizmo, { ...withGizmo, camera: { ...camera, zoom: 3 } }).rebuild,
    ).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withGizmo, {
        ...withGizmo,
        moveGizmo: { ...gizmo, hoveredHandle: 'axis-x' },
      }).rebuild,
    ).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withGizmo, {
        ...withGizmo,
        moveGizmo: { ...gizmo, deltaMm: v(5, 0, 0) },
      }).rebuild,
    ).toEqual(['overlay']);
    expect(planWorldSceneUpdate(withGizmo, { ...withGizmo, moveGizmo: { ...gizmo } }).redraw).toBe(
      false,
    );
  });

  it('rebuilds overlay when toolPreview offsetMm or previewPlanes change, not on camera moves', () => {
    const addSpec = { tone: 'add' as const, meshes: [solid.mesh] };
    expect(planWorldSceneUpdate(base, { ...base, toolPreview: addSpec }).rebuild).toEqual([
      'overlay',
    ]);
    const withPreview = { ...base, toolPreview: addSpec };
    expect(
      planWorldSceneUpdate(withPreview, { ...withPreview, camera: { ...camera, zoom: 2 } }),
    ).toEqual({ rebuild: [], cameraChanged: true, viewportChanged: false, redraw: true });
    expect(
      planWorldSceneUpdate(withPreview, {
        ...withPreview,
        toolPreview: { ...addSpec, offsetMm: v(10, 0, 0) },
      }).rebuild,
    ).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withPreview, {
        ...withPreview,
        toolPreview: { ...addSpec, tone: 'remove' },
      }).rebuild,
    ).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withPreview, { ...withPreview, toolPreview: null }).rebuild,
    ).toEqual(['overlay']);

    const planePreview = {
      frame: { origin: v(0, 0, 10), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) },
      ghost: false,
    };
    const withPlane = { ...base, previewPlanes: [planePreview] };
    expect(planWorldSceneUpdate(base, withPlane).rebuild).toEqual(['overlay']);
    expect(
      planWorldSceneUpdate(withPlane, { ...withPlane, camera: { ...camera, zoom: 2 } }).rebuild,
    ).toEqual([]);
  });

  it('rebuilds the sketch layer when a line turns into a ghost, and solids when a body does', () => {
    const line = base.lines[0] as (typeof base.lines)[number];
    expect(
      planWorldSceneUpdate(base, { ...base, lines: [{ ...line, ghost: true }] }).rebuild,
    ).toEqual(['sketch']);
    expect(
      planWorldSceneUpdate(base, { ...base, solids: [{ ...solid, ghost: true }] }).rebuild,
    ).toContain('solids');
  });

  it('rebuilds solids when body style changes and skips rebuild when meshVersion matches', () => {
    expect(
      planWorldSceneUpdate(base, {
        ...base,
        solids: [
          {
            ...solid,
            style: { colorHex: '#D94B4B', preset: 'pla-red', roughness: 0.4, metalness: 0 },
          },
        ],
      }).rebuild,
    ).toContain('solids');
    const v1: WorldSolidMesh = {
      ...solid,
      mesh: { ...solid.mesh, meshVersion: 'h1:standard:0.15' },
    };
    const withV1 = { ...base, solids: [v1] };
    expect(
      planWorldSceneUpdate(withV1, {
        ...withV1,
        solids: [{ ...v1, mesh: { ...v1.mesh } }],
      }).rebuild,
    ).toEqual([]);
  });

  it('requests a displaySceneDirty redraw without rebuilding any layer only when displaySceneCursor is enabled', () => {
    const ds = createDisplayScene();
    ds.syncBodies([{ id: solid.handleId, meshRef: solid.mesh }]);
    ds.clearDirty();

    const withDs: WorldSceneInput = { ...base, displayScene: ds };
    ds.setBodyTransform(solid.handleId, writeTranslationMat4(createIdentityMat4(), 5, 0, 0));

    // Flag OFF: displayScene changes do not request redraw
    setFeatureFlagOverride('displaySceneCursor', false);
    const planOff = planWorldSceneUpdate(withDs, withDs);
    expect(planOff).toEqual({
      rebuild: [],
      cameraChanged: false,
      viewportChanged: false,
      redraw: false,
    });

    // Flag ON: dirty displayScene triggers redraw with zero layer rebuilds
    setFeatureFlagOverride('displaySceneCursor', true);
    const planOn = planWorldSceneUpdate(withDs, withDs);
    expect(planOn).toEqual({
      rebuild: [],
      cameraChanged: false,
      viewportChanged: false,
      redraw: true,
      displaySceneDirty: true,
    });
  });

  it('rebuilds only the grid layer when tempSnapGrid appears, changes, or hides', () => {
    const frontTemp = {
      view: 'front',
      frame: { origin: v(0, 0, 0), normal: v(0, -1, 0), xAxis: v(1, 0, 0), yAxis: v(0, 0, 1) },
    };
    const rightTemp = {
      view: 'right',
      frame: { origin: v(0, 0, 0), normal: v(1, 0, 0), xAxis: v(0, 1, 0), yAxis: v(0, 0, 1) },
    };
    const withFront: WorldSceneInput = { ...base, tempSnapGrid: frontTemp };
    expect(planWorldSceneUpdate(base, withFront).rebuild).toEqual(['grid']);
    expect(
      planWorldSceneUpdate(withFront, { ...withFront, camera: { ...camera, zoom: 1.5 } }).rebuild,
    ).toEqual([]);
    expect(planWorldSceneUpdate(withFront, { ...base, tempSnapGrid: rightTemp }).rebuild).toEqual([
      'grid',
    ]);
    expect(planWorldSceneUpdate(withFront, { ...base, tempSnapGrid: null }).rebuild).toEqual([
      'grid',
    ]);
  });
});
