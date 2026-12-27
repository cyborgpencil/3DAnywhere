// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraState, NormalizedIntent, Vec3 } from '@3da/core';
import { attachCanvasInput, createInputNormalizer } from '@3da/input';
import { createMemoryProjectStorage } from '@3da/io';
import { ScanDraftNumberInput } from '../../../features/scan-mode/src/ui/ScanDraftNumberInput';
import { ImperativeCameraProvider } from '../camera/useCameraSelectors';
import { ViewportOverlayLayer, useViewportProjector } from '../camera/ViewportOverlayLayer';
import { createAppRuntime } from '../runtime';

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
  if (root) {
    act(() => {
      root?.unmount();
    });
  }
  root = null;
  hostEl?.remove();
  hostEl = null;
  vi.restoreAllMocks();
});

function ProbeCutHandle(props: { readonly origin: Vec3 }): ReactElement {
  const projector = useViewportProjector();
  const pt = projector.projectWorldToScreen(props.origin);
  return (
    <div
      data-testid="assist-cut-handle"
      data-gizmo-handle="true"
      data-screen-x={pt ? pt.x.toFixed(1) : ''}
      data-screen-y={pt ? pt.y.toFixed(1) : ''}
    />
  );
}

function makePointerEvent(type: string, pointerType: string, x: number, y: number): PointerEvent {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.defineProperty(ev, 'pointerId', { value: 7 });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  Object.defineProperty(ev, 'clientX', { value: x });
  Object.defineProperty(ev, 'clientY', { value: y });
  Object.defineProperty(ev, 'button', { value: 0 });
  Object.defineProperty(ev, 'buttons', { value: 1 });
  return ev;
}

function makeCanvasWithHandle(withGizmoAttr: boolean) {
  const canvas = document.createElement('div');
  canvas.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 752,
    height: 835,
    right: 752,
    bottom: 835,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const handle = document.createElement('div');
  if (withGizmoAttr) handle.setAttribute('data-gizmo-handle', 'true');
  canvas.appendChild(handle);
  document.body.appendChild(canvas);
  return { canvas, handle };
}

function findTestId(el: Element | null, id: string): Element | null {
  if (!el) return null;
  if (el.getAttribute('data-testid') === id) return el;
  for (const child of Array.from(el.children)) {
    const found = findTestId(child, id);
    if (found) return found;
  }
  return null;
}

describe('scanGizmoHandleSibling (R22 / Q-249 Assist)', () => {
  it('blocks canvas orbit intents only when a drag handle sets data-gizmo-handle="true"', () => {
    for (const withAttr of [true, false]) {
      const { canvas, handle } = makeCanvasWithHandle(withAttr);
      const intents: NormalizedIntent[] = [];
      const detach = attachCanvasInput({
        element: canvas,
        normalizer: createInputNormalizer({ hasActiveTool: () => false }),
        onIntent: (intent) => {
          intents.push(intent);
          return true;
        },
      });
      handle.dispatchEvent(makePointerEvent('pointerdown', 'touch', 100, 100));
      handle.dispatchEvent(makePointerEvent('pointermove', 'touch', 140, 120));
      handle.dispatchEvent(makePointerEvent('pointerup', 'touch', 140, 120));
      detach();
      canvas.remove();
      if (withAttr) expect(intents.length).toBe(0);
      else expect(intents.length).toBeGreaterThan(0);
    }
  });

  it('throws outside ImperativeCameraProvider and tracks pan, zoom, and Top-locked Ortho', () => {
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => {
      act(() => {
        root?.render(<ProbeCutHandle origin={{ x: 0, y: 0, z: 10 }} />);
      });
    }).toThrow(/ImperativeCameraProvider/i);
    errSpy.mockRestore();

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

    act(() => {
      root?.render(
        <ImperativeCameraProvider host={runtime.imperativeCamera}>
          <ViewportOverlayLayer fallbackCamera={cam0} viewport={{ width: 1280, height: 720 }}>
            <ProbeCutHandle origin={{ x: 10, y: 5, z: 10 }} />
          </ViewportOverlayLayer>
        </ImperativeCameraProvider>,
      );
    });
    const el = () => findTestId(hostEl, 'assist-cut-handle');
    expect(el()?.getAttribute('data-screen-x')).toBe('660.0');

    act(() => {
      runtime.store.setCamera({ ...cam0, target: { x: 5, y: 0, z: 0 } });
    });
    expect(el()?.getAttribute('data-screen-x')).toBe('650.0');

    act(() => {
      runtime.store.setCamera({ ...cam0, zoom: 2 });
    });
    expect(el()?.getAttribute('data-screen-x')).toBe('680.0');

    act(() => {
      runtime.store.setCamera({
        ...cam0,
        projection: 'orthographic',
        zoom: 1.5,
        position: { x: 0, y: 0, z: 200 },
      });
    });
    expect(el()?.getAttribute('data-screen-x')).toBe('670.0');
  });

  it('allows empty backspace draft and commits clamped value on blur or Enter via ScanDraftNumberInput', () => {
    const onCommit = vi.fn();
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
    act(() => {
      root?.render(
        <ScanDraftNumberInput
          value={0.25}
          min={0.01}
          max={50}
          step={0.05}
          ariaLabel="Tolerance (mm)"
          testId="assist-tol-input"
          onCommit={onCommit}
        />,
      );
    });
    const input = findTestId(hostEl, 'assist-tol-input') as HTMLInputElement;
    const setVal = (next: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, next);
    };
    act(() => {
      input.dispatchEvent(new FocusEvent('focus'));
      setVal('');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe('');
    expect(onCommit).not.toHaveBeenCalled();

    act(() => {
      setVal('999');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith(50);
    expect(input.value).toBe('50');
  });
});
