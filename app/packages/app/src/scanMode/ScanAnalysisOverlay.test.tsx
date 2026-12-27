// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraState, Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanAnalysisOverlay } from './ScanAnalysisOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../world/worldViewLoader', () => {
  const mockWorldView = {
    projectWorldToScreen: (
      pt: Vec3,
      cam: CameraState,
      vp: { readonly width: number; readonly height: number },
    ) => {
      const pxPerMm = 2 * cam.zoom;
      return {
        x: vp.width * 0.5 + (pt.x - cam.target.x) * pxPerMm,
        y: vp.height * 0.5 - (pt.y - cam.target.y) * pxPerMm,
        visible: true,
        ndcZ: 0,
      };
    },
  };
  return {
    getLoadedWorldView: () => mockWorldView,
    subscribeWorldViewLoaded: () => () => undefined,
    loadWorldView: () => Promise.resolve(mockWorldView),
  };
});

let root: Root | null = null;
let hostEl: HTMLDivElement | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  hostEl?.remove();
  hostEl = null;
});

function findByTestId(rootEl: Element | null, id: string): Element | null {
  if (!rootEl) return null;
  if (rootEl.getAttribute('data-testid') === id) return rootEl;
  for (const child of Array.from(rootEl.children)) {
    const hit = findByTestId(child, id);
    if (hit) return hit;
  }
  return null;
}

describe('ScanAnalysisOverlay', () => {
  it('throws when rendered outside ImperativeCameraProvider', () => {
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => {
      act(() => {
        root?.render(
          <ScanAnalysisOverlay
            state={{ pins: [], probeActive: false, cutHandle: null }}
            onDragCutOffset={() => undefined}
          />,
        );
      });
    }).toThrow(/ImperativeCameraProvider/i);
    spy.mockRestore();
  });

  it('tracks pin and section-cut handle screen coordinates across pan, zoom, and Top-locked Ortho', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const cam0: CameraState = {
      ...runtime.store.getCamera(),
      projection: 'perspective',
      position: { x: 0, y: -120, z: 90 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      zoom: 1,
    };
    runtime.store.setCamera(cam0);
    const vp = { width: 1280, height: 720 };

    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={cam0} viewport={vp}>
            <ScanAnalysisOverlay
              state={{
                pins: [
                  {
                    id: 'worst-pos',
                    positionMm: { x: 10, y: 5, z: 10 },
                    label: '+0.32 mm',
                    valueMm: 0.32,
                    kind: 'worst-pos',
                  },
                ],
                probeActive: false,
                cutHandle: {
                  originMm: { x: 0, y: 0, z: 10 },
                  normal: { x: 0, y: 0, z: 1 },
                  offsetMm: 10,
                  plane: 'XY',
                },
                directionHandle: {
                  originMm: { x: 0, y: 0, z: 0 },
                  dir: { x: 1, y: 0, z: 0 },
                  label: 'Pull +X',
                },
              }}
              onDragCutOffset={() => undefined}
            />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });
    const getPin = () => findByTestId(hostEl, 'scan-analysis-pin-worst-pos');
    const getHandle = () => findByTestId(hostEl, 'scan-analysis-cut-handle');
    const getDirBadge = () => findByTestId(hostEl, 'scan-analysis-dir-badge');
    expect(getPin()?.getAttribute('data-screen-x')).toBe('660.0');
    expect(getHandle()?.getAttribute('data-screen-x')).toBe('640.0');
    expect(getDirBadge()?.getAttribute('data-screen-x')).toBe('692.0');

    // Pan
    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 5, y: 0, z: 0 } });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('650.0');
    expect(getHandle()?.getAttribute('data-screen-x')).toBe('630.0');
    expect(getDirBadge()?.getAttribute('data-screen-x')).toBe('682.0');

    // Zoom
    act(() => {
      runtime.store.setCamera({ ...cam0, zoom: 2 });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('680.0');
    expect(getDirBadge()?.getAttribute('data-screen-x')).toBe('744.0');

    // Top-locked Ortho
    act(() => {
      runtime.store.setCamera({
        ...cam0,
        projection: 'orthographic',
        zoom: 1.5,
        position: { x: 0, y: 0, z: 200 },
      });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('670.0');
    expect(getHandle()?.getAttribute('data-screen-x')).toBe('640.0');
    expect(getDirBadge()?.getAttribute('data-screen-x')).toBe('718.0');
  });
});
