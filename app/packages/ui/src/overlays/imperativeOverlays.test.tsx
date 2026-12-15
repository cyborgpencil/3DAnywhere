// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultCamera,
  createDocumentStore,
  createImperativeCameraHost,
  resetFeatureFlags,
  setFeatureFlagOverride,
} from '@3da/core';
import { CanvasOverlays } from './CanvasOverlays';
import { SketchMoveGizmo } from './SketchMoveGizmo';
import { MoveGizmoOverlay } from '../model/MoveGizmoOverlay';
import { ViewCubeCluster } from '../view-cube/ViewCubeCluster';

function findByTestId(root: Element | null, id: string): HTMLElement | null {
  if (!root) return null;
  if (root.getAttribute('data-testid') === id) return root as HTMLElement;
  for (let i = 0; i < root.children.length; i += 1) {
    const found = findByTestId(root.children[i] ?? null, id);
    if (found) return found;
  }
  return null;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('imperative P3-A overlays and ViewCube leaf', () => {
  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    setFeatureFlagOverride('imperativeCameraOverlays', true);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
    resetFeatureFlags();
  });

  it('reprojects CanvasOverlays & SketchMoveGizmo DOM nodes on camera frame passes with zero parent renders', () => {
    const store = createDocumentStore();
    const camHost = createImperativeCameraHost(store);
    const parentRenderSpy = vi.fn();

    function Wrapper() {
      parentRenderSpy();
      return (
        <>
          <CanvasOverlays
            profileTags={[]}
            staticDimensions={[
              {
                id: 'd1',
                text: '40 mm',
                posPx: { x: 100, y: 100 },
                anchorMm: { x: 10, y: 5 },
                locked: true,
                reference: false,
              },
            ]}
            liveFields={[]}
            openEndBadges={[]}
            selectedNodePosPx={null}
            imperativeProjection={{
              host: camHost,
              projectAnchor: (pt, cam) => ({ x: pt.x * 10 * cam.zoom, y: pt.y * 10 * cam.zoom }),
            }}
            editingFieldKey={null}
            editingBuffer=""
            onTapField={vi.fn()}
          />
          <SketchMoveGizmo
            open
            visible
            pivotMm={{ x: 10, y: 5 }}
            deltaMm={{ x: 0, y: 0 }}
            camera={camHost.getCamera()}
            viewport={{ width: 1280, height: 720 }}
            imperativeCamera={camHost}
            projectWithCamera={(pt, cam) => ({ x: pt.x * 10 * cam.zoom, y: pt.y * 10 * cam.zoom })}
            onDragDelta={vi.fn()}
          />
        </>
      );
    }

    act(() => {
      root?.render(<Wrapper />);
    });
    expect(parentRenderSpy).toHaveBeenCalledTimes(1);

    const dimEl = findByTestId(host, 'dim-label-d1');
    expect(dimEl).not.toBeNull();
    expect(Number.parseFloat(dimEl?.style.left ?? '')).toBe(100);
    expect(Number.parseFloat(dimEl?.style.top ?? '')).toBe(50);

    act(() => {
      store.setCamera({ ...createDefaultCamera(), zoom: 2 });
    });

    expect(parentRenderSpy).toHaveBeenCalledTimes(1);
    expect(Number.parseFloat(dimEl?.style.left ?? '')).toBe(200);
    expect(Number.parseFloat(dimEl?.style.top ?? '')).toBe(100);

    const gizmoOrigin = findByTestId(host, 'move-gizmo-origin');
    const group = gizmoOrigin?.parentElement;
    expect(group?.getAttribute('transform')).toBe('translate(100.00 50.00)');
    camHost.dispose();
  });

  it('syncs MoveGizmoOverlay attributes/labels and ViewCube rotation leaf with zero parent renders', () => {
    const store = createDocumentStore();
    const camHost = createImperativeCameraHost(store);
    const parentRenderSpy = vi.fn();

    function Wrapper() {
      parentRenderSpy();
      return (
        <>
          <MoveGizmoOverlay
            active
            mode="move"
            hoveredHandle={null}
            activeHandle={null}
            labels={[
              { axis: 'x', x: 120, y: 200, visible: true, highlighted: false },
              { axis: 'y', x: 100, y: 160, visible: true, highlighted: false },
              { axis: 'z', x: 100, y: 180, visible: true, highlighted: false },
            ]}
            readout={{ x: 140, y: 210, badge: 'X', valueText: '10 mm' }}
            anchors={{
              centerX: 100,
              centerY: 200,
              xTipX: 140,
              xTipY: 200,
              yTipX: 100,
              yTipY: 160,
              zTipX: 100,
              zTipY: 180,
              planeXyX: 115,
              planeXyY: 185,
            }}
            viewport={{ width: 1280, height: 720 }}
            onHoverPointer={vi.fn()}
            onHoverEnd={vi.fn()}
            onDragStart={() => false}
            onDragMove={vi.fn()}
            onDragEnd={vi.fn()}
            onRightClickCancel={vi.fn()}
            imperativeSync={{
              host: camHost,
              project: (cam) => ({
                labels: [
                  { axis: 'x', x: 120 * cam.zoom, y: 200, visible: true, highlighted: false },
                  { axis: 'y', x: 100, y: 160, visible: true, highlighted: false },
                  { axis: 'z', x: 100, y: 180, visible: true, highlighted: false },
                ],
                anchors: {
                  centerX: 100 * cam.zoom,
                  centerY: 200,
                  xTipX: 140 * cam.zoom,
                  xTipY: 200,
                  yTipX: 100,
                  yTipY: 160,
                  zTipX: 100,
                  zTipY: 180,
                  planeXyX: 115,
                  planeXyY: 185,
                },
                readoutPos: { x: 150 * cam.zoom, y: 220 },
              }),
            }}
          />
          <ViewCubeCluster
            viewport={{ width: 1280, height: 720 }}
            camera={camHost.getCamera()}
            lockedFace={null}
            onFacePick={vi.fn()}
            onOrbitDrag={vi.fn()}
            imperativeCamera={camHost}
          />
        </>
      );
    }

    act(() => {
      root?.render(<Wrapper />);
    });
    expect(parentRenderSpy).toHaveBeenCalledTimes(1);

    const vcube = findByTestId(host, 'view-cube');
    const beforeKey = vcube?.getAttribute('data-rotation-key');

    act(() => {
      store.setCamera({
        ...createDefaultCamera(),
        position: { x: -120, y: 80, z: 140 },
        zoom: 2,
      });
    });

    expect(parentRenderSpy).toHaveBeenCalledTimes(1);
    const layer = findByTestId(host, 'move-gizmo-layer');
    expect(layer?.getAttribute('data-center-x')).toBe('200');
    expect(layer?.getAttribute('data-x-tip-x')).toBe('280');
    const chip = findByTestId(host, 'move-readout-chip');
    expect(chip?.style.left).toBe('300px');
    expect(vcube?.getAttribute('data-rotation-key')).not.toBe(beforeKey);
    camHost.dispose();
  });
});
