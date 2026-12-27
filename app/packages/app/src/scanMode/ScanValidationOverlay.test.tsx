// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraState, Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanValidationOverlay } from './ScanValidationOverlay';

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

describe('ScanValidationOverlay', () => {
  it('throws when rendered outside ImperativeCameraProvider', () => {
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const localRoot = createRoot(hostEl);
    root = localRoot;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(() => {
        act(() => {
          localRoot.render(
            <ScanValidationOverlay
              state={{ issues: [], activeIssueId: null }}
              onZoomToIssue={() => undefined}
            />,
          );
        });
      }).toThrow(/ImperativeCameraProvider/);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('tracks issue pin screen coordinates across pan, zoom, and Top-locked Ortho', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const cam0: CameraState = {
      ...runtime.store.getCamera(),
      projection: 'perspective',
      zoom: 1,
      position: { x: 0, y: 0, z: 200 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
    };
    runtime.store.setCamera(cam0);
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    const localRoot = createRoot(hostEl);
    root = localRoot;
    act(() => {
      localRoot.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={cam0} viewport={{ width: 1280, height: 720 }}>
            <ScanValidationOverlay
              state={{
                activeIssueId: 'b1:open',
                issues: [
                  {
                    id: 'b1:open',
                    bodyId: 'b1',
                    bodyName: 'Collar',
                    kind: 'open-boundary',
                    severity: 'error',
                    message: 'Collar: 4 open boundary edges.',
                    count: 4,
                    focusPointMm: { x: 10, y: 5, z: 0 },
                  },
                ],
              }}
              onZoomToIssue={() => undefined}
            />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });
    const getPin = () => findByTestId(hostEl, 'scan-val-pin-open-boundary');
    expect(getPin()?.getAttribute('data-gizmo-handle')).toBe('true');
    expect(getPin()?.getAttribute('data-screen-x')).toBe('660.0');

    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 5, y: 0, z: 0 } });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('650.0');

    act(() => {
      runtime.store.setCamera({ ...cam0, zoom: 2 });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('680.0');

    act(() => {
      runtime.store.setCamera({
        ...cam0,
        projection: 'orthographic',
        zoom: 1.5,
        position: { x: 0, y: 0, z: 200 },
      });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('670.0');
  });
});
