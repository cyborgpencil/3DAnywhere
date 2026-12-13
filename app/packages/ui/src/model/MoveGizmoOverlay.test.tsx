// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isGizmoCameraLocked, resetGizmoCameraLocks } from '@3da/core';
import { MoveGizmoOverlay, type MoveGizmoOverlayProps } from './MoveGizmoOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function firePointer(el: Element, type: string, x: number, y: number, pointerId = 7): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'pointerType', { value: 'touch' });
  act(() => {
    el.dispatchEvent(event);
  });
}

function makeBaseProps(over: Partial<MoveGizmoOverlayProps>): MoveGizmoOverlayProps {
  return {
    active: true,
    hoveredHandle: null,
    activeHandle: null,
    labels: [],
    readout: null,
    viewport: { width: 752, height: 835 },
    onHoverPointer: vi.fn(),
    onHoverEnd: vi.fn(),
    onDragStart: vi.fn(() => false),
    onDragMove: vi.fn(),
    onDragEnd: vi.fn(),
    onRightClickCancel: vi.fn(),
    ...over,
  };
}

describe('MoveGizmoOverlay native pointer & camera lock', () => {
  let root: Root | null = null;
  let canvasParent: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    canvasParent?.remove();
    root = null;
    canvasParent = null;
    resetGizmoCameraLocks();
  });

  function mount(over: Partial<MoveGizmoOverlayProps>) {
    canvasParent = document.createElement('div');
    document.body.append(canvasParent);
    const parentDown = vi.fn();
    const parentMove = vi.fn();
    canvasParent.addEventListener('pointerdown', parentDown);
    canvasParent.addEventListener('pointermove', parentMove);

    const mountPoint = document.createElement('div');
    canvasParent.append(mountPoint);
    root = createRoot(mountPoint);

    const renderWith = (patch: Partial<MoveGizmoOverlayProps>) => {
      act(() => {
        root?.render(<MoveGizmoOverlay {...makeBaseProps({ ...over, ...patch })} />);
      });
    };
    renderWith({});

    const layer = mountPoint.firstElementChild;
    if (!(layer instanceof HTMLDivElement)) {
      throw new Error('move-gizmo-layer not mounted');
    }
    return { layer, parentDown, parentMove, renderWith };
  }

  it('stops native propagation before parent canvas listener and locks camera on handle drag', () => {
    const onDragMove = vi.fn();
    const onDragEnd = vi.fn();
    const { layer, parentDown, parentMove } = mount({
      onDragStart: () => true,
      onDragMove,
      onDragEnd,
    });

    firePointer(layer, 'pointerdown', 200, 220);
    expect(isGizmoCameraLocked()).toBe(true);
    expect(parentDown).not.toHaveBeenCalled();

    firePointer(layer, 'pointermove', 250, 220);
    expect(parentMove).not.toHaveBeenCalled();
    expect(onDragMove).toHaveBeenCalledTimes(1);

    firePointer(layer, 'pointerup', 250, 220);
    expect(isGizmoCameraLocked()).toBe(false);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });

  it('unlocks camera on pointercancel, lostpointercapture, Escape reset (activeHandle -> null), and unmount', () => {
    let activeHandle: string | null = 'axis-x';
    const onDragEnd = vi.fn();
    const { layer, renderWith } = mount({
      activeHandle,
      onDragStart: () => true,
      onDragEnd,
    });

    // Pointer cancel unlocks immediately
    firePointer(layer, 'pointerdown', 100, 100, 1);
    expect(isGizmoCameraLocked()).toBe(true);
    firePointer(layer, 'pointercancel', 100, 100, 1);
    expect(isGizmoCameraLocked()).toBe(false);

    // Lost pointer capture unlocks immediately
    firePointer(layer, 'pointerdown', 100, 100, 2);
    expect(isGizmoCameraLocked()).toBe(true);
    act(() => {
      layer.dispatchEvent(new Event('lostpointercapture', { bubbles: false }));
    });
    expect(isGizmoCameraLocked()).toBe(false);

    // Escape cancel clears activeHandle -> null and unlocks without getting stuck
    firePointer(layer, 'pointerdown', 100, 100, 3);
    expect(isGizmoCameraLocked()).toBe(true);
    activeHandle = null;
    renderWith({ activeHandle });
    expect(isGizmoCameraLocked()).toBe(false);

    // Unmount mid-drag also cleans up the lock
    firePointer(layer, 'pointerdown', 100, 100, 4);
    expect(isGizmoCameraLocked()).toBe(true);
    act(() => {
      root?.unmount();
    });
    root = null;
    expect(isGizmoCameraLocked()).toBe(false);
  });

  it('lets empty-space presses bubble to parent canvas and keeps camera unlocked', () => {
    const onCanvasTap = vi.fn();
    const { layer, parentDown, parentMove } = mount({
      mode: 'scale',
      onDragStart: () => false,
      onCanvasTap,
    });

    expect(layer.dataset.gizmoMode).toBe('scale');
    firePointer(layer, 'pointerdown', 40, 40, 9);
    expect(isGizmoCameraLocked()).toBe(false);
    expect(parentDown).toHaveBeenCalledTimes(1);

    firePointer(layer, 'pointerup', 42, 41, 9);
    expect(onCanvasTap).toHaveBeenCalledTimes(1);
    expect(onCanvasTap).toHaveBeenCalledWith({ x: 42, y: 41 }, 'replace');

    // Dragging > 6 px orbits/boxes without triggering body tap
    onCanvasTap.mockClear();
    firePointer(layer, 'pointerdown', 40, 40, 10);
    firePointer(layer, 'pointermove', 80, 60, 10);
    expect(parentMove).toHaveBeenCalledTimes(1);
    firePointer(layer, 'pointerup', 80, 60, 10);
    expect(onCanvasTap).not.toHaveBeenCalled();
  });
});
