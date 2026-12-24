// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride, type CameraState, type Vec3 } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { createAppRuntime } from '../runtime';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer } from '../camera/ViewportOverlayLayer';
import { paramAddonLoader } from './paramAddonLoader';
import { useParamAddonSession } from './useParamAddonSession';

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

async function waitForTestId(root: HTMLElement, testId: string): Promise<HTMLElement> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    const el = walkByTestId(root, testId);
    if (el) return el as HTMLElement;
  }
  throw new Error(`Missing data-testid="${testId}"`);
}

function queryByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el as HTMLElement;
}

function readAnchor(root: HTMLElement, testId: string): { x: number; y: number } {
  const el = queryByTestId(root, testId);
  return {
    x: Number(el.getAttribute('data-anchor-x')),
    y: Number(el.getAttribute('data-anchor-y')),
  };
}

describe('ParamAddon overlay live camera sync inside ImperativeCameraProvider', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
    setFeatureFlagOverride('imperativeCameraOverlays', true);
    setFeatureFlagOverride('paramHooks', true);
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
  });

  function mountWithProviderBelowSession(
    definitionId: 'hook' | 'l-bracket' | 'vevor-hose-adapter-6in' | 'tophat-bracket',
  ) {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const initialCamera: CameraState = {
      ...runtime.store.getCamera(),
      projection: 'perspective',
      position: { x: 120, y: -120, z: 120 },
      target: { x: 0, y: 0, z: 0 },
      zoom: 2,
    };
    runtime.store.setCamera(initialCamera);

    let parentRenders = 0;
    let openPanel: ((defId?: string) => void) | null = null;

    function AboveProviderHost(): ReactNode {
      parentRenders += 1;
      const session = useParamAddonSession({
        runtime,
        doc: runtime.store.getDocument(),
        camera: initialCamera,
        viewport: { width: 1280, height: 720 },
        showToast: () => undefined,
      });
      openPanel = (defId?: string) => {
        session.openPanel(defId);
      };
      return (
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer
            fallbackCamera={initialCamera}
            viewport={{ width: 1280, height: 720 }}
          >
            {session.panelChrome}
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>
      );
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<AboveProviderHost />);
    });
    act(() => {
      openPanel?.(definitionId);
    });

    return {
      runtime,
      rootEl: container,
      getParentRenders: () => parentRenders,
      resetParentRenders: () => {
        parentRenders = 0;
      },
    };
  }

  it('tracks pan, zoom, and Top-locked Ortho moves on Parametric Hook callouts with 0 parent re-renders', async () => {
    await paramAddonLoader.load();
    const h = mountWithProviderBelowSession('hook');
    const overlay = await waitForTestId(h.rootEl, 'hook-ghost-callout-overlay');
    const layer = queryByTestId(h.rootEl, 'viewport-overlay-layer');
    expect(layer.contains(overlay)).toBe(true);

    h.resetParentRenders();
    const initialSpine = readAnchor(h.rootEl, 'hook-callout-spine');
    const initialEndA = readAnchor(h.rootEl, 'hook-callout-endA-radius');
    const initialEndB = readAnchor(h.rootEl, 'hook-callout-endB-radius');
    const initialDist = Math.hypot(initialEndB.x - initialEndA.x, initialEndB.y - initialEndA.y);

    // 1. Batched pan
    const cam0 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam0,
          position: { x: cam0.position.x + 25, y: cam0.position.y - 15, z: cam0.position.z },
          target: { x: cam0.target.x + 25, y: cam0.target.y - 15, z: cam0.target.z },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterPan = readAnchor(h.rootEl, 'hook-callout-spine');
    expect(afterPan.x).toBeCloseTo(initialSpine.x - 50, 1);
    expect(afterPan.y).toBeCloseTo(initialSpine.y - 30, 1);
    expect(h.getParentRenders()).toBe(0);

    // 2. Batched zoom
    const cam1 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera({ ...cam1, zoom: 4 }, { batch: true });
      h.runtime.store.flushCameraNotifications();
    });
    const zoomedA = readAnchor(h.rootEl, 'hook-callout-endA-radius');
    const zoomedB = readAnchor(h.rootEl, 'hook-callout-endB-radius');
    const zoomedDist = Math.hypot(zoomedB.x - zoomedA.x, zoomedB.y - zoomedA.y);
    expect(zoomedDist).toBeGreaterThan(initialDist * 1.5);
    expect(h.getParentRenders()).toBe(0);

    // 3. Batched Top-locked Ortho move
    const cam2 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam2,
          projection: 'orthographic',
          position: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 300 },
          target: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 0 },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterTopMove = readAnchor(h.rootEl, 'hook-callout-spine');
    expect(afterTopMove.x).not.toBeCloseTo(afterPan.x, 0);
    expect(afterTopMove.y).not.toBeCloseTo(afterPan.y, 0);
    expect(h.getParentRenders()).toBe(0);
  });

  it('tracks pan, zoom, and Top-locked Ortho moves on L-Bracket ghost badges with 0 parent re-renders', async () => {
    await paramAddonLoader.load();
    const h = mountWithProviderBelowSession('l-bracket');
    const overlay = await waitForTestId(h.rootEl, 'lbracket-ghost-overlay');
    const layer = queryByTestId(h.rootEl, 'viewport-overlay-layer');
    expect(layer.contains(overlay)).toBe(true);

    h.resetParentRenders();
    const initialA = readAnchor(h.rootEl, 'lbracket-ghost-badge-a');
    const initialB = readAnchor(h.rootEl, 'lbracket-ghost-badge-b');
    const initialDist = Math.hypot(initialB.x - initialA.x, initialB.y - initialA.y);

    // 1. Batched pan
    const cam0 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam0,
          position: { x: cam0.position.x + 20, y: cam0.position.y + 10, z: cam0.position.z },
          target: { x: cam0.target.x + 20, y: cam0.target.y + 10, z: cam0.target.z },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterPanB = readAnchor(h.rootEl, 'lbracket-ghost-badge-b');
    expect(afterPanB.x).toBeCloseTo(initialB.x - 40, 1);
    expect(afterPanB.y).toBeCloseTo(initialB.y + 20, 1);
    expect(h.getParentRenders()).toBe(0);

    // 2. Batched zoom
    const cam1 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera({ ...cam1, zoom: 3.5 }, { batch: true });
      h.runtime.store.flushCameraNotifications();
    });
    const zoomedA = readAnchor(h.rootEl, 'lbracket-ghost-badge-a');
    const zoomedB = readAnchor(h.rootEl, 'lbracket-ghost-badge-b');
    expect(Math.hypot(zoomedB.x - zoomedA.x, zoomedB.y - zoomedA.y)).toBeGreaterThan(
      initialDist * 1.5,
    );
    expect(h.getParentRenders()).toBe(0);

    // 3. Batched Top-locked Ortho move
    const cam2 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam2,
          projection: 'orthographic',
          position: { x: cam2.target.x + 18, y: cam2.target.y - 12, z: 300 },
          target: { x: cam2.target.x + 18, y: cam2.target.y - 12, z: 0 },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterTopB = readAnchor(h.rootEl, 'lbracket-ghost-badge-b');
    expect(afterTopB.x).not.toBeCloseTo(afterPanB.x, 0);
    expect(afterTopB.y).not.toBeCloseTo(afterPanB.y, 0);
    expect(h.getParentRenders()).toBe(0);
  });

  it('tracks pan, zoom, and Top-locked Ortho moves on 6in VEVOR Hose Adapter callouts with 0 parent re-renders', async () => {
    await paramAddonLoader.load();
    const h = mountWithProviderBelowSession('vevor-hose-adapter-6in');
    const overlay = await waitForTestId(h.rootEl, 'hose-adapter-ghost-callout-overlay');
    const layer = queryByTestId(h.rootEl, 'viewport-overlay-layer');
    expect(layer.contains(overlay)).toBe(true);

    h.resetParentRenders();
    const initialSpigot = readAnchor(h.rootEl, 'hose-adapter-callout-spigot-tip');
    const initialFlange = readAnchor(h.rootEl, 'hose-adapter-callout-flange');
    const initialDist = Math.hypot(
      initialFlange.x - initialSpigot.x,
      initialFlange.y - initialSpigot.y,
    );

    // 1. Batched pan
    const cam0 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam0,
          position: { x: cam0.position.x + 25, y: cam0.position.y - 15, z: cam0.position.z },
          target: { x: cam0.target.x + 25, y: cam0.target.y - 15, z: cam0.target.z },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterPan = readAnchor(h.rootEl, 'hose-adapter-callout-spigot-tip');
    expect(afterPan.x).toBeCloseTo(initialSpigot.x - 50, 1);
    expect(afterPan.y).toBeCloseTo(initialSpigot.y - 30, 1);
    expect(h.getParentRenders()).toBe(0);

    // 2. Batched zoom
    const cam1 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera({ ...cam1, zoom: 4 }, { batch: true });
      h.runtime.store.flushCameraNotifications();
    });
    const zoomedSpigot = readAnchor(h.rootEl, 'hose-adapter-callout-spigot-tip');
    const zoomedFlange = readAnchor(h.rootEl, 'hose-adapter-callout-flange');
    expect(
      Math.hypot(zoomedFlange.x - zoomedSpigot.x, zoomedFlange.y - zoomedSpigot.y),
    ).toBeGreaterThan(initialDist * 1.5);
    expect(h.getParentRenders()).toBe(0);

    // 3. Batched Top-locked Ortho move
    const cam2 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam2,
          projection: 'orthographic',
          position: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 300 },
          target: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 0 },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterTopMove = readAnchor(h.rootEl, 'hose-adapter-callout-spigot-tip');
    expect(afterTopMove.x).not.toBeCloseTo(afterPan.x, 0);
    expect(afterTopMove.y).not.toBeCloseTo(afterPan.y, 0);
    expect(h.getParentRenders()).toBe(0);
  });

  it('tracks pan, zoom, and Top-locked Ortho moves on the Tophat yellow highlight and callout with 0 parent re-renders', async () => {
    await paramAddonLoader.load();
    const h = mountWithProviderBelowSession('tophat-bracket');
    const field = await waitForTestId(h.rootEl, 'param-addon-field-bottomHoleDia');
    act(() => {
      field.focus();
    });
    const overlay = await waitForTestId(h.rootEl, 'tophat-ghost-overlay');
    const layer = queryByTestId(h.rootEl, 'viewport-overlay-layer');
    expect(layer.contains(overlay)).toBe(true);
    const hl = queryByTestId(h.rootEl, 'tophat-highlight');
    expect(hl.getAttribute('fill')).toBe('#facc15');
    expect(hl.getAttribute('opacity')).toBe('0.4');

    h.resetParentRenders();
    const firstShapePoint = (): { x: number; y: number } => {
      const pts = queryByTestId(h.rootEl, 'tophat-highlight-shape').getAttribute('points') ?? '';
      const [x, y] = (pts.split(' ')[0] ?? '0,0').split(',').map(Number);
      return { x: x ?? 0, y: y ?? 0 };
    };
    const initial = readAnchor(h.rootEl, 'tophat-active-callout');
    const initialShape = firstShapePoint();
    const shapeSpan = (): number => {
      const pts = (queryByTestId(h.rootEl, 'tophat-highlight-shape').getAttribute('points') ?? '')
        .split(' ')
        .map((p) => p.split(',').map(Number));
      const a = pts[0] ?? [0, 0];
      const c = pts[2] ?? [0, 0];
      return Math.hypot((c[0] ?? 0) - (a[0] ?? 0), (c[1] ?? 0) - (a[1] ?? 0));
    };
    const spanBefore = shapeSpan();

    // 1. Batched pan
    const cam0 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam0,
          position: { x: cam0.position.x + 25, y: cam0.position.y - 15, z: cam0.position.z },
          target: { x: cam0.target.x + 25, y: cam0.target.y - 15, z: cam0.target.z },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterPan = readAnchor(h.rootEl, 'tophat-active-callout');
    expect(afterPan.x).toBeCloseTo(initial.x - 50, 1);
    expect(afterPan.y).toBeCloseTo(initial.y - 30, 1);
    expect(firstShapePoint().x).toBeCloseTo(initialShape.x - 50, 1);
    expect(h.getParentRenders()).toBe(0);

    // 2. Batched zoom
    const cam1 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera({ ...cam1, zoom: 4 }, { batch: true });
      h.runtime.store.flushCameraNotifications();
    });
    const spanAfter = shapeSpan();
    expect(spanAfter).toBeGreaterThan(spanBefore * 1.8);
    expect(h.getParentRenders()).toBe(0);

    // 3. Batched Top-locked Ortho move
    const cam2 = h.runtime.store.getCamera();
    act(() => {
      h.runtime.store.setCamera(
        {
          ...cam2,
          projection: 'orthographic',
          position: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 300 },
          target: { x: cam2.target.x - 10, y: cam2.target.y + 12, z: 0 },
        },
        { batch: true },
      );
      h.runtime.store.flushCameraNotifications();
    });
    const afterTop = readAnchor(h.rootEl, 'tophat-active-callout');
    expect(afterTop.x).not.toBeCloseTo(afterPan.x, 0);
    expect(afterTop.y).not.toBeCloseTo(afterPan.y, 0);
    expect(h.getParentRenders()).toBe(0);
  });
});
