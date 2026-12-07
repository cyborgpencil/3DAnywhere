import { describe, expect, it } from 'vitest';
import { cameraForNamedView, XY_PLANE_FRAME } from '../../features/view-cube/src/index';
import { createOverlayProjector } from './overlayProjector';

const VIEWPORT = { width: 1280, height: 720 };

describe('createOverlayProjector', () => {
  it('projects negative-depth anchors in orthographic views instead of culling on view snaps', () => {
    // Front Ortho view sits at Y = -200 looking +Y toward target (0, 120, 0).
    // Sketch origin (0, 0, 0) has depth = +200, while an anchor at Y = -250 mm lies 50 mm behind camera.position.
    const cam = cameraForNamedView('front', { x: 0, y: 120, z: 0 }, 200, 'orthographic', 1);
    const projector = createOverlayProjector({
      viewport: VIEWPORT,
      camera: cam,
      planeFrame: XY_PLANE_FRAME,
    });

    const behindOrthoAnchor = { x: 0, y: -250 };
    expect(projector.isInFrontOfCamera(behindOrthoAnchor)).toBe(true);
    const projected = projector.projectAnchor(behindOrthoAnchor);
    expect(projected).not.toBeNull();
    if (projected) {
      expect(projected.x).toBeCloseTo(VIEWPORT.width / 2, 1);
      expect(projected.y).toBeCloseTo(VIEWPORT.height / 2, 1);
    }
  });

  it('still culls behind-camera anchors in perspective mode', () => {
    const cam = cameraForNamedView('front', { x: 0, y: 120, z: 0 }, 200, 'perspective', 1);
    const projector = createOverlayProjector({
      viewport: VIEWPORT,
      camera: cam,
      planeFrame: XY_PLANE_FRAME,
    });

    // Y = -250 mm is 50 mm behind camera.position.y = -80 looking +Y.
    expect(projector.isInFrontOfCamera({ x: 0, y: -250 })).toBe(false);
    expect(projector.projectAnchor({ x: 0, y: -250 })).toBeNull();

    // Y = +120 mm is at target (+200 mm in front of camera.position.y = -80).
    expect(projector.isInFrontOfCamera({ x: 0, y: 120 })).toBe(true);
    expect(projector.projectAnchor({ x: 0, y: 120 })).not.toBeNull();
  });
});
