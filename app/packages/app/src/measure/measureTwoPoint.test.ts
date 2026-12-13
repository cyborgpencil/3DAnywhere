import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEASURE_SNAP,
  EMPTY_PENDING,
  EMPTY_SAVED,
  MIDPOINT_SNAP_FRACTION,
  addMeasurement,
  clearMeasurements,
  clickPendingPoint,
  deleteMeasurement,
  delta3,
  distance3,
  edgeSegments,
  formatMeasureReadout,
  measurementLineLabel,
  measurementRowLabel,
  pendingHint,
  pendingPrompt,
  probePolyline,
  resolveMeasurePoint,
  restoreMeasurements,
  resolveTwoPointPickFromSources,
  roundToGrid,
  snapPickFilters,
  toggleMeasurementVisible,
  type MeasureSnapState,
  type Segment3,
} from './measureTwoPoint';
import { createTwoPointStore } from './measureTwoPointStore';

const O = { x: 0, y: 0, z: 0 };
const P = (x: number, y: number, z = 0) => ({ x, y, z });
/** A 100 mm edge along X at y=10. */
const EDGE: Segment3[] = [{ a: P(0, 10), b: P(100, 10) }];

describe('distance and readout', () => {
  it('computes distance and absolute per-axis deltas', () => {
    expect(distance3(O, P(70, 40))).toBeCloseTo(80.6226, 3);
    expect(distance3(P(1, 2, 3), P(1, 2, 3))).toBe(0);
    expect(delta3(P(10, 5, -2), P(-5, 5, 3))).toEqual({ x: 15, y: 0, z: 5 });
  });

  it('formats in the project display unit and precision', () => {
    const mm = formatMeasureReadout(O, P(70, 40));
    expect(mm).toEqual({ distance: '80.62 mm', dx: '70.00', dy: '40.00', dz: '0.00' });
    const inch = formatMeasureReadout(O, P(25.4, 0), { displayUnit: 'in', precision: 0.001 });
    expect(inch.distance).toBe('1.000 in');
    expect(inch.dx).toBe('1.000');
  });

  it('labels rows and drawn lines with the sequential name', () => {
    const state = addMeasurement(EMPTY_SAVED, O, P(70, 40));
    const item = state.items[0];
    if (!item) throw new Error('measurement not added');
    expect(measurementRowLabel(item)).toBe('M1 - 80.62 mm');
    expect(measurementLineLabel(item)).toBe('M1 \u00b7 80.62 mm');
  });
});

describe('roundToGrid', () => {
  it('rounds every axis to the grid and avoids negative zero', () => {
    expect(roundToGrid(P(12.4, -2.4, 7.6), 5)).toEqual({ x: 10, y: 0, z: 10 });
    expect(Object.is(roundToGrid(P(-0.2, 0, 0), 5).x, 0)).toBe(true);
  });

  it('leaves the point alone for a non-positive or invalid grid', () => {
    const p = P(1.234, 2, 3);
    expect(roundToGrid(p, 0)).toBe(p);
    expect(roundToGrid(p, Number.NaN)).toBe(p);
  });
});

describe('edge helpers', () => {
  it('reads segment pairs from an edge group', () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 2, 0, 9, 9, 9, 9, 9, 9]);
    expect(edgeSegments(pos, { start: 0, count: 4 })).toEqual([
      { a: P(0, 0), b: P(1, 0) },
      { a: P(1, 0), b: P(1, 2) },
    ]);
    expect(edgeSegments(pos, { start: 4, count: 2 })).toHaveLength(1);
    expect(edgeSegments(pos, { start: 8, count: 2 })).toHaveLength(0);
  });

  it('finds the nearest edge point, its arc position and the middle', () => {
    const probe = probePolyline(EDGE, P(30, 14));
    expect(probe?.nearest).toEqual(P(30, 10));
    expect(probe?.arcMm).toBeCloseTo(30);
    expect(probe?.totalMm).toBeCloseTo(100);
    expect(probe?.midpoint).toEqual(P(50, 10));
  });

  it('walks a multi-segment chain by arc length', () => {
    const chain: Segment3[] = [
      { a: P(0, 0), b: P(10, 0) },
      { a: P(10, 0), b: P(10, 30) },
    ];
    const probe = probePolyline(chain, P(10, 25));
    expect(probe?.arcMm).toBeCloseTo(35);
    expect(probe?.totalMm).toBeCloseTo(40);
    expect(probe?.midpoint).toEqual(P(10, 10));
  });

  it('clamps to the end points and returns null for an empty chain', () => {
    expect(probePolyline(EDGE, P(-20, 10))?.nearest).toEqual(P(0, 10));
    expect(probePolyline([], O)).toBeNull();
  });
});

