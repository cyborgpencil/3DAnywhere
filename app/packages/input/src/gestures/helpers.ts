import type { InputModifiers, NormalizedIntent, Point2D } from '@3da/core';
import type { RawPointerDevice, RawPointerSample } from '../pointer/types';

export type ActiveSinglePointer = {
  readonly pointerId: number;
  readonly device: RawPointerDevice;
  readonly role: 'tool' | 'orbit' | 'pan';
  readonly start: Point2D;
  last: Point2D;
  dragging: boolean;
  readonly downTimestampMs: number;
};

export type TouchContact = {
  readonly pointerId: number;
  position: Point2D;
};

export type TwoFingerState = {
  lastCenter: Point2D;
  lastDistance: number;
};

export type LastTapRecord = {
  readonly position: Point2D;
  readonly timestampMs: number;
  readonly device: RawPointerDevice;
};

export function distanceBetween(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpointOf(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function makeDragIntent(
  kind: 'dragStart' | 'dragMove' | 'dragEnd',
  position: Point2D,
  start: Point2D,
  delta: Point2D,
  modifiers: InputModifiers,
  timestampMs: number,
): NormalizedIntent {
  return {
    channel: 'tool',
    event: { kind, position, start, delta, modifiers, timestampMs },
  };
}

export function makeDragCancelIntent(
  position: Point2D,
  start: Point2D,
  modifiers: InputModifiers,
  timestampMs: number,
): NormalizedIntent {
  return {
    channel: 'tool',
    event: { kind: 'dragCancel', position, start, modifiers, timestampMs },
  };
}

export function makeViewMoveIntent(
  role: 'orbit' | 'pan',
  delta: Point2D,
  position: Point2D,
  modifiers: InputModifiers,
  timestampMs: number,
): NormalizedIntent {
  if (role === 'orbit') {
    return {
      channel: 'view',
      event: { kind: 'orbit', delta, position, modifiers, timestampMs },
    };
  }
  return {
    channel: 'view',
    event: { kind: 'pan', delta, center: position, modifiers, timestampMs },
  };
}

export function isPenHoverMove(sample: RawPointerSample, activeDown: boolean): boolean {
  return !activeDown && sample.phase === 'move' && sample.buttons === 0;
}
