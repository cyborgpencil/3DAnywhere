// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState, type Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import type { ProfileRegion } from '@3da/sketch';
import { XY_PLANE_FRAME } from '../../../features/view-cube/src/index';
import { createTwoPointStore } from '../measure/measureTwoPointStore';
import { TwoPointMeasureLayer } from '../measure/TwoPointMeasureLayer';
import { ExtrudeRegionsOverlay } from '../model/ExtrudeRegionsOverlay';
import { createAppRuntime } from '../runtime';
import { ImperativeCameraProvider, useLiveOverlayCamera } from './useCameraSelectors';
import { useViewportProjector, ViewportOverlayLayer } from './ViewportOverlayLayer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../world/worldViewLoader', () => {
  const mockWorldView = {
    projectWorldToScreen: (
      worldMm: Vec3,
      camera: CameraState,
      viewport: { readonly width: number; readonly height: number },
    ) => ({
      x: viewport.width * 0.5 + (worldMm.x - camera.target.x) * camera.zoom,
      y: viewport.height * 0.5 - (worldMm.y - camera.target.y) * camera.zoom,
      visible: true,
      ndcZ: 0,
    }),
  };
  return {
    getLoadedWorldView: () => mockWorldView,
    subscribeWorldViewLoaded: () => () => undefined,
    loadWorldView: () => Promise.resolve(mockWorldView),
  };
});

function walkByTestId(root: Element, testId: string): Element | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    const hit = walkByTestId(child, testId);
    if (hit) return hit;
  }
  return null;
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el as HTMLElement;
}

function findFirstPathD(root: Element): string {
  if (root.tagName.toLowerCase() === 'path') return root.getAttribute('d') ?? '';
  for (const child of Array.from(root.children)) {
    const hit = findFirstPathD(child);
    if (hit) return hit;
  }
  return '';
}

function parseFirstMoveXY(pathD: string): { x: number; y: number } {
  const m = /M(-?[\d.]+)\s+(-?[\d.]+)/.exec(pathD);
  if (!m) throw new Error(`Could not parse path d="${pathD}"`);
  return { x: Number(m[1]), y: Number(m[2]) };
}

function makeSampleRegion(): ProfileRegion {
  return {
    outer: {
      id: 'reg-1',
      index: 0,
      kind: 'polygon',
      label: 'Profile 1',
      entityIds: [],
      pointIds: [],
      polygonMm: [
        { x: -10, y: -10 },
        { x: 20, y: -10 },
        { x: 20, y: 15 },
        { x: -10, y: 15 },
      ],
      centroidMm: { x: 5, y: 2.5 },
      areaMm2: 750,
    },
    holes: [],
    netAreaMm2: 750,
    depth: 0,
  };
}

