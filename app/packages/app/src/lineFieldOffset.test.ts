import type { ToolManagerSnapshot } from '@3da/core';
import { describe, expect, it } from 'vitest';
import type { OverlayProjector } from './overlayProjector';
import { lineFieldOffsetPx } from './sketchOverlayBuilders';

// 4 px per mm, screen y down, origin at (500, 300).
const toScreen = (p: { x: number; y: number }) => ({ x: 500 + p.x * 4, y: 300 - p.y * 4 });
const projector: OverlayProjector = {
  toScreen,
  isInFrontOfCamera: () => true,
  isOnScreen: () => true,
  projectAnchor: toScreen,
};

function liveLine(a: { x: number; y: number }, b: { x: number; y: number }): ToolManagerSnapshot {
  return {
    activeToolId: 'sketch.line',
    preview: {
      points: [],
      segments: [{ startMm: a, endMm: b, construction: false }],
      dimensions: [],
    },
  } as unknown as ToolManagerSnapshot;
}

/** The field is 68 x 26 px (at least), centered on its position. */
function fieldCovers(center: { x: number; y: number }, pt: { x: number; y: number }): boolean {
  return Math.abs(pt.x - center.x) <= 34 && Math.abs(pt.y - center.y) <= 13;
}

describe('Line tool live fields stay off the segment', () => {
  it('keeps the old spots for a horizontal line (L above, angle below)', () => {
    const snap = liveLine({ x: -10, y: -5 }, { x: 5, y: -5 });
    expect(lineFieldOffsetPx(snap, projector, 0, 1, 'L')).toEqual({ x: 0, y: -24 });
    expect(lineFieldOffsetPx(snap, projector, 0, 1, '∠')).toEqual({ x: 0, y: 26 });
  });

  for (const [name, a, b] of [
    ['vertical', { x: -10, y: -5 }, { x: -10, y: 5 }],
    ['vertical, drawn down', { x: 0, y: 5 }, { x: 0, y: -5 }],
    ['slanted', { x: -10, y: -5 }, { x: 0, y: 5 }],
    ['steep', { x: 0, y: 0 }, { x: 2, y: 12 }],
  ] as const) {
    it(`does not cover the live end point of a short ${name} line`, () => {
      const snap = liveLine(a, b);
      const mid = toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      for (const label of ['L', '∠'] as const) {
        const off = lineFieldOffsetPx(snap, projector, 0, 1, label);
        const center = { x: mid.x + off.x, y: mid.y + off.y };
        expect(fieldCovers(center, toScreen(b))).toBe(false);
        expect(fieldCovers(center, toScreen(a))).toBe(false);
      }
    });
  }
});
