import { BufferAttribute, type BufferGeometry, LineSegments, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { addFadingGrid } from './worldGrid';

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
});
