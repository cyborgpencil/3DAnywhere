import { describe, expect, it } from 'vitest';
import type { PreviewGeometry } from '@3da/core';
import { canShrinkOnEmptyTap } from './sketchViewModel';

const seg = (dashed: boolean) => ({
  startMm: { x: 0, y: 0 },
  endMm: { x: 10, y: 0 },
  dashed,
});

describe('empty tap shrinks the dialog to a pill only after the last point (DESIGN.md §8)', () => {
  it('rectangle: not while the second corner is still a rubber band, yes once placed', () => {
    const vals = { width: { value: 40, locked: false }, height: { value: 20, locked: false } };
    const rubber = { points: [], segments: [seg(true), seg(true), seg(true), seg(true)] };
    const placed = { points: [], segments: [seg(false), seg(false), seg(false), seg(false)] };
    expect(canShrinkOnEmptyTap('sketch.rect', vals, rubber as unknown as PreviewGeometry)).toBe(
      false,
    );
    expect(canShrinkOnEmptyTap('sketch.rect', vals, placed as unknown as PreviewGeometry)).toBe(
      true,
    );
  });

  it('line: not mid-chain, yes once the chain is closed', () => {
    const open = { points: [], segments: [seg(false)] };
    const closed = { ...open, closedPolygonMm: [{ x: 0, y: 0 }] };
    expect(canShrinkOnEmptyTap('sketch.line', {}, open as unknown as PreviewGeometry)).toBe(false);
    expect(canShrinkOnEmptyTap('sketch.line', {}, closed as unknown as PreviewGeometry)).toBe(true);
  });

  it('nothing to shrink with no preview', () => {
    expect(canShrinkOnEmptyTap('sketch.circle', {}, null)).toBe(false);
  });
});
