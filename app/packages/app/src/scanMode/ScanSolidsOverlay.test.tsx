// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState, type Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanSolidsOverlay } from './ScanSolidsOverlay';
import { setScanSolidsOverlayState } from './scanSolidsOverlayStore';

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

describe('ScanSolidsOverlay', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
    setFeatureFlagOverride('imperativeCameraOverlays', true);
    setScanSolidsOverlayState({
      active: true,
      bridgeStart: { label: 'P1 · Offset', positionMm: { x: 4, y: 6, z: 18 } },
      bridgeEnd: { label: 'P2 · 3D', positionMm: { x: 22, y: 11, z: 31 } },
      mountAxis: {
        originMm: { x: 10, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        label: 'Cyl Axis 1',
      },
      hybridBadge: { positionMm: { x: 0, y: 12, z: 10 }, label: 'Mesh-only (+0.2 mm)' },
      reliefPins: [{ id: 'rel-1', label: 'R1 +0.6', positionMm: { x: 8, y: 4, z: 12 } }],
      patternGhosts: [{ id: 'ghost-2', label: '#2', positionMm: { x: 30, y: 0, z: 5 } }],
    });
  });

  afterEach(() => {
    setScanSolidsOverlayState(null);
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

  it('fails fast outside ImperativeCameraProvider (R22.4)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    expect(() => {
      act(() => {
        root?.render(<ScanSolidsOverlay />);
      });
    }).toThrow(/ImperativeCameraProvider/);
  });

  it('updates bridge pins, axis pin, and hybrid badge after pan, zoom, and Top-locked Ortho (R22.1)', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const baseCam: CameraState = {
      ...runtime.store.getCamera(),
      target: { x: 0, y: 0, z: 0 },
      zoom: 2,
      projection: 'perspective',
    };
    runtime.store.setCamera(baseCam);
    const viewport = { width: 800, height: 600 };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={baseCam} viewport={viewport}>
            <ScanSolidsOverlay />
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

    const readCoords = (testId: string) => {
      const el = findByTestId(document.body, testId);
      expect(el).not.toBeNull();
      return {
        x: Number(el?.getAttribute('data-screen-x')),
        y: Number(el?.getAttribute('data-screen-y')),
      };
    };

    const p1Base = readCoords('scan-solids-bridge-p1-pin');
    const axisBase = readCoords('scan-solids-axis-pin');
    const badgeBase = readCoords('scan-solids-hybrid-badge');
    const reliefBase = readCoords('scan-relief-pin-rel-1');
    const ghostBase = readCoords('scan-pattern-ghost-ghost-2');

    // Pan
    act(() => {
      runtime.store.setCamera({ ...baseCam, target: { x: 10, y: -5, z: 0 } });
    });
    const p1Pan = readCoords('scan-solids-bridge-p1-pin');
    expect(p1Pan.x).toBeLessThan(p1Base.x);
    expect(p1Pan.y).toBeLessThan(p1Base.y);
    expect(readCoords('scan-relief-pin-rel-1').x).toBeLessThan(reliefBase.x);
    expect(readCoords('scan-pattern-ghost-ghost-2').y).toBeLessThan(ghostBase.y);

    // Zoom
    act(() => {
      runtime.store.setCamera({ ...baseCam, zoom: 4 });
    });
    const p1Zoom = readCoords('scan-solids-bridge-p1-pin');
    expect(p1Zoom.x - 400).toBeCloseTo((p1Base.x - 400) * 2, 1);
    expect(readCoords('scan-relief-pin-rel-1').x - 400).toBeCloseTo((reliefBase.x - 400) * 2, 1);

    // Top-locked Ortho
    act(() => {
      runtime.store.setCamera({ ...baseCam, projection: 'orthographic' });
    });
    const axisOrtho = readCoords('scan-solids-axis-pin');
    const badgeOrtho = readCoords('scan-solids-hybrid-badge');
    expect(axisOrtho.x).not.toBeCloseTo(axisBase.x, 1);
    expect(badgeOrtho.y).not.toBeCloseTo(badgeBase.y, 1);
    expect(readCoords('scan-pattern-ghost-ghost-2').x).not.toBeCloseTo(ghostBase.x, 1);
  });
});