describe('snapPickFilters', () => {
  it('enables vertex and edge picking only for enabled chips', () => {
    expect(snapPickFilters(DEFAULT_MEASURE_SNAP)).toEqual({
      body: true,
      face: true,
      vertex: true,
      edge: true,
    });
    expect(snapPickFilters({ ...DEFAULT_MEASURE_SNAP, vertex: false })).toMatchObject({
      vertex: false,
      edge: true,
    });
    expect(
      snapPickFilters({ ...DEFAULT_MEASURE_SNAP, midpoint: false, edge: false }),
    ).toMatchObject({ edge: false });
    expect(snapPickFilters({ ...DEFAULT_MEASURE_SNAP, enabled: false })).toMatchObject({
      vertex: false,
      edge: false,
    });
  });
});

describe('resolveMeasurePoint', () => {
  const base = { snap: DEFAULT_MEASURE_SNAP, gridSizeMm: 5, edge: EDGE };

  it('returns null without a hit', () => {
    expect(resolveMeasurePoint({ ...base, hit: null })).toBeNull();
  });

  it('snaps a vertex hit to the vertex', () => {
    const out = resolveMeasurePoint({ ...base, hit: { kind: 'vertex', pointMm: P(0, 10) } });
    expect(out).toEqual({ pointMm: P(0, 10), kind: 'vertex' });
  });

  it('falls back to the surface point when the vertex chip is off', () => {
    const out = resolveMeasurePoint({
      ...base,
      snap: { ...DEFAULT_MEASURE_SNAP, vertex: false },
      hit: { kind: 'vertex', pointMm: P(0, 10) },
    });
    expect(out?.kind).toBe('surface');
  });

  it('snaps an edge hit near the middle to the midpoint', () => {
    const half = (100 * MIDPOINT_SNAP_FRACTION) / 2;
    const near = resolveMeasurePoint({
      ...base,
      hit: { kind: 'edge', pointMm: P(50 + half - 1, 11) },
    });
    expect(near).toEqual({ pointMm: P(50, 10), kind: 'midpoint' });
  });

  it('snaps an edge hit away from the middle to the nearest edge point', () => {
    const out = resolveMeasurePoint({ ...base, hit: { kind: 'edge', pointMm: P(20, 12) } });
    expect(out).toEqual({ pointMm: P(20, 10), kind: 'edge' });
  });

  it('uses only the midpoint chip when the edge chip is off', () => {
    const snap: MeasureSnapState = { ...DEFAULT_MEASURE_SNAP, edge: false };
    expect(
      resolveMeasurePoint({ ...base, snap, hit: { kind: 'edge', pointMm: P(50, 11) } })?.kind,
    ).toBe('midpoint');
    expect(
      resolveMeasurePoint({ ...base, snap, hit: { kind: 'edge', pointMm: P(10, 11) } })?.kind,
    ).toBe('surface');
  });

  it('uses the nearest edge point everywhere when the midpoint chip is off', () => {
    const snap: MeasureSnapState = { ...DEFAULT_MEASURE_SNAP, midpoint: false };
    expect(
      resolveMeasurePoint({ ...base, snap, hit: { kind: 'edge', pointMm: P(50, 11) } })?.kind,
    ).toBe('edge');
  });

  it('returns the surface point for a face or body hit', () => {
    const face = resolveMeasurePoint({ ...base, hit: { kind: 'face', pointMm: P(1.23, 4.56, 7) } });
    expect(face).toEqual({ pointMm: P(1.23, 4.56, 7), kind: 'surface' });
    expect(resolveMeasurePoint({ ...base, hit: { kind: 'body', pointMm: O } })?.kind).toBe(
      'surface',
    );
  });

  it('rounds surface points to the grid when the Grid chip is on', () => {
    const out = resolveMeasurePoint({
      ...base,
      snap: { ...DEFAULT_MEASURE_SNAP, grid: true },
      hit: { kind: 'face', pointMm: P(12.4, 7.6, 0.2) },
    });
    expect(out).toEqual({ pointMm: P(10, 10, 0), kind: 'grid' });
  });

  it('does not round vertex, midpoint or edge snaps to the grid', () => {
    const snap = { ...DEFAULT_MEASURE_SNAP, grid: true };
    expect(
      resolveMeasurePoint({ ...base, snap, hit: { kind: 'vertex', pointMm: P(3.3, 0) } })?.pointMm,
    ).toEqual(P(3.3, 0));
  });

  it('ignores every snap when the Snap toggle is off', () => {
    const out = resolveMeasurePoint({
      ...base,
      snap: { ...DEFAULT_MEASURE_SNAP, enabled: false, grid: true },
      hit: { kind: 'edge', pointMm: P(20.123, 12) },
    });
    expect(out).toEqual({ pointMm: P(20.123, 12), kind: 'surface' });
  });

  it('keeps the surface point when an edge hit has no segment data', () => {
    const out = resolveMeasurePoint({
      ...base,
      edge: [],
      hit: { kind: 'edge', pointMm: P(4, 4) },
    });
    expect(out?.kind).toBe('surface');
  });
});

