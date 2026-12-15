import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createRetainedImages, type WorldImageQuad } from './retainedImages';
import { createRetainedSolids } from './retainedSolids';
import { DEFAULT_WORLD_LAYER_BUILDERS, createRetainedWorldScene } from './retainedWorldScene';
import {
  SELECTION_OUTLINE_COLORS,
  SELECTION_OUTLINE_WIDTH_DESKTOP_PX,
  SELECTION_OUTLINE_WIDTH_INNER_PX,
  createSelectionOutlinePass,
  resolveSelectionOutlineWidthPx,
  syncProxyFromMesh,
} from './selectionOutlinePass';
import type { WorldSolidMesh } from './worldSolids';

function makeBoxSolid(
  handleId: string,
  opts?: { preview?: boolean; ghost?: boolean },
): WorldSolidMesh {
  return {
    handleId,
    featureId: `feat-${handleId}`,
    ...(opts?.preview ? { preview: true } : {}),
    ...(opts?.ghost ? { ghost: true } : {}),
    mesh: {
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

function makeImageQuad(id: string, overrides: Partial<WorldImageQuad> = {}): WorldImageQuad {
  return {
    id,
    sourceKey: `${id}:v1`,
    bitmap: { width: 64, height: 32 } as unknown as ImageBitmap,
    widthMm: 40,
    heightMm: 20,
    originMm: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    rotationDeg: 0,
    opacity: 0.6,
    locked: false,
    ...overrides,
  };
}

describe('selectionOutlinePass', () => {
  it('picks 3 px desktop vs 4 px inner-screen outline width and keeps distinct active/occluded colors', () => {
    expect(resolveSelectionOutlineWidthPx(1280, false)).toBe(SELECTION_OUTLINE_WIDTH_DESKTOP_PX);
    expect(resolveSelectionOutlineWidthPx(1000, false)).toBe(3);
    expect(resolveSelectionOutlineWidthPx(999, false)).toBe(SELECTION_OUTLINE_WIDTH_INNER_PX);
    expect(resolveSelectionOutlineWidthPx(752, true)).toBe(4);
    expect(resolveSelectionOutlineWidthPx(1280, true)).toBe(4);

    expect(SELECTION_OUTLINE_COLORS.activeOpacity).toBeGreaterThan(
      SELECTION_OUTLINE_COLORS.secondaryOpacity,
    );
    expect(SELECTION_OUTLINE_COLORS.occludedActiveOpacity).toBeGreaterThan(0);
    expect(SELECTION_OUTLINE_COLORS.occludedActiveOpacity).toBeLessThan(
      SELECTION_OUTLINE_COLORS.activeOpacity,
    );
    expect(SELECTION_OUTLINE_COLORS.occludedSecondaryOpacity).toBeLessThan(
      SELECTION_OUTLINE_COLORS.occludedActiveOpacity,
    );
  });

  it('returns false with zero GPU work when targets or viewport are empty', () => {
    const pass = createSelectionOutlinePass();
    const camera = new PerspectiveCamera(50, 1, 0.1, 1000);
    const fakeRenderer = {} as unknown as WebGLRenderer;
    expect(
      pass.render({
        renderer: fakeRenderer,
        camera,
        occluders: [],
        targets: [],
        viewport: { width: 1280, height: 720 },
        pixelRatio: 1,
      }),
    ).toBe(false);
    expect(
      pass.render({
        renderer: fakeRenderer,
        camera,
        occluders: [],
        targets: [{ mesh: new Group() as never, active: true }],
        viewport: { width: 0, height: 720 },
        pixelRatio: 1,
      }),
    ).toBe(false);
    pass.dispose();
  });

  it('collects occluders, active-last solid ordering, and visible/ghost images without internal geometry leakage', () => {
    const scene = new Scene();
    const world = createRetainedWorldScene(scene, {
      ...DEFAULT_WORLD_LAYER_BUILDERS,
      images: (g) => {
        const inner = createRetainedImages(g);
        return {
          update: (inp) => inner.update(inp.images ?? []),
          getOutlineMeshes: inner.getOutlineMeshes,
          dispose: inner.dispose,
        };
      },
      solids: (g) => {
        const inner = createRetainedSolids(g, () => undefined);
        return {
          update: (inp) =>
            inner.update({
              solids: inp.solids ?? [],
              selected: inp.selectedSolids ?? [],
              hovered: inp.hoveredSolids ?? [],
              xray: Boolean(inp.xray),
            }),
          applyDisplayScene: inner.applyDisplayScene,
          getOutlineMeshes: inner.getOutlineMeshes,
          dispose: inner.dispose,
        };
      },
    });
    const solidA = makeBoxSolid('body-a');
    const solidB = makeBoxSolid('body-b');
    const previewSolid = makeBoxSolid('preview-c', { preview: true });
    const imgVisible = makeImageQuad('img-vis', { selected: true, active: true });
    const imgGhost = makeImageQuad('img-hid', { ghost: true, selected: false, bitmap: null });

    world.update({
      camera: {
        position: { x: 100, y: 100, z: 100 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        projection: 'orthographic',
        zoom: 1,
      },
      viewport: { width: 1280, height: 720 },
      frame: {
        origin: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
      },
      gridSizeMm: 10,
      lines: [],
      polylines: [],
      points: [],
      solids: [solidA, solidB, previewSolid],
      images: [imgVisible, imgGhost],
      selectedSolids: [
        { kind: 'body', handleId: 'body-a' },
        { kind: 'body', handleId: 'body-b' },
      ],
      xray: true,
    });

    const data = world.getSelectionOutlineData();
    expect(data.xray).toBe(true);
    // Only non-preview, non-ghost bodies act as opaque occluders (body-a and body-b).
    expect(data.occluders).toHaveLength(2);
    // Targets include body-a (secondary), body-b (active because last), and img-vis (active double-sided), excluding img-hid ghost.
    expect(data.targets).toHaveLength(3);
    expect(data.targets[0]?.active).toBe(false);
    expect(data.targets[1]?.active).toBe(true);
    expect(data.targets[2]?.active).toBe(true);
    expect(data.targets[2]?.doubleSided).toBe(true);

    // RetainedSolids & RetainedImages direct checks
    const solidGroup = new Group();
    const solids = createRetainedSolids(solidGroup, () => undefined);
    solids.update({
      solids: [solidA, solidB],
      selected: [{ kind: 'body', handleId: 'body-a' }],
      hovered: [],
    });
    const directSolids = solids.getOutlineMeshes();
    expect(directSolids.occluders).toHaveLength(2);
    expect(directSolids.selected).toHaveLength(1);
    expect(directSolids.selected[0]?.active).toBe(true);
    expect(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute([], 3)),
    ).toBeDefined();
    solids.dispose();

    const imgGroup = new Group();
    const imgs = createRetainedImages(imgGroup);
    imgs.update([imgVisible, imgGhost]);
    expect(imgs.getOutlineMeshes()).toHaveLength(1);
    imgs.dispose();
    world.dispose();
  });

  it('forwards getOutlineMeshes on DEFAULT_WORLD_LAYER_BUILDERS and preserves transformed proxy matrices', () => {
    const imgGroup = new Group();
    const defaultImgs = DEFAULT_WORLD_LAYER_BUILDERS.images(imgGroup);
    expect(typeof defaultImgs.getOutlineMeshes).toBe('function');
    defaultImgs.update({
      camera: {
        position: { x: 0, y: 0, z: 100 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        projection: 'orthographic',
        zoom: 1,
      },
      viewport: { width: 1280, height: 720 },
      frame: {
        origin: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
      },
      gridSizeMm: 10,
      lines: [],
      polylines: [],
      points: [],
      images: [makeImageQuad('img-def', { selected: true, active: true })],
    });
    expect(defaultImgs.getOutlineMeshes?.()).toHaveLength(1);
    defaultImgs.dispose();

    const solidGroup = new Group();
    const defaultSolids = DEFAULT_WORLD_LAYER_BUILDERS.solids(solidGroup);
    expect(typeof defaultSolids.getOutlineMeshes).toBe('function');
    defaultSolids.dispose();

    const parent = new Group();
    parent.position.set(12, -8, 25);
    const source = new Mesh();
    source.position.set(3, 4, 5);
    parent.add(source);
    const proxy = new Mesh();
    proxy.matrixAutoUpdate = false;
    syncProxyFromMesh(proxy, source);
    expect(proxy.matrixWorld.elements[12]).toBeCloseTo(15);
    expect(proxy.matrixWorld.elements[13]).toBeCloseTo(-4);
    expect(proxy.matrixWorld.elements[14]).toBeCloseTo(30);
    expect(proxy.matrix.elements[12]).toBeCloseTo(15);
    expect(proxy.matrix.elements[13]).toBeCloseTo(-4);
    expect(proxy.matrix.elements[14]).toBeCloseTo(30);
  });
});
