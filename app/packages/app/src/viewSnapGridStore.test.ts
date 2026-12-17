import { createDocument, createDocumentStore } from '@3da/core';
import { describe, expect, it, vi } from 'vitest';
import { createAppRuntime } from './runtime';
import {
  applyCubeFaceTap,
  applyCubeSnap,
  applyOrbitDrag,
  applyStandardViewShortcut,
} from './sketchViewCubeHandlers';
import { createViewSnapGridStore } from './viewSnapGridStore';
import { cameraForNamedView } from '../../features/view-cube/src/index';

describe('viewSnapGridStore & View Cube snap temp grid lifecycle', () => {
  it('shows on View Cube face, edge, and corner snaps, survives pan/zoom, and hides on orbit', () => {
    const rt = createAppRuntime();
    expect(rt.getSnapTempGrid()).toBeNull();
    expect(rt.snapSettings.getSettings().showGrid).toBe(true);

    // Face tap (Front) activates XZ temp grid and never mutates persistent showGrid.
    applyCubeFaceTap(rt, 'front');
    expect(rt.getSnapTempGrid()?.view).toBe('front');
    expect(rt.getSnapTempGrid()?.frame.normal).toEqual({ x: 0, y: -1, z: 0 });
    expect(rt.snapSettings.getSettings().showGrid).toBe(true);

    // Pan and zoom keep temp grid visible.
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'pan',
        delta: { x: 40, y: -25 },
        center: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 1,
      },
    });
    expect(rt.getSnapTempGrid()?.view).toBe('front');
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'zoom',
        scaleFactor: 1.5,
        center: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 2,
      },
    });
    expect(rt.getSnapTempGrid()?.view).toBe('front');

    // While view-locked to Front, viewport orbit intents auto-pan parallel and keep temp grid.
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'orbit',
        delta: { x: 25, y: -15 },
        position: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 3,
      },
    });
    expect(rt.getSnapTempGrid()?.view).toBe('front');

    // Unlocking the face (second tap) then orbiting clears temp grid without touching showGrid.
    applyCubeFaceTap(rt, 'front');
    expect(rt.getLockedFace()).toBeNull();
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'orbit',
        delta: { x: 25, y: -15 },
        position: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 4,
      },
    });
    expect(rt.getSnapTempGrid()).toBeNull();
    expect(rt.snapSettings.getSettings().showGrid).toBe(true);

    // Edge snap and cube drag.
    applyCubeSnap(rt, 'edge-top-front');
    expect(rt.getSnapTempGrid()?.view).toBe('edge-top-front');
    applyOrbitDrag(rt, { x: 10, y: 8 });
    expect(rt.getSnapTempGrid()).toBeNull();

    // Corner snap (bottom iso) and standard view shortcut.
    applyCubeSnap(rt, 'iso-bottom-se');
    expect(rt.getSnapTempGrid()?.view).toBe('iso-bottom-se');
    applyStandardViewShortcut(rt, 'right');
    expect(rt.getSnapTempGrid()?.view).toBe('right');
    expect(rt.getSnapTempGrid()?.frame.normal).toEqual({ x: 1, y: 0, z: 0 });

    // Reset clears temp grid.
    rt.resetForTest();
    expect(rt.getSnapTempGrid()).toBeNull();
  });

  it('waits during in-flight snap animation and clears on external camera rotation or document change', () => {
    const store = createDocumentStore(createDocument());
    let animating = true;
    const snapGrid = createViewSnapGridStore(store, () => animating);
    const onChange = vi.fn();
    snapGrid.subscribe(onChange);

    const targetCam = cameraForNamedView('right', { x: 0, y: 0, z: 0 }, 200, 'orthographic', 1);
    snapGrid.setSnapTempGrid('right', targetCam);
    expect(snapGrid.getSnapTempGrid()?.view).toBe('right');

    // Mid-animation camera frame (still off-target) must NOT clear while animating is true.
    store.setCamera(cameraForNamedView('iso-se', { x: 0, y: 0, z: 0 }, 200, 'orthographic', 1));
    expect(snapGrid.getSnapTempGrid()?.view).toBe('right');

    // Settle onto target -> clears pending flag.
    store.setCamera(targetCam);
    animating = false;
    expect(snapGrid.getSnapTempGrid()?.view).toBe('right');

    // Any external orbit off the snapped view clears immediately.
    store.setCamera(cameraForNamedView('iso-ne', { x: 0, y: 0, z: 0 }, 200, 'orthographic', 1));
    expect(snapGrid.getSnapTempGrid()).toBeNull();

    // Opening/replacing a document clears.
    snapGrid.setSnapTempGrid('front', cameraForNamedView('front'));
    expect(snapGrid.getSnapTempGrid()?.view).toBe('front');
    store.replaceDocument(createDocument(), 'New doc');
    expect(snapGrid.getSnapTempGrid()).toBeNull();
  });
});