describe('saved list reducer', () => {
  it('names measurements sequentially and starts visible', () => {
    let s = addMeasurement(EMPTY_SAVED, O, P(1, 0));
    s = addMeasurement(s, O, P(2, 0));
    expect(s.items.map((i) => [i.id, i.n, i.visible])).toEqual([
      ['m1', 1, true],
      ['m2', 2, true],
    ]);
    expect(s.nextN).toBe(3);
  });

  it('never reuses a deleted number', () => {
    let s = addMeasurement(EMPTY_SAVED, O, P(1, 0));
    s = addMeasurement(s, O, P(2, 0));
    s = deleteMeasurement(s, 'm2');
    s = addMeasurement(s, O, P(3, 0));
    expect(s.items.map((i) => i.n)).toEqual([1, 3]);
  });

  it('toggles visibility of one row and ignores unknown ids', () => {
    let s = addMeasurement(EMPTY_SAVED, O, P(1, 0));
    s = addMeasurement(s, O, P(2, 0));
    const toggled = toggleMeasurementVisible(s, 'm1');
    expect(toggled.items.map((i) => i.visible)).toEqual([false, true]);
    expect(toggleMeasurementVisible(toggled, 'nope')).toBe(toggled);
    expect(toggleMeasurementVisible(toggled, 'm1').items[0]?.visible).toBe(true);
  });

  it('deletes a row and ignores unknown ids', () => {
    let s = addMeasurement(EMPTY_SAVED, O, P(1, 0));
    s = addMeasurement(s, O, P(2, 0));
    expect(deleteMeasurement(s, 'm1').items.map((i) => i.id)).toEqual(['m2']);
    expect(deleteMeasurement(s, 'zz')).toBe(s);
  });

  it('clears all rows but keeps numbering going', () => {
    let s = addMeasurement(EMPTY_SAVED, O, P(1, 0));
    s = clearMeasurements(s);
    expect(s.items).toEqual([]);
    expect(addMeasurement(s, O, P(1, 0)).items[0]?.n).toBe(2);
    expect(clearMeasurements(EMPTY_SAVED)).toBe(EMPTY_SAVED);
  });

  it('restores a saved list and continues after its highest number', () => {
    const restored = restoreMeasurements([
      { id: 'm4', n: 4, a: O, b: P(1, 0), visible: false },
      { id: 'm2', n: 2, a: O, b: P(2, 0), visible: true },
    ]);
    expect(restored.nextN).toBe(5);
    expect(restored.items).toHaveLength(2);
    expect(restoreMeasurements(undefined)).toBe(EMPTY_SAVED);
    expect(restoreMeasurements([])).toBe(EMPTY_SAVED);
  });
});

describe('pending pair', () => {
  it('collects A, then B, then starts a new pair', () => {
    let p = clickPendingPoint(EMPTY_PENDING, P(1, 0));
    expect(p).toEqual({ a: P(1, 0), b: null });
    expect(pendingHint(p)).toBe('Measure: click point B');
    p = clickPendingPoint(p, P(2, 0));
    expect(p).toEqual({ a: P(1, 0), b: P(2, 0) });
    expect(pendingHint(p)).toBe('Measure: click point A');
    p = clickPendingPoint(p, P(3, 0));
    expect(p).toEqual({ a: P(3, 0), b: null });
    expect(pendingHint(EMPTY_PENDING)).toBe('Measure: click point A');
    expect(pendingPrompt(EMPTY_PENDING)).toBe('Click point A');
    expect(pendingPrompt({ a: O, b: null })).toBe('Click point B');
    expect(pendingPrompt({ a: O, b: P(1, 0) })).toBe('Click point A');
  });
});

