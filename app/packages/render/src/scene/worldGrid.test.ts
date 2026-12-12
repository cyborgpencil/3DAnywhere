import { BufferAttribute, type BufferGeometry, Group, LineSegments, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { addFadingGrid, areGridFramesCoplanar, WORLD_XY_FRAME } from './worldGrid';

describe('worldGrid fixed origin and axes (Q-SP10)', () => {
  it('keeps fixed (0,0,0) origin marker and adds local-sketch-origin when frame is moved', () => {
    const scene = new Object3D();
    addFadingGrid(
      scene,
      {
        origin: { x: 30, y: 20, z: 15 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
      },
      10,
      { showGridLines: true },
    );
    const worldMarker = scene.children.find((c) => c.name === 'world-origin-marker');
    const localOrigin = scene.children.find((c) => c.name === 'local-sketch-origin');
    expect(worldMarker).toBeInstanceOf(LineSegments);
    expect(localOrigin).toBeInstanceOf(LineSegments);
    if (localOrigin instanceof LineSegments) {
      const geom = localOrigin.geometry as BufferGeometry;
      const pos = geom.getAttribute('position');
      expect(pos).toBeInstanceOf(BufferAttribute);
      if (pos instanceof BufferAttribute) {
        expect(pos.getX(0)).toBeCloseTo(24, 5);
        expect(pos.getY(0)).toBeCloseTo(20, 5);
        expect(pos.getZ(0)).toBeCloseTo(15, 5);
      }
    }
  });

  it('adds a temporary snap grid on non-coplanar views and replaces coplanar ground lines without hiding axes', () => {
    const frontFrame = {
      origin: { x: 0, y: 0, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
      normal: { x: 0, y: -1, z: 0 },
    };
    expect(areGridFramesCoplanar(WORLD_XY_FRAME, frontFrame)).toBe(false);
    expect(
      areGridFramesCoplanar(WORLD_XY_FRAME, {
        ...WORLD_XY_FRAME,
        normal: { x: 0, y: 0, z: -1 },
      }),
    ).toBe(true);

    const frontScene = new Object3D();
    addFadingGrid(frontScene, WORLD_XY_FRAME, 5, {
      showGridLines: true,
      tempSnapGrid: frontFrame,
    });
    const tempGroup = frontScene.children.find((c) => c.name === 'view-snap-temp-grid');
    expect(tempGroup).toBeInstanceOf(Group);
    // Coexists with ground grid + axes + world origin marker.
    expect(frontScene.children.filter((c) => c instanceof LineSegments).length).toBeGreaterThan(4);
    if (tempGroup instanceof Group) {
      const seg = tempGroup.children.find((c) => c instanceof LineSegments) as LineSegments;
      const pos = seg.geometry.getAttribute('position') as BufferAttribute;
      expect(pos.getY(0)).toBeCloseTo(0, 5);
    }

    // Top view (coplanar with XY): replaces ground grid lines so there is no z-fighting, keeps axes & origin.
    const topScene = new Object3D();
    addFadingGrid(topScene, WORLD_XY_FRAME, 5, {
      showGridLines: true,
      tempSnapGrid: WORLD_XY_FRAME,
    });
    expect(topScene.children.find((c) => c.name === 'view-snap-temp-grid')).toBeInstanceOf(Group);
    expect(topScene.children.find((c) => c.name === 'world-origin-marker')).toBeInstanceOf(
      LineSegments,
    );
    // Only world axes + origin marker + z-stub sit outside the temp group (no duplicate ground grid).
    const axesOnlyScene = new Object3D();
    addFadingGrid(axesOnlyScene, WORLD_XY_FRAME, 5, { showGridLines: false });
    expect(topScene.children.filter((c) => c instanceof LineSegments).length).toBe(
      axesOnlyScene.children.filter((c) => c instanceof LineSegments).length,
    );
    expect(topScene.children.filter((c) => c instanceof LineSegments).length).toBeLessThan(
      frontScene.children.filter((c) => c instanceof LineSegments).length,
    );

    // Persistent grid OFF: temp grid still renders when snapped.
    const hiddenGroundScene = new Object3D();
    addFadingGrid(hiddenGroundScene, WORLD_XY_FRAME, 5, {
      showGridLines: false,
      tempSnapGrid: frontFrame,
    });
    expect(hiddenGroundScene.children.find((c) => c.name === 'view-snap-temp-grid')).toBeInstanceOf(
      Group,
    );
  });
});
