// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState, type Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanCleanupOverlay } from './ScanCleanupOverlay';
import { setScanPreviewOverlay } from './scanRegistry';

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

describe('ScanCleanupOverlay', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
    setFeatureFlagOverride('imperativeCameraOverlays', true);
  });

  afterEach(() => {
    setScanPreviewOverlay(null);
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

  it('fails fast when rendered outside ImperativeCameraProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    expect(() => {
      act(() => {
        root?.render(<ScanCleanupOverlay />);
      });
    }).toThrow(/ImperativeCameraProvider/);
  });

  it('syncs marker pin coordinates after pan, zoom, and Top-locked Ortho moves', () => {
    setScanPreviewOverlay({
      scanId: 'scan-1',
      markers: [{ id: 0, positionMm: { x: 10, y: 5, z: 0 }, label: 'H1', kind: 'hole' }],
    });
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
            <ScanCleanupOverlay />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });

    const walkByTestId = (el: Element, id: string): Element | null => {
      if (el.getAttribute('data-testid') === id) return el;
      for (const child of Array.from(el.children)) {
        const hit = walkByTestId(child, id);
        if (hit) return hit;
      }
      return null;
    };
    const getPinPos = () => {
      const el = walkByTestId(document.body, 'scan-marker-pin-0');
      if (!el) throw new Error('Expected scan-marker-pin-0');
      return {
        x: Number(el.getAttribute('data-anchor-x')),
        y: Number(el.getAttribute('data-anchor-y')),
      };
    };

    const p0 = getPinPos();
    expect(p0).toEqual({ x: 440, y: 280 });

    // Pan +5 mm in X, -2 mm in Y
    act(() => {
      runtime.store.setCamera({ ...initial, target: { x: 5, y: -2, z: 0 } });
    });
    const pPan = getPinPos();
    expect(pPan.x).toBeCloseTo(420, 1);
    expect(pPan.y).toBeCloseTo(272, 1);

    // Zoom 2x
    act(() => {
      runtime.store.setCamera({ ...initial, target: { x: 5, y: -2, z: 0 }, zoom: 8 });
    });
    const pZoom = getPinPos();
    expect(pZoom.x).toBeCloseTo(440, 1);
    expect(pZoom.y).toBeCloseTo(244, 1);

    // Top-locked Ortho
    act(() => {
      runtime.store.setCamera({
        ...initial,
        target: { x: 5, y: -2, z: 0 },
        zoom: 8,
        projection: 'orthographic',
      });
    });
    const pOrtho = getPinPos();
    expect(pOrtho.x).not.toBeCloseTo(pZoom.x, 1);
    expect(pOrtho.y).not.toBeCloseTo(pZoom.y, 1);
  });
});
