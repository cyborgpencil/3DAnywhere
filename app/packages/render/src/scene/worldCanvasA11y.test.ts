import { describe, expect, it } from 'vitest';
import { formatWorldCanvasLabel } from './worldCanvasA11y';

describe('formatWorldCanvasLabel', () => {
  it('formats default mode, plural bodies, and no selection', () => {
    expect(formatWorldCanvasLabel({})).toBe('3D viewport — 3D view, 0 bodies, no selection');
    expect(formatWorldCanvasLabel({ modeLabel: 'Sketch', bodyCount: 2, selectionCount: 0 })).toBe(
      '3D viewport — Sketch mode, 2 bodies, no selection',
    );
  });

  it('formats singular body and active selection count', () => {
    expect(
      formatWorldCanvasLabel({
        modeLabel: 'Part',
        bodyCount: 1,
        selectionCount: 1,
        selectMode: 'body',
      }),
    ).toBe('3D viewport — Part mode, 1 body, 1 selected');
  });

  it('appends sub-element select mode and clamps negative counts', () => {
    expect(
      formatWorldCanvasLabel({
        modeLabel: 'Part',
        bodyCount: -3,
        selectionCount: 4,
        selectMode: 'edge',
      }),
    ).toBe('3D viewport — Part mode, 0 bodies, 4 selected, edge select');
  });
});
