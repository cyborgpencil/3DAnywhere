import type { InputModifiers, Point2D } from '@3da/core';

export type RawPointerDevice = 'mouse' | 'touch' | 'pen';

export type RawPointerPhase = 'down' | 'move' | 'up' | 'cancel' | 'leave';

export type RawPointerSample = {
  readonly pointerId: number;
  readonly device: RawPointerDevice;
  readonly phase: RawPointerPhase;
  readonly position: Point2D;
  readonly button: number;
  readonly buttons: number;
  readonly modifiers: InputModifiers;
  readonly timestampMs: number;
};

export type RawWheelSample = {
  readonly position: Point2D;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly modifiers: InputModifiers;
  readonly timestampMs: number;
};

export type RawKeySample = {
  readonly key: string;
  readonly code?: string | undefined;
  readonly modifiers: InputModifiers;
  readonly isEditableTarget: boolean;
  readonly timestampMs: number;
};
