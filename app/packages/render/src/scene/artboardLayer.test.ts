import { Group, LineLoop, LineSegments, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import { addArtboards, type WorldArtboardSpec } from './artboardLayer';
import { planWorldSceneUpdate, type WorldSceneInput } from './worldSceneDiff';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const frame = { origin: v(0, 0, 0), normal: v(0, 0, 1), xAxis: v(1, 0, 0), yAxis: v(0, 1, 0) };
const cam1: CameraState = {
  position: v(0, -100, 120),
  target: v(0, 0, 0),
  up: v(0, 0, 1),
  projection: 'orthographic',
  zoom: 1,
};
const cam2: CameraState = { ...cam1, zoom: 1.5 };

function makeArtboard(overrides?: Partial<WorldArtboardSpec>): WorldArtboardSpec {
  return {
    id: 'doc-1',
    name: 'A4 Sheet',
    frame,
    widthMm: 210,
    heightMm: 297,
    viewBox: { x: -105, y: -148.5, width: 210, height: 297 },
    background: { kind: 'grid' },
    active: true,
    locked: false,
    ...overrides,
  };
}

describe('addArtboards', () => {
  it('adds fill, grid lines, and border centered with SVG Y-down mapping', () => {
    const group = new Group();
    addArtboards(group, [
      makeArtboard({
        viewBox: { x: 10, y: 20, width: 100, height: 80 },
      }),
    ]);

    const meshes = group.children.filter((c) => c instanceof Mesh);
    const loops = group.children.filter((c) => c instanceof LineLoop);
    const grids = group.children.filter((c) => c instanceof LineSegments);
    expect(meshes).toHaveLength(1);
    expect(loops).toHaveLength(1);
    expect(grids).toHaveLength(1);
    const border = loops[0];
    expect(border?.position.x).toBeCloseTo(60, 5);
    expect(border?.position.y).toBeCloseTo(-60, 5);
    expect(border?.position.z).toBeCloseTo(0, 5);
  });

  it('omits fill mesh for transparent artboards', () => {
    const group = new Group();
    addArtboards(group, [makeArtboard({ background: { kind: 'transparent' } })]);
    expect(group.children.some((c) => c instanceof Mesh)).toBe(false);
    expect(group.children.some((c) => c instanceof LineLoop)).toBe(true);
  });
});

describe('worldSceneDiff artboardEq', () => {
  const base: WorldSceneInput = {
    camera: cam1,
    viewport: { width: 800, height: 600 },
    frame,
    gridSizeMm: 5,
    lines: [],
    polylines: [],
    points: [],
    solids: [],
    selectedSolids: [],
    hoveredSolids: [],
    moveGizmo: null,
    artboards: [makeArtboard()],
  };

  it('does not rebuild grid layer on camera-only zoom/pan updates', () => {
    const nextCamOnly: WorldSceneInput = { ...base, camera: cam2 };
    const plan = planWorldSceneUpdate(base, nextCamOnly);
    expect(plan.rebuild).toEqual([]);
    expect(plan.redraw).toBe(true);
  });

  it('rebuilds grid layer when artboard dimensions or background change', () => {
    const nextArtboard: WorldSceneInput = {
      ...base,
      artboards: [
        makeArtboard({ widthMm: 300, background: { kind: 'color', colorHex: '#0f172a' } }),
      ],
    };
    const plan = planWorldSceneUpdate(base, nextArtboard);
    expect(plan.rebuild).toContain('grid');
  });
});
