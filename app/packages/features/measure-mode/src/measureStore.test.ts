import { describe, expect, it } from 'vitest';
import type { PhotoCalibration } from '../../photo-calibration/src/index';
import {
  createMeasureStore,
  deleteMeasureEntry,
  finishMeasureTool,
  initialMeasureState,
  pickMeasurePoint,
  undoMeasurePick,
  withCalibrateStep,
  withCalibration,
  withPhoto,
  withTool,
} from './measureStore';
import type { MeasurePhoto, MeasureState } from './measureTypes';

const photo: MeasurePhoto = { width: 4, height: 4, data: new Uint8ClampedArray(64), label: 'Test' };
const cal: PhotoCalibration = {
  kind: 'two-point',
  mmPerPx: 0.25,
  imageToPlane: null,
  confidenceMm: 0.4,
  label: '0.2500 mm/px',
};

function ready(): MeasureState {
  return withTool(withCalibration(withPhoto(initialMeasureState(), photo), cal), 'p2p');
}

describe('measure state flow', () => {
  it('starts empty and ignores picks without a photo', () => {
    const s = initialMeasureState();
    expect(s.photo).toBeNull();
    expect(pickMeasurePoint(s, { x: 1, y: 1 })).toBe(s);
  });

  it('collects two calibration picks, then restarts on the third', () => {
    let s = withPhoto(initialMeasureState(), photo);
    s = pickMeasurePoint(s, { x: 1, y: 1 });
    s = pickMeasurePoint(s, { x: 3, y: 1 });
    expect(s.calPoints).toHaveLength(2);
    s = pickMeasurePoint(s, { x: 2, y: 2 });
    expect(s.calPoints).toEqual([{ x: 2, y: 2 }]);
  });

  it('does not collect picks for the fiducial method', () => {
    let s = withPhoto(initialMeasureState(), photo);
    s = { ...s, calMethod: 'fiducial' };
    expect(pickMeasurePoint(s, { x: 1, y: 1 }).calPoints).toHaveLength(0);
  });

  it('moves to the measure step with a default tool after calibration', () => {
    const s = withCalibration(withPhoto(initialMeasureState(), photo), cal);
    expect(s.step).toBe('measure');
    expect(s.tool).toBe('p2p');
    expect(s.calibration).toBe(cal);
  });

  it('commits a fixed-point tool when its last point arrives', () => {
    let s = ready();
    s = pickMeasurePoint(s, { x: 0, y: 0 });
    expect(s.entries).toHaveLength(0);
    s = pickMeasurePoint(s, { x: 2, y: 0 });
    expect(s.entries).toHaveLength(1);
    expect(s.entries[0]?.tool).toBe('p2p');
    expect(s.pending).toHaveLength(0);
    expect(s.nextId).toBe(2);
  });

  it('finishes a polyline only with two or more points', () => {
    let s = withTool(ready(), 'polyline');
    s = pickMeasurePoint(s, { x: 0, y: 0 });
    expect(finishMeasureTool(s).entries).toHaveLength(0);
    s = pickMeasurePoint(s, { x: 1, y: 0 });
    s = pickMeasurePoint(s, { x: 1, y: 1 });
    const done = finishMeasureTool(s);
    expect(done.entries[0]?.points).toHaveLength(3);
  });

  it('needs whole holes (3 picks each, 9 minimum) to finish a bolt circle', () => {
    let s = withTool(ready(), 'bolt');
    for (let i = 0; i < 8; i += 1) s = pickMeasurePoint(s, { x: i, y: i });
    expect(finishMeasureTool(s).entries).toHaveLength(0);
    s = pickMeasurePoint(s, { x: 9, y: 9 });
    expect(finishMeasureTool(s).entries).toHaveLength(1);
  });

  it('undoes the last pick and deletes entries', () => {
    let s = ready();
    s = pickMeasurePoint(s, { x: 0, y: 0 });
    expect(undoMeasurePick(s).pending).toHaveLength(0);
    s = pickMeasurePoint(s, { x: 2, y: 0 });
    const id = s.entries[0]?.id ?? -1;
    expect(deleteMeasureEntry(s, id).entries).toHaveLength(0);
  });

  it('keeps measurements when only the calibrate step is reopened, and clears them for a new photo', () => {
    let s = ready();
    s = pickMeasurePoint(pickMeasurePoint(s, { x: 0, y: 0 }), { x: 2, y: 0 });
    expect(withCalibrateStep(s).entries).toHaveLength(1);
    const next = withPhoto(s, { ...photo, label: 'Other' });
    expect(next.entries).toHaveLength(0);
    expect(next.calibration).toBeNull();
    expect(next.unit).toBe(s.unit);
  });

  it('drops old measurements when a rectified photo replaces the pixels', () => {
    let s = ready();
    s = pickMeasurePoint(pickMeasurePoint(s, { x: 0, y: 0 }), { x: 2, y: 0 });
    expect(withCalibration(s, cal, { ...photo, label: 'Rect' }).entries).toHaveLength(0);
    expect(withCalibration(s, cal).entries).toHaveLength(1);
  });
});

describe('createMeasureStore', () => {
  it('notifies subscribers only when the state changes', () => {
    const store = createMeasureStore();
    let calls = 0;
    const off = store.subscribe(() => {
      calls += 1;
    });
    store.update((s) => s);
    expect(calls).toBe(0);
    store.update((s) => ({ ...s, unit: 'in' }));
    expect(calls).toBe(1);
    expect(store.getState().unit).toBe('in');
    off();
    store.update((s) => ({ ...s, unit: 'mm' }));
    expect(calls).toBe(1);
  });

  it('resets to the initial state', () => {
    const store = createMeasureStore();
    store.update((s) => ({ ...s, unit: 'frac' }));
    store.reset();
    expect(store.getState().unit).toBe('mm');
  });

  it('delivers commands only while a listener is mounted', () => {
    const store = createMeasureStore();
    expect(store.command('openPhoto')).toBe(false);
    const seen: string[] = [];
    const off = store.onCommand((name) => seen.push(name));
    expect(store.command('freeze')).toBe(true);
    off();
    expect(seen).toEqual(['freeze']);
    expect(store.command('camera')).toBe(false);
  });
});
