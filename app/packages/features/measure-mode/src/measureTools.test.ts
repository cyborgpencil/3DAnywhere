import { describe, expect, it } from 'vitest';
import {
  MEASURE_TOOL_SPECS,
  buildMeasureModeRailActions,
  canFinishTool,
  getMeasureToolSpec,
} from './measureTools';
import { fitView, panView, photoToScreen, screenToPhoto, zoomAt } from './stageView';
import { limitSize } from './camera';

const handlers = {
  cameraOn: false,
  hasPhoto: false,
  calibrated: false,
  step: 'calibrate' as const,
  tool: null,
  onCamera: () => undefined,
  onOpenPhoto: () => undefined,
  onCalibrate: () => undefined,
  onTool: () => undefined,
};

describe('Measure rail', () => {
  it('lists Camera, Photo, Calibrate, then the six tools', () => {
    const actions = buildMeasureModeRailActions(handlers);
    expect(actions.map((a) => a.id)).toEqual([
      'measure.camera',
      'measure.photo',
      'measure.calibrate',
      ...MEASURE_TOOL_SPECS.map((t) => `measure.${t.id}`),
    ]);
    expect(actions.every((a) => a.testId?.startsWith('rail-measure-'))).toBe(true);
  });

  it('disables Calibrate without a photo and the tools without a scale, with reasons', () => {
    const none = buildMeasureModeRailActions(handlers);
    expect(none.find((a) => a.id === 'measure.calibrate')?.enabled).toBe(false);
    expect(none.find((a) => a.id === 'measure.p2p')?.enabled).toBe(false);
    expect(none.find((a) => a.id === 'measure.p2p')?.disabledReason).toMatch(/photo/i);
    const photoOnly = buildMeasureModeRailActions({ ...handlers, hasPhoto: true });
    expect(photoOnly.find((a) => a.id === 'measure.calibrate')?.enabled).toBe(true);
    expect(photoOnly.find((a) => a.id === 'measure.p2p')?.disabledReason).toMatch(/scale/i);
  });

  it('marks the active tool and routes taps', () => {
    const taps: string[] = [];
    const actions = buildMeasureModeRailActions({
      ...handlers,
      hasPhoto: true,
      calibrated: true,
      step: 'measure',
      tool: 'circle',
      onTool: (id) => taps.push(id),
    });
    expect(actions.find((a) => a.id === 'measure.circle')?.active).toBe(true);
    expect(actions.find((a) => a.id === 'measure.p2p')?.active).toBe(false);
    actions.find((a) => a.id === 'measure.angle')?.onTap?.();
    expect(taps).toEqual(['angle']);
  });
});

describe('tool specs', () => {
  it('knows which tools finish by count and which by Finish', () => {
    expect(getMeasureToolSpec('p2p').fixed).toBe(2);
    expect(canFinishTool('p2p', 2)).toBe(false);
    expect(canFinishTool('polyline', 1)).toBe(false);
    expect(canFinishTool('polyline', 2)).toBe(true);
    expect(canFinishTool('bolt', 9)).toBe(true);
    expect(canFinishTool('bolt', 10)).toBe(false);
    expect(canFinishTool('bolt', 12)).toBe(true);
  });
});

describe('stage view', () => {
  it('fits and centres the photo, and round-trips coordinates', () => {
    const v = fitView(400, 200, 800, 600, 0);
    expect(v.scale).toBe(2);
    expect(v.tx).toBe(0);
    expect(v.ty).toBe(100);
    const p = screenToPhoto(v, 400, 300);
    expect(p).toEqual({ x: 200, y: 100 });
    expect(photoToScreen(v, p)).toEqual({ x: 400, y: 300 });
  });

  it('zooms about the pointer and keeps the point under it fixed', () => {
    const v = fitView(400, 200, 800, 600, 0);
    const before = screenToPhoto(v, 300, 250);
    const z = zoomAt(v, 300, 250, 2, v.scale);
    const after = screenToPhoto(z, 300, 250);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(z.scale).toBeCloseTo(4, 9);
  });

  it('limits zoom out and pans by a delta', () => {
    const v = fitView(400, 200, 800, 600, 0);
    expect(zoomAt(v, 0, 0, 0.0001, v.scale).scale).toBeCloseTo(v.scale * 0.5, 9);
    expect(panView(v, 5, -7)).toEqual({ scale: v.scale, tx: v.tx + 5, ty: v.ty - 7 });
  });
});

describe('limitSize', () => {
  it('scales large photos down and leaves small ones', () => {
    expect(limitSize(4000, 3000, 3200)).toEqual({ width: 3200, height: 2400, scale: 0.8 });
    expect(limitSize(1000, 800, 3200)).toEqual({ width: 1000, height: 800, scale: 1 });
  });
});
