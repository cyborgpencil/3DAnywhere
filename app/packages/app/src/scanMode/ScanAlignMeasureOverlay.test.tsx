// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraState, Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import type { ScanViewportOverlayState } from '../../../features/scan-mode/src/useScanAlignMeasureActions';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';
import { ScanAlignMeasureOverlay } from './ScanAlignMeasureOverlay';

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

function makeOverlayState(): ScanViewportOverlayState {
  return {
    activeTool: 'measure',
    datumOriginMm: { x: 10, y: 20, z: 0 },
    datumFrame: {
      originMm: { x: 10, y: 20, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 1, z: 0 },
      zAxis: { x: 0, y: 0, z: 1 },
    },
    datumPicks: [{ label: 'P1', point: { x: 10, y: 20, z: 0 } }],
    measurePicks: [],
    pinnedMeasures: [
      {
        id: 'm1',
        kind: 'distance',
        label: 'Dist 20.00 mm',
        valueMmOrDeg: 20,
        anchorMm: { x: 10, y: 20, z: 0 },
        pointsMm: [
          { x: 0, y: 20, z: 0 },
          { x: 20, y: 20, z: 0 },
        ],
      },
    ],
    gapPair: null,
    pickingActive: false,
    sliceHandle: {
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      offsetMm: 10,
    },
    sliceLoops3D: [],
    sliceOpenChains3D: [],
    registerPairs: [
      {
        id: 'p1',
        movingPtMm: { x: 20, y: 0, z: 0 },
        fixedPtMm: { x: 0, y: 0, z: 0 },
      },
    ],
    primitivePreview: {
      kind: 'cylinder',
      originMm: { x: 0, y: 10, z: 5 },
      axis: { x: 0, y: 0, z: 1 },
      radiusMm: 10,
      diameterMm: 20,
      heightMm: 20,
      rmsErrorMm: 0.02,
      maxErrorMm: 0.04,
      inlierPct: 98,
      inlierCount: 40,
    },
  };
}

