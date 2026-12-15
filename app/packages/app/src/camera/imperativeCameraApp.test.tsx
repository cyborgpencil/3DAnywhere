// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { createMemoryProjectStorage } from '@3da/io';
import { App } from '../App';
import { createPwaUpdateController, type RegisterSwFn } from '../pwaUpdate';
import { createAppRuntime, type AppRuntime } from '../runtime';
import { ImperativeCameraProvider, useDiscreteCameraState } from './useCameraSelectors';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function DiscreteProbe(props: {
  readonly runtime: AppRuntime;
  readonly onRender: (state: ReturnType<typeof useDiscreteCameraState>) => void;
}) {
  const discrete = useDiscreteCameraState(props.runtime, { x: 0, y: 0, z: 1 });
  props.onRender(discrete);
  return <span data-projection={discrete.projection}>{discrete.viewMode}</span>;
}

describe('P3-A imperative camera React isolation', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    resetFeatureFlags();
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

  it('useDiscreteCameraState ignores continuous pan/zoom/orbit and fires on projection or viewMode changes', () => {
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const renders: ReturnType<typeof useDiscreteCameraState>[] = [];

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <DiscreteProbe runtime={runtime} onRender={(s) => renders.push(s)} />
        </ImperativeCameraProvider>,
      );
    });

    expect(renders.length).toBe(1);
    const cam0 = runtime.store.getCamera();

    act(() => {
      runtime.store.setCamera(
        {
          ...cam0,
          zoom: cam0.zoom * 1.4,
          position: { x: cam0.position.x + 12, y: cam0.position.y - 8, z: cam0.position.z },
          target: { x: cam0.target.x + 12, y: cam0.target.y - 8, z: cam0.target.z },
        },
        { batch: true },
      );
      runtime.store.flushCameraNotifications();
    });

    expect(renders.length).toBe(1);

    act(() => {
      const cur = runtime.store.getCamera();
      runtime.store.setCamera({
        ...cur,
        position: { x: cur.target.x + 80, y: cur.target.y - 80, z: cur.target.z + 90 },
      });
    });

    expect(renders.length).toBe(2);
    expect(renders[1]?.viewMode).toBe('3d-view');

    act(() => {
      runtime.store.setCamera({
        ...runtime.store.getCamera(),
        projection: 'perspective',
      });
    });

    expect(renders.length).toBe(3);
    expect(renders[2]?.projection).toBe('perspective');
  });

  it('keeps App at 0 re-renders during continuous camera moves when imperativeCameraOverlays is enabled', async () => {
    setFeatureFlagOverride('imperativeCameraOverlays', true);
    const runtime = createAppRuntime({ storage: createMemoryProjectStorage() });
    const registerSW = vi.fn<RegisterSwFn>(() =>
      vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    );
    const controller = createPwaUpdateController({
      registerSW,
      saveBeforeReload: () => Promise.resolve(),
      reload: () => undefined,
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<App controller={controller} runtime={runtime} />);
    });
    await flushMicrotasks();

    act(() => {
      runtime.store.setCamera({
        ...runtime.store.getCamera(),
        position: { x: 100, y: -100, z: 120 },
        target: { x: 0, y: 0, z: 0 },
      });
    });

    runtime.resetAppRenderCount();
    runtime.imperativeCamera.resetStats();
    const beforeRenders = runtime.getAppRenderCount();
    const cam0 = runtime.store.getCamera();

    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        runtime.store.setCamera(
          {
            ...cam0,
            zoom: cam0.zoom * (1 + i * 0.05),
            position: {
              x: cam0.position.x + i * 2,
              y: cam0.position.y - i * 1.5,
              z: cam0.position.z,
            },
          },
          { batch: true },
        );
        runtime.store.flushCameraNotifications();
      }
    });

    expect(runtime.getAppRenderCount() - beforeRenders).toBe(0);
    expect(runtime.imperativeCamera.getStats().framePasses).toBe(5);

    act(() => {
      runtime.store.setCamera({
        ...runtime.store.getCamera(),
        projection: 'perspective',
      });
    });

    expect(runtime.getAppRenderCount()).toBeGreaterThan(beforeRenders);
  });
});
