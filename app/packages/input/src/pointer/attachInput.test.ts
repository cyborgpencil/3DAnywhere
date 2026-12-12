// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { NormalizedIntent } from '@3da/core';
import { attachCanvasInput, createInputNormalizer } from '../index';

function dispatchPointer(
  el: HTMLElement,
  type: string,
  init: {
    pointerId?: number;
    pointerType?: string;
    clientX?: number;
    clientY?: number;
    button?: number;
    buttons?: number;
  },
): void {
  const EventCtor =
    typeof window.PointerEvent === 'function' ? window.PointerEvent : window.MouseEvent;
  const event = new EventCtor(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
    button: init.button ?? 0,
    buttons: init.buttons ?? 0,
  });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' });
  el.dispatchEvent(event);
}

describe('attachCanvasInput', () => {
  it('translates DOM PointerEvents, WheelEvents, and KeyboardEvents into NormalizedIntents and cleans up', () => {
    const canvas = document.createElement('div');
    canvas.getBoundingClientRect = () => ({
      left: 10,
      top: 20,
      width: 400,
      height: 400,
      right: 410,
      bottom: 420,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    });
    document.body.appendChild(canvas);

    const intents: NormalizedIntent[] = [];
    const devices: string[] = [];
    const onPointerFrame = vi.fn();
    const detach = attachCanvasInput({
      element: canvas,
      normalizer: createInputNormalizer(),
      onIntent: (intent) => {
        intents.push(intent);
        return undefined;
      },
      keyTarget: window,
      onPointerFrame,
      onDeviceChange: (device) => devices.push(device),
    });

    dispatchPointer(canvas, 'pointermove', {
      pointerType: 'pen',
      clientX: 110,
      clientY: 120,
      buttons: 0,
    });
    dispatchPointer(canvas, 'pointerdown', {
      pointerType: 'pen',
      clientX: 110,
      clientY: 120,
      button: 0,
      buttons: 1,
    });
    dispatchPointer(canvas, 'pointerup', {
      pointerType: 'pen',
      clientX: 110,
      clientY: 120,
      button: 0,
      buttons: 0,
    });

    canvas.dispatchEvent(
      new WheelEvent('wheel', { clientX: 50, clientY: 60, deltaY: -100, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true }),
    );

    expect(onPointerFrame).toHaveBeenCalled();
    expect(devices).toEqual(['pen', 'pen']);
    expect(intents.map((i) => i.channel)).toEqual(['tool', 'tool', 'view', 'action']);
    expect(intents[0]).toMatchObject({
      channel: 'tool',
      event: { kind: 'hover', position: { x: 100, y: 100 } },
    });
    expect(intents[1]).toMatchObject({
      channel: 'tool',
      event: { kind: 'tap', position: { x: 100, y: 100 } },
    });
    expect(intents[3]).toMatchObject({
      channel: 'action',
      action: 'edit.undo',
    });

    detach();
    const countBefore = intents.length;
    dispatchPointer(canvas, 'pointermove', {
      pointerType: 'mouse',
      clientX: 50,
      clientY: 50,
      buttons: 0,
    });
    expect(intents).toHaveLength(countBefore);
    canvas.remove();

    const canvas2 = document.createElement('div');
    document.body.appendChild(canvas2);
    const btn = document.createElement('button');
    document.body.appendChild(btn);

    const detach2 = attachCanvasInput({
      element: canvas2,
      normalizer: createInputNormalizer(),
      onIntent: (intent) =>
        intent.channel === 'action' && intent.action === 'edit.undo' ? false : true,
      keyTarget: window,
    });

    const middleDown = new MouseEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 1,
      buttons: 4,
    });
    Object.defineProperty(middleDown, 'pointerId', { value: 2 });
    Object.defineProperty(middleDown, 'pointerType', { value: 'mouse' });
    canvas2.dispatchEvent(middleDown);
    expect(middleDown.defaultPrevented).toBe(true);

    const unhandledUndo = new KeyboardEvent('keydown', {
      key: 'z',
      ctrlKey: true,
      cancelable: true,
    });
    window.dispatchEvent(unhandledUndo);
    expect(unhandledUndo.defaultPrevented).toBe(false);

    const unboundShiftK = new KeyboardEvent('keydown', {
      key: 'k',
      shiftKey: true,
      cancelable: true,
    });
    window.dispatchEvent(unboundShiftK);
    expect(unboundShiftK.defaultPrevented).toBe(false);

    const buttonEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    btn.dispatchEvent(buttonEnter);
    expect(buttonEnter.defaultPrevented).toBe(false);

    detach2();
    btn.remove();
    canvas2.remove();
  });

  it('fires longPress on touch hold, suppresses lift tap and native touch contextmenu, and leaves mouse right-click intact', () => {
    vi.useFakeTimers();
    try {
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
      document.body.appendChild(canvas);

      const intents: NormalizedIntent[] = [];
      const longPressEvents: { x: number; y: number }[] = [];
      const feedbacks: boolean[] = [];

      const detach = attachCanvasInput({
        element: canvas,
        normalizer: createInputNormalizer({ hasActiveTool: () => false }),
        onIntent: (intent) => {
          intents.push(intent);
          return undefined;
        },
        longPress: {
          isToolActive: () => false,
          onFeedbackChange: (fb) => feedbacks.push(fb !== null),
          onLongPress: (ev) => longPressEvents.push(ev.position),
        },
      });

      dispatchPointer(canvas, 'pointerdown', {
        pointerId: 5,
        pointerType: 'touch',
        clientX: 200,
        clientY: 300,
        button: 0,
        buttons: 1,
      });
      vi.advanceTimersByTime(450);
      expect(longPressEvents).toEqual([{ x: 200, y: 300 }]);
      expect(feedbacks).toEqual([true, false]);

      const touchContextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      Object.defineProperty(touchContextMenu, 'pointerType', { value: 'touch' });
      canvas.dispatchEvent(touchContextMenu);
      expect(touchContextMenu.defaultPrevented).toBe(true);

      dispatchPointer(canvas, 'pointerup', {
        pointerId: 5,
        pointerType: 'touch',
        clientX: 200,
        clientY: 300,
        button: 0,
        buttons: 0,
      });
      expect(intents).toEqual([]);

      const mouseContextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      Object.defineProperty(mouseContextMenu, 'pointerType', { value: 'mouse' });
      canvas.dispatchEvent(mouseContextMenu);
      expect(mouseContextMenu.defaultPrevented).toBe(false);

      detach();
      canvas.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips [data-gizmo-handle="true"] pointer events on touch drags', () => {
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
    handle.dataset.gizmoHandle = 'true';
    canvas.appendChild(handle);
    document.body.appendChild(canvas);

    const intents: NormalizedIntent[] = [];
    const detach = attachCanvasInput({
      element: canvas,
      normalizer: createInputNormalizer({ hasActiveTool: () => false }),
      onIntent: (intent) => {
        intents.push(intent);
        return true;
      },
    });

    dispatchPointer(handle, 'pointerdown', {
      pointerId: 10,
      pointerType: 'touch',
      clientX: 120,
      clientY: 140,
      button: 0,
      buttons: 1,
    });
    dispatchPointer(handle, 'pointermove', {
      pointerId: 10,
      pointerType: 'touch',
      clientX: 180,
      clientY: 190,
      button: 0,
      buttons: 1,
    });
    dispatchPointer(handle, 'pointerup', {
      pointerId: 10,
      pointerType: 'touch',
      clientX: 180,
      clientY: 190,
      button: 0,
      buttons: 0,
    });
    expect(intents).toEqual([]);

    detach();
    canvas.remove();
  });

  it('suppresses pointer and wheel view intents while isCameraLocked is true and restores when unlocked', () => {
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
    document.body.appendChild(canvas);

    let locked = true;
    const intents: NormalizedIntent[] = [];
    const detach = attachCanvasInput({
      element: canvas,
      normalizer: createInputNormalizer({ hasActiveTool: () => false }),
      isCameraLocked: () => locked,
      onIntent: (intent) => {
        intents.push(intent);
        return true;
      },
    });

    dispatchPointer(canvas, 'pointerdown', {
      pointerId: 11,
      pointerType: 'touch',
      clientX: 300,
      clientY: 300,
      button: 0,
      buttons: 1,
    });
    dispatchPointer(canvas, 'pointermove', {
      pointerId: 11,
      pointerType: 'touch',
      clientX: 350,
      clientY: 340,
      button: 0,
      buttons: 1,
    });
    dispatchPointer(canvas, 'pointerup', {
      pointerId: 11,
      pointerType: 'touch',
      clientX: 350,
      clientY: 340,
      button: 0,
      buttons: 0,
    });
    const wheelEvent = new WheelEvent('wheel', {
      clientX: 300,
      clientY: 300,
      deltaY: -120,
      cancelable: true,
    });
    canvas.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
    expect(intents).toEqual([]);

    locked = false;
    canvas.dispatchEvent(
      new WheelEvent('wheel', { clientX: 300, clientY: 300, deltaY: -120, cancelable: true }),
    );
    expect(intents.some((i) => i.channel === 'view' && i.event.kind === 'zoom')).toBe(true);

    detach();
    canvas.remove();
  });
});