describe('two-point store', () => {
  it('starts in Auto with default snaps and an empty list', () => {
    const store = createTwoPointStore();
    const s = store.getState();
    expect(s.mode).toBe('auto');
    expect(s.snap).toEqual(DEFAULT_MEASURE_SNAP);
    expect(s.saved.items).toEqual([]);
  });

  it('notifies subscribers once per change and not for no-ops', () => {
    const store = createTwoPointStore();
    let calls = 0;
    const off = store.subscribe(() => {
      calls += 1;
    });
    store.setMode('two-point');
    store.setMode('two-point');
    expect(calls).toBe(1);
    expect(store.clearPending()).toBe(false);
    expect(calls).toBe(1);
    off();
    store.setMode('auto');
    expect(calls).toBe(1);
  });

  it('toggles the Snap master and chips', () => {
    const store = createTwoPointStore();
    store.toggleSnapChip('grid');
    store.toggleSnapChip('vertex');
    store.toggleSnapEnabled();
    expect(store.getState().snap).toEqual({
      enabled: false,
      vertex: false,
      midpoint: true,
      edge: true,
      grid: true,
    });
  });

  it('clicks A and B, saves, and clears the pending pair on save', () => {
    const store = createTwoPointStore();
    store.setMode('two-point');
    expect(store.save()).toBe(false);
    store.clickPoint(O);
    expect(store.save()).toBe(false);
    store.clickPoint(P(70, 40));
    expect(store.save()).toBe(true);
    expect(store.getState().pending).toEqual(EMPTY_PENDING);
    expect(store.getSavedItems()).toHaveLength(1);
  });

  it('keeps the saved-items array identity while only the pending pair changes', () => {
    const store = createTwoPointStore();
    store.clickPoint(O);
    store.clickPoint(P(1, 0));
    store.save();
    const items = store.getSavedItems();
    store.clickPoint(P(5, 5));
    expect(store.getSavedItems()).toBe(items);
  });

  it('clears the pending pair when the mode changes', () => {
    const store = createTwoPointStore();
    store.setMode('two-point');
    store.clickPoint(O);
    store.setMode('auto');
    expect(store.getState().pending).toEqual(EMPTY_PENDING);
  });

  it('toggles, deletes and clears rows, keeping numbering', () => {
    const store = createTwoPointStore();
    for (const x of [1, 2, 3]) {
      store.clickPoint(O);
      store.clickPoint(P(x, 0));
      store.save();
    }
    store.toggleVisible('m2');
    expect(store.getSavedItems().map((i) => i.visible)).toEqual([true, false, true]);
    store.remove('m1');
    expect(store.getSavedItems().map((i) => i.id)).toEqual(['m2', 'm3']);
    store.clearAll();
    expect(store.getSavedItems()).toEqual([]);
    store.clickPoint(O);
    store.clickPoint(P(9, 0));
    store.save();
    expect(store.getSavedItems()[0]?.n).toBe(4);
  });

  it('restores a workspace list and resets to defaults', () => {
    const store = createTwoPointStore();
    store.setMode('two-point');
    store.restore([{ id: 'm7', n: 7, a: O, b: P(3, 4), visible: true }]);
    expect(store.getSavedItems()).toHaveLength(1);
    store.clickPoint(O);
    store.clickPoint(P(1, 0));
    store.save();
    expect(store.getSavedItems().map((i) => i.n)).toEqual([7, 8]);
    store.reset();
    expect(store.getState().mode).toBe('auto');
    expect(store.getSavedItems()).toEqual([]);
  });
});

describe('resolveTwoPointPickFromSources', () => {
  it('prefers an explicit vertex pick over a competing nearby universal snap', () => {
    const picked = resolveTwoPointPickFromSources({
      hit: {
        kind: 'vertex',
        handleId: 'h-box',
        pointMm: { x: 30, y: 20, z: 10 },
      },
      snap: DEFAULT_MEASURE_SNAP,
      gridSizeMm: 5,
      solids: [],
      probeUniversal: () => ({
        target: {
          worldMm: { x: 30, y: 19.5, z: 10 },
        },
      }),
    });
    expect(picked).toEqual({ kind: 'vertex', pointMm: { x: 30, y: 20, z: 10 } });
  });
});
