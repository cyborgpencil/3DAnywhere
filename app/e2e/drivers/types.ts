import type { Page } from '@playwright/test';

export type InputKind = 'mouse' | 'touch' | 'pen';

export type CanvasOffset = {
  readonly dx: number;
  readonly dy: number;
};

export type ScreenPoint = {
  readonly x: number;
  readonly y: number;
};

export type InputDriver = {
  readonly kind: InputKind;
  readonly supportsHover: boolean;
  readonly tap: (offset: CanvasOffset) => Promise<void>;
  readonly drag: (from: CanvasOffset, to: CanvasOffset, steps?: number) => Promise<void>;
  readonly hover: (offset: CanvasOffset) => Promise<void>;
  readonly viewPan: (from: CanvasOffset, delta: CanvasOffset, steps?: number) => Promise<void>;
  readonly viewOrbit: (from: CanvasOffset, delta: CanvasOffset, steps?: number) => Promise<void>;
  readonly viewZoom: (center: CanvasOffset, scaleOut?: boolean) => Promise<void>;
  readonly longPress?: (offset: CanvasOffset, holdMs?: number) => Promise<void>;
  readonly pressMoveHold?: (from: CanvasOffset, to: CanvasOffset, holdMs?: number) => Promise<void>;
  readonly sendPalmTouch?: (offset: CanvasOffset) => Promise<void>;
  readonly dispose: () => Promise<void>;
};

/** Resolves a canvas-center-relative CSS offset to an exact integer page coordinate. */
export async function resolveCanvasPoint(page: Page, offset: CanvasOffset): Promise<ScreenPoint> {
  const canvas = page.getByTestId('app-canvas');
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Canvas bounding box is not available.');
  }
  const originX = Math.floor(box.x + box.width / 2);
  const originY = Math.floor(box.y + box.height / 2);
  return {
    x: Math.round(originX + offset.dx),
    y: Math.round(originY + offset.dy),
  };
}

export function interpolatePoints(
  from: ScreenPoint,
  to: ScreenPoint,
  steps: number,
): readonly ScreenPoint[] {
  const count = Math.max(2, steps);
  const points: ScreenPoint[] = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    points.push({
      x: Math.round(from.x + (to.x - from.x) * t),
      y: Math.round(from.y + (to.y - from.y) * t),
    });
  }
  return points;
}