describe('ScanAlignMeasureOverlay (R22 fail-fast & live camera sync)', () => {
  it('throws in test when rendered outside <ImperativeCameraProvider>', () => {
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => {
      act(() => {
        root?.render(
          <ScanAlignMeasureOverlay
            state={makeOverlayState()}
            onPickRay={vi.fn()}
            onDragSliceOffset={vi.fn()}
          />,
        );
      });
    }).toThrow(/ImperativeCameraProvider/i);
    errSpy.mockRestore();
  });

  it('updates pinned badge & slice handle screen coordinates after pan, zoom, and Top-locked Ortho', () => {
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
            <ScanAlignMeasureOverlay
              state={makeOverlayState()}
              onPickRay={vi.fn()}
              onDragSliceOffset={vi.fn()}
            />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });

    const findByTestId = (rootEl: Element | null, id: string): Element | null => {
      if (!rootEl) return null;
      if (rootEl.getAttribute('data-testid') === id) return rootEl;
      for (const child of Array.from(rootEl.children)) {
        const hit = findByTestId(child, id);
        if (hit) return hit;
      }
      return null;
    };
    const getPin = () => findByTestId(hostEl, 'scan-measure-pin-m1');
    const getHandle = () => findByTestId(hostEl, 'scan-slice-normal-handle');
    const getRegM1 = () => findByTestId(hostEl, 'scan-reg-pin-m1');
    const getPrimPin = () => findByTestId(hostEl, 'scan-prim-center-pin');

    expect(getPin()?.getAttribute('data-screen-x')).toBe('660.0');
    expect(getPin()?.getAttribute('data-screen-y')).toBe('320.0');
    expect(getHandle()?.getAttribute('data-screen-x')).toBe('640.0');
    expect(getRegM1()?.getAttribute('data-screen-x')).toBe('680.0');
    expect(getPrimPin()?.getAttribute('data-screen-y')).toBe('340.0');

    // Pan camera target.
    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 10, y: 5, z: 0 } });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('640.0');
    expect(getPin()?.getAttribute('data-screen-y')).toBe('330.0');
    expect(getRegM1()?.getAttribute('data-screen-x')).toBe('660.0');
    expect(getPrimPin()?.getAttribute('data-screen-y')).toBe('350.0');

    // Zoom 2x.
    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 10, y: 5, z: 0 }, zoom: 2 });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('640.0');
    expect(getPin()?.getAttribute('data-screen-y')).toBe('300.0');
    expect(getHandle()?.getAttribute('data-screen-x')).toBe('600.0');
    expect(getRegM1()?.getAttribute('data-screen-x')).toBe('680.0');

    // Top-locked Ortho.
    act(() => {
      runtime.store.setCamera({
        ...cam0,
        projection: 'orthographic',
        position: { x: 0, y: 0, z: 200 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        zoom: 1.5,
      });
    });
    expect(getPin()?.getAttribute('data-screen-x')).toBe('670.0');
    expect(getPin()?.getAttribute('data-screen-y')).toBe('300.0');
    expect(getRegM1()?.getAttribute('data-screen-x')).toBe('700.0');
    expect(getPrimPin()?.getAttribute('data-screen-y')).toBe('330.0');
  });

  it('updates Phase 6 symmetry, multi-section, cone, sphere & torus badges after pan, zoom & Top-locked Ortho', () => {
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

    const findByTestId = (rootEl: Element | null, id: string): Element | null => {
      if (!rootEl) return null;
      if (rootEl.getAttribute('data-testid') === id) return rootEl;
      for (const child of Array.from(rootEl.children)) {
        const hit = findByTestId(child, id);
        if (hit) return hit;
      }
      return null;
    };

    const renderWithPrim = (primitivePreview: ScanViewportOverlayState['primitivePreview']) => {
      const state: ScanViewportOverlayState = {
        ...makeOverlayState(),
        symmetryPreview: {
          plane: {
            originMm: { x: 10, y: 0, z: 0 },
            normal: { x: 1, y: 0, z: 0 },
            xAxis: { x: 0, y: 1, z: 0 },
            yAxis: { x: 0, y: 0, z: 1 },
          },
          rmsErrorMm: 0.12,
        },
        multiSectionBadge: { anchorMm: { x: 0, y: 10, z: 5 }, label: '4 planes · 8 loops' },
        primitivePreview,
      };
      act(() => {
        root?.render(
          <ImperativeCameraProvider host={runtime.imperativeCamera}>
            <ViewportOverlayLayer fallbackCamera={cam0} viewport={vp}>
              <ScanAlignMeasureOverlay
                state={state}
                onPickRay={vi.fn()}
                onDragSliceOffset={vi.fn()}
              />
            </ViewportOverlayLayer>
          </ImperativeCameraProvider>,
        );
      });
    };

    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);

    renderWithPrim({
      kind: 'cone',
      originMm: { x: 0, y: 0, z: 10 },
      apexMm: { x: -5, y: 15, z: 25 },
      axis: { x: 0, y: 0, z: 1 },
      halfAngleDeg: 18,
      minRadiusMm: 4,
      maxRadiusMm: 10,
      heightMm: 16,
      rmsErrorMm: 0.03,
      maxErrorMm: 0.05,
      inlierPct: 95,
      inlierCount: 30,
    });
    expect(findByTestId(hostEl, 'scan-symmetry-badge')?.getAttribute('data-screen-x')).toBe(
      '660.0',
    );
    expect(findByTestId(hostEl, 'scan-multisection-badge')?.getAttribute('data-screen-y')).toBe(
      '340.0',
    );
    expect(findByTestId(hostEl, 'scan-prim-cone-pin')?.getAttribute('data-screen-x')).toBe('630.0');

    // Pan + Zoom + Top-locked Ortho.
    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 5, y: 5, z: 0 }, zoom: 2 });
    });
    expect(findByTestId(hostEl, 'scan-symmetry-badge')?.getAttribute('data-screen-x')).toBe(
      '660.0',
    );
    expect(findByTestId(hostEl, 'scan-multisection-badge')?.getAttribute('data-screen-y')).toBe(
      '340.0',
    );
    expect(findByTestId(hostEl, 'scan-prim-cone-pin')?.getAttribute('data-screen-x')).toBe('600.0');

    act(() => {
      runtime.store.setCamera({
        ...cam0,
        projection: 'orthographic',
        position: { x: 0, y: 0, z: 200 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
        zoom: 1.5,
      });
    });
    expect(findByTestId(hostEl, 'scan-symmetry-badge')?.getAttribute('data-screen-x')).toBe(
      '670.0',
    );
    expect(findByTestId(hostEl, 'scan-multisection-badge')?.getAttribute('data-screen-y')).toBe(
      '330.0',
    );
    expect(findByTestId(hostEl, 'scan-prim-cone-pin')?.getAttribute('data-screen-x')).toBe('625.0');

    // Verify sphere & torus badges track live camera too.
    renderWithPrim({
      kind: 'sphere',
      centerMm: { x: 10, y: 0, z: 0 },
      radiusMm: 8,
      diameterMm: 16,
      rmsErrorMm: 0.02,
      maxErrorMm: 0.04,
      inlierPct: 99,
      inlierCount: 50,
    });
    expect(findByTestId(hostEl, 'scan-prim-sphere-pin')?.getAttribute('data-screen-x')).toBe(
      '670.0',
    );

    renderWithPrim({
      kind: 'torus',
      centerMm: { x: -10, y: 0, z: 0 },
      axis: { x: 0, y: 0, z: 1 },
      majorRadiusMm: 14,
      minorRadiusMm: 3,
      rmsErrorMm: 0.04,
      maxErrorMm: 0.08,
      inlierPct: 97,
      inlierCount: 60,
    });
    expect(findByTestId(hostEl, 'scan-prim-torus-pin')?.getAttribute('data-screen-x')).toBe(
      '610.0',
    );
  });
});
