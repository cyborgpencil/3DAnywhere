import { describe, expect, it, vi } from 'vitest';
import { resolveRightSliderBinding, type RightSliderContext } from './rightSliderMapping';

function baseCtx(overrides: Partial<RightSliderContext> = {}): RightSliderContext {
  return {
    snapStrengthPx: 14,
    onChangeSnapStrengthPx: vi.fn(),
    selectToolKind: 'click',
    paintRadiusPx: 24,
    onChangePaintRadiusPx: vi.fn(),
    activeTool: null,
    ...overrides,
  };
}

describe('resolveRightSliderBinding (B5)', () => {
  it('defaults to SNAP when idle and switches to RAD in Paint select', () => {
    const snap = resolveRightSliderBinding(baseCtx());
    expect(snap.paramKey).toBe('snap');
    expect(snap.label).toBe('SNAP');
    expect(snap.value).toBe(14);

    const onRadius = vi.fn();
    const paint = resolveRightSliderBinding(
      baseCtx({ selectToolKind: 'paint', paintRadiusPx: 36, onChangePaintRadiusPx: onRadius }),
    );
    expect(paint.paramKey).toBe('paint-radius');
    expect(paint.label).toBe('RAD');
    paint.onChange(48);
    expect(onRadius).toHaveBeenCalledWith(48);
  });

  it('maps Part Extrude/Revolve/Fillet/Hole/Pattern and CAM panels dynamically', () => {
    expect(
      resolveRightSliderBinding(baseCtx({ extrudeDepthMm: 25, onChangeExtrudeDepthMm: vi.fn() }))
        .label,
    ).toBe('DEPTH');
    expect(
      resolveRightSliderBinding(baseCtx({ revolveAngleDeg: 180, onChangeRevolveAngleDeg: vi.fn() }))
        .label,
    ).toBe('ANGLE');
    expect(
      resolveRightSliderBinding(
        baseCtx({ filletMode: 'fillet', filletSizeMm: 3, onChangeFilletSizeMm: vi.fn() }),
      ).label,
    ).toBe('RAD');
    expect(
      resolveRightSliderBinding(
        baseCtx({ filletMode: 'chamfer', filletSizeMm: 3, onChangeFilletSizeMm: vi.fn() }),
      ).label,
    ).toBe('DIST');
    expect(
      resolveRightSliderBinding(baseCtx({ patternCount: 5, onChangePatternCount: vi.fn() })).label,
    ).toBe('COUNT');
    expect(
      resolveRightSliderBinding(baseCtx({ holeDiameterMm: 6.4, onChangeHoleDiameterMm: vi.fn() }))
        .label,
    ).toBe('DIA');
    const onOffset = vi.fn();
    const holeRef = resolveRightSliderBinding(
      baseCtx({
        holeDiameterMm: 6.4,
        onChangeHoleDiameterMm: vi.fn(),
        holeHasReference: true,
        holeRefOffsetMm: 12,
        onChangeHoleRefOffsetMm: onOffset,
      }),
    );
    expect(holeRef.paramKey).toBe('hole-ref-offset');
    expect(holeRef.label).toBe('OFFS');
    holeRef.onChange(15);
    expect(onOffset).toHaveBeenCalledWith(15);
    expect(
      resolveRightSliderBinding(
        baseCtx({ camPanel: 'finishing', camStepMm: 2, onChangeCamStepMm: vi.fn() }),
      ).label,
    ).toBe('STEP');
    expect(
      resolveRightSliderBinding(
        baseCtx({ camPanel: 'drilling', camPeckMm: 4, onChangeCamPeckMm: vi.fn() }),
      ).label,
    ).toBe('PECK');
    expect(
      resolveRightSliderBinding(
        baseCtx({ camPanel: 'simulate', camProgress01: 0.4, onChangeCamProgress01: vi.fn() }),
      ).label,
    ).toBe('PROG');
    const onSplitOffset = vi.fn();
    const splitOffs = resolveRightSliderBinding(
      baseCtx({ splitOffsetMm: -7.5, onChangeSplitOffsetMm: onSplitOffset }),
    );
    expect(splitOffs.paramKey).toBe('split-offset');
    expect(splitOffs.label).toBe('OFFS');
    expect(splitOffs.unit).toBe('mm');
    expect(splitOffs.value).toBe(-7.5);
    splitOffs.onChange(-12);
    expect(onSplitOffset).toHaveBeenCalledWith(-12);

    const onDepthIn = vi.fn();
    const depthIn = resolveRightSliderBinding(
      baseCtx({
        displayUnit: 'in',
        extrudeDepthMm: 25.4,
        onChangeExtrudeDepthMm: onDepthIn,
      }),
    );
    expect(depthIn.unit).toBe('in');
    expect(depthIn.value).toBeCloseTo(1, 3);
    depthIn.onChange(2);
    expect(onDepthIn.mock.calls[0]?.[0]).toBeCloseTo(50.8, 3);
  });
});