describe('ViewportOverlayLayer & fail-fast camera hooks', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
    setFeatureFlagOverride('imperativeCameraOverlays', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    resetFeatureFlags();
    vi.restoreAllMocks();
  });

  it('throws in test when useLiveOverlayCamera, useViewportProjector, or ViewportOverlayLayer render outside ImperativeCameraProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const cam = runtime.store.getCamera();
    const vp = { width: 1280, height: 720 };

    function BadLiveHook() {
      useLiveOverlayCamera(cam);
      return null;
    }
    expect(() => {
      act(() => {
        root?.render(<BadLiveHook />);
      });
    }).toThrow(/ImperativeCameraProvider/);

    function BadProjectorHook() {
      useViewportProjector(cam, vp);
      return null;
    }
    expect(() => {
      act(() => {
        root?.render(<BadProjectorHook />);
      });
    }).toThrow(/ImperativeCameraProvider/);

    expect(() => {
      act(() => {
        root?.render(
          <ViewportOverlayLayer fallbackCamera={cam} viewport={vp}>
            <span />
          </ViewportOverlayLayer>,
        );
      });
    }).toThrow(/ImperativeCameraProvider/);
  });

  it('updates TwoPointMeasureLayer line coordinates on pan, zoom, and Top-locked Ortho moves with 0 parent re-renders', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const initialCamera: CameraState = {
      ...runtime.store.getCamera(),
      projection: 'perspective',
      position: { x: 100, y: -100, z: 120 },
      target: { x: 0, y: 0, z: 0 },
      zoom: 2,
    };
    runtime.store.setCamera(initialCamera);

    const store = createTwoPointStore();
    store.clickPoint({ x: 0, y: 0, z: 0 });
    store.clickPoint({ x: 30, y: 20, z: 0 });

    let parentRenders = 0;
    function Host() {
      parentRenders += 1;
      return (
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer
            fallbackCamera={initialCamera}
            viewport={{ width: 1280, height: 720 }}
          >
            <TwoPointMeasureLayer
              store={store}
              camera={initialCamera}
              viewport={{ width: 1280, height: 720 }}
            />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>
      );
    }

    act(() => {
      root?.render(<Host />);
    });
    parentRenders = 0;

    const readLine = () => {
      if (!container) throw new Error('Missing container');
      const el = queryByTestId(container, 'measure-two-point-live-line');
      return {
        x1: Number(el.getAttribute('x1')),
        y1: Number(el.getAttribute('y1')),
        x2: Number(el.getAttribute('x2')),
        y2: Number(el.getAttribute('y2')),
      };
    };

    const l0 = readLine();
    const len0 = Math.hypot(l0.x2 - l0.x1, l0.y2 - l0.y1);

    // Pan
    act(() => {
      runtime.store.setCamera(
        {
          ...initialCamera,
          position: { x: 115, y: -110, z: 120 },
          target: { x: 15, y: -10, z: 0 },
        },
        { batch: true },
      );
      runtime.store.flushCameraNotifications();
    });
    const lPan = readLine();
    expect(lPan.x1).toBeCloseTo(l0.x1 - 30, 1);
    expect(lPan.y1).toBeCloseTo(l0.y1 - 20, 1);
    expect(parentRenders).toBe(0);

    // Zoom
    act(() => {
      runtime.store.setCamera({ ...runtime.store.getCamera(), zoom: 4 }, { batch: true });
      runtime.store.flushCameraNotifications();
    });
    const lZoom = readLine();
    expect(Math.hypot(lZoom.x2 - lZoom.x1, lZoom.y2 - lZoom.y1)).toBeGreaterThan(len0 * 1.5);
    expect(parentRenders).toBe(0);

    // Top-locked Ortho move
    act(() => {
      runtime.store.setCamera(
        {
          ...runtime.store.getCamera(),
          projection: 'orthographic',
          position: { x: -20, y: 12, z: 300 },
          target: { x: -20, y: 12, z: 0 },
        },
        { batch: true },
      );
      runtime.store.flushCameraNotifications();
    });
    const lTop = readLine();
    expect(lTop.x1).not.toBeCloseTo(lPan.x1, 0);
    expect(lTop.y1).not.toBeCloseTo(lPan.y1, 0);
    expect(parentRenders).toBe(0);
  });

  it('updates ExtrudeRegionsOverlay path coordinates on pan, zoom, and Top-locked Ortho moves with 0 parent re-renders', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const initialCamera: CameraState = {
      ...runtime.store.getCamera(),
      projection: 'orthographic',
      position: { x: 0, y: 0, z: 240 },
      target: { x: 0, y: 0, z: 0 },
      zoom: 2,
    };
    runtime.store.setCamera(initialCamera);

    const binding = {
      active: true,
      frame: XY_PLANE_FRAME,
      regions: [makeSampleRegion()],
      pickedIds: [],
      hoveredRegionId: null,
      onHoverRegion: () => undefined,
      onToggleRegion: () => undefined,
    };

    let parentRenders = 0;
    function Host() {
      parentRenders += 1;
      return (
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer
            fallbackCamera={initialCamera}
            viewport={{ width: 1280, height: 720 }}
          >
            <ExtrudeRegionsOverlay
              binding={binding}
              camera={initialCamera}
              viewport={{ width: 1280, height: 720 }}
            />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>
      );
    }

    act(() => {
      root?.render(<Host />);
    });
    parentRenders = 0;

    const readAnchor = () => {
      if (!container) throw new Error('Missing container');
      return parseFirstMoveXY(findFirstPathD(queryByTestId(container, 'extrude-regions-overlay')));
    };
    const p0 = readAnchor();

    // Pan
    act(() => {
      runtime.store.setCamera(
        {
          ...initialCamera,
          position: { x: 20, y: -15, z: 240 },
          target: { x: 20, y: -15, z: 0 },
        },
        { batch: true },
      );
      runtime.store.flushCameraNotifications();
    });
    const pPan = readAnchor();
    expect(Math.hypot(pPan.x - p0.x, pPan.y - p0.y)).toBeGreaterThan(10);
    expect(parentRenders).toBe(0);

    // Zoom
    act(() => {
      runtime.store.setCamera({ ...runtime.store.getCamera(), zoom: 4 }, { batch: true });
      runtime.store.flushCameraNotifications();
    });
    const pZoom = readAnchor();
    expect(Math.hypot(pZoom.x - pPan.x, pZoom.y - pPan.y)).toBeGreaterThan(10);
    expect(parentRenders).toBe(0);

    // Top-locked Ortho move
    act(() => {
      runtime.store.setCamera(
        {
          ...runtime.store.getCamera(),
          projection: 'orthographic',
          position: { x: -30, y: 25, z: 240 },
          target: { x: -30, y: 25, z: 0 },
        },
        { batch: true },
      );
      runtime.store.flushCameraNotifications();
    });
    const pTop = readAnchor();
    expect(Math.hypot(pTop.x - pZoom.x, pTop.y - pZoom.y)).toBeGreaterThan(10);
    expect(parentRenders).toBe(0);
  });
});
