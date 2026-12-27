// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState, type Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanSurfaceOverlay } from './ScanSurfaceOverlay';
import {
  setScanSurfaceOverlayState,
  type ScanSurfaceOverlayState,
} from './scanSurfaceOverlayStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../world/worldViewLoader', () => {
  const mockWorldView = {
    projectWorldToScreen: (
      worldMm: Vec3,
      camera: CameraState,
      viewport: { readonly width: number; readonly height: number },
    ) => {
      const zScale = camera.projection === 'orthographic' ? camera.zoom * 1.25 : camera.zoom;
      return {
        x: viewport.width * 0.5 + (worldMm.x - camera.target.x) * zScale,
        y: viewport.height * 0.5 - (worldMm.y - camera.target.y) * zScale,
        visible: true,
        ndcZ: 0.2,
      };
    },
  };
  return {
    getLoadedWorldView: () => mockWorldView,
    subscribeWorldViewLoaded: () => () => undefined,
    loadWorldView: () => Promise.resolve(mockWorldView),
  };
});

const SAMPLE_STATE: ScanSurfaceOverlayState = {
  active: true,
  pickingActive: false,
  curvePoints3D: [
    { x: 0, y: 0, z: 0 },
    { x: 10, y: 5, z: 4 },
  ],
  curveClosed: false,
  boundaryLoops3D: [],
  pins: [
    { id: 'p1', positionMm: { x: 10, y: 5, z: 4 }, label: 'P1', kind: 'sketch3d-pt', pass: true },
  ],
  statusBadge: { positionMm: { x: 10, y: 5, z: 4 }, label: 'Max 0.02 mm', pass: true },
};

describe('ScanSurfaceOverlay', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
    setFeatureFlagOverride('imperativeCameraOverlays', true);
  });

  afterEach(() => {
    setScanSurfaceOverlayState(null);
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

  it('fails fast when rendered outside ImperativeCameraProvider (R22.4)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    expect(() => {
      act(() => {
        root?.render(<ScanSurfaceOverlay stateOverride={SAMPLE_STATE} />);
      });
    }).toThrow(/ImperativeCameraProvider/);
  });

  it('syncs pin & badge screen coordinates after pan, zoom, and Top-locked Ortho (R22.1)', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const initial: CameraState = {
      ...runtime.store.getCamera(),
      target: { x: 0, y: 0, z: 0 },
      zoom: 4,
      projection: 'perspective',
    };
    runtime.store.setCamera(initial);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={initial} viewport={{ width: 800, height: 600 }}>
            <ScanSurfaceOverlay stateOverride={SAMPLE_STATE} />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });

    const findByTestId = (el: Element, id: string): Element | null => {
      if (el.getAttribute('data-testid') === id) return el;
      for (const child of Array.from(el.children)) {
        const found = findByTestId(child, id);
        if (found) return found;
      }
      return null;
    };

    const readCoords = () => {
      const pin = findByTestId(document.body, 'scan-sketch3d-pin-0');
      const badge = findByTestId(document.body, 'scan-sketch3d-dist-badge');
      expect(pin).not.toBeNull();
      expect(badge).not.toBeNull();
      return {
        x: Number(pin?.getAttribute('data-screen-x')),
        y: Number(pin?.getAttribute('data-screen-y')),
        bx: Number(badge?.getAttribute('data-screen-x')),
      };
    };

    const base = readCoords();

    act(() => {
      runtime.store.setCamera({
        ...initial,
        target: { x: 25, y: 0, z: 0 },
      });
    });
    const panned = readCoords();

    act(() => {
      runtime.store.setCamera({ ...initial, zoom: 7 });
    });
    const zoomed = readCoords();

    act(() => {
      runtime.store.setCamera({
        ...initial,
        projection: 'orthographic',
      });
    });
    const topOrtho = readCoords();

    expect(panned.x).not.toBeCloseTo(base.x, 0);
    expect(zoomed.x).not.toBeCloseTo(base.x, 0);
    expect(topOrtho.x).not.toBeCloseTo(base.x, 0);
    expect(topOrtho.bx).toBeCloseTo(topOrtho.x, 1);
  });

  it('syncs quad vertex handle and crease edges after pan, zoom, and Top-locked Ortho (R22.1)', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const initial: CameraState = {
      ...runtime.store.getCamera(),
      target: { x: 0, y: 0, z: 0 },
      zoom: 4,
      projection: 'perspective',
    };
    runtime.store.setCamera(initial);

    const quadState: ScanSurfaceOverlayState = {
      active: true,
      pickingActive: false,
      curvePoints3D: [],
      curveClosed: false,
      boundaryLoops3D: [],
      quadEdges: [
        { a: { x: 0, y: 0, z: 0 }, b: { x: 10, y: 0, z: 0 }, crease: false },
        { a: { x: 10, y: 0, z: 0 }, b: { x: 10, y: 8, z: 0 }, crease: true },
      ],
      pins: [
        { id: 'v0', positionMm: { x: 10, y: 8, z: 0 }, label: 'V0', kind: 'quad-vtx', pass: true },
      ],
      statusBadge: null,
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={initial} viewport={{ width: 800, height: 600 }}>
            <ScanSurfaceOverlay stateOverride={quadState} />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });

    const findByTestId = (el: Element, id: string): Element | null => {
      if (el.getAttribute('data-testid') === id) return el;
      for (const child of Array.from(el.children)) {
        const found = findByTestId(child, id);
        if (found) return found;
      }
      return null;
    };

    const readCoords = () => {
      const vtx = findByTestId(document.body, 'scan-quad-vtx-0');
      const edge = findByTestId(document.body, 'scan-quad-edge-0');
      const crease = findByTestId(document.body, 'scan-quad-crease-1');
      expect(vtx).not.toBeNull();
      expect(vtx?.getAttribute('data-gizmo-handle')).toBe('true');
      expect(edge).not.toBeNull();
      expect(crease).not.toBeNull();
      return {
        vx: Number(vtx?.getAttribute('data-screen-x')),
        cx: Number(crease?.getAttribute('data-screen-x')),
      };
    };

    const base = readCoords();
    act(() => {
      runtime.store.setCamera({ ...initial, target: { x: 20, y: 0, z: 0 } });
    });
    const panned = readCoords();
    act(() => {
      runtime.store.setCamera({ ...initial, zoom: 7 });
    });
    const zoomed = readCoords();
    act(() => {
      runtime.store.setCamera({ ...initial, projection: 'orthographic' });
    });
    const ortho = readCoords();

    expect(panned.vx).not.toBeCloseTo(base.vx, 0);
    expect(zoomed.vx).not.toBeCloseTo(base.vx, 0);
    expect(ortho.vx).not.toBeCloseTo(base.vx, 0);
    expect(ortho.cx).toBeCloseTo(ortho.vx, 1);
  });
});
