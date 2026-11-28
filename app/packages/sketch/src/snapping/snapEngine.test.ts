import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import { snapPoint } from './snapEngine';
import { DEFAULT_SNAP_SETTINGS, setSnapEnabled, setSnapGridSize, toggleSnapType } from './types';

function makeTestSketch(): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities: {
      p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
      p2: { id: 'p2', kind: 'point', xMm: 40, yMm: 0, construction: false },
      p3: { id: 'p3', kind: 'point', xMm: 20, yMm: -10, construction: false },
      p4: { id: 'p4', kind: 'point', xMm: 20, yMm: 10, construction: false },
      l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      l2: { id: 'l2', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
      cCenter: { id: 'cCenter', kind: 'point', xMm: 80, yMm: 80, construction: false },
      c1: {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'cCenter',
        diameterMm: 20,
        construction: false,
      },
    },
    dimensions: {},
    constraints: {},
  };
}

describe('snapping engine and defaults', () => {
  it('matches DESIGN.md section 6 default toggles and respects master switch', () => {
    expect(DEFAULT_SNAP_SETTINGS.enabled).toBe(true);
    expect(DEFAULT_SNAP_SETTINGS.gridSizeMm).toBe(5);
    expect(DEFAULT_SNAP_SETTINGS.types).toEqual({
      grid: true,
      node: true,
      midpoint: true,
      center: true,
      intersection: true,
      onCurve: false,
      perpendicular: false,
      tangent: false,
      alignment: false,
    });

    const sketch = makeTestSketch();
    const off = setSnapEnabled(DEFAULT_SNAP_SETTINGS, false);
    const resOff = snapPoint({
      pointMm: { x: 24.8, y: 80.2 },
      sketch,
      settings: off,
      viewScalePxPerMm: 4,
    });
    expect(resOff).toEqual({ positionMm: { x: 24.8, y: 80.2 }, kind: 'none' });
  });

  it('converts snapRadiusPx using viewScalePxPerMm and snaps to grid 5 mm', () => {
    const settings = DEFAULT_SNAP_SETTINGS; // radius = 14 px
    // At 4 px/mm, radius = 3.5 mm -> (24.5, 79.5) is ~0.71 mm from (25, 80) -> hits
    const hit = snapPoint({
      pointMm: { x: 24.5, y: 79.5 },
      sketch: null,
      settings,
      viewScalePxPerMm: 4,
    });
    expect(hit).toEqual({
      positionMm: { x: 25, y: 80 },
      kind: 'grid',
      label: 'Snap · grid 5 mm',
    });

    // At 20 px/mm, radius = 0.7 mm -> (24.5, 79.5) is ~0.7071 mm > 0.7 -> misses grid
    const miss = snapPoint({
      pointMm: { x: 24.5, y: 79.5 },
      sketch: null,
      settings,
      viewScalePxPerMm: 20,
    });
    expect(miss.kind).toBe('none');

    const customGrid = setSnapGridSize(settings, 10);
    const hit10 = snapPoint({
      pointMm: { x: 29.2, y: 40.4 },
      sketch: null,
      settings: customGrid,
      viewScalePxPerMm: 4,
    });
    expect(hit10).toEqual({
      positionMm: { x: 30, y: 40 },
      kind: 'grid',
      label: 'Snap · grid 10 mm',
    });
  });

  it('snaps to node, first node, closing open end, midpoint, center, and intersection', () => {
    const sketch = makeTestSketch();
    const settings = DEFAULT_SNAP_SETTINGS;

    // First node extra point
    const firstNode = snapPoint({
      pointMm: { x: -54.8, y: 105.2 },
      sketch,
      settings,
      viewScalePxPerMm: 4,
      options: {
        extraPoints: [
          { positionMm: { x: -55, y: 105 }, label: 'Snap · first node', closesLoop: true },
        ],
      },
    });
    expect(firstNode).toMatchObject({
      positionMm: { x: -55, y: 105 },
      kind: 'point',
      label: 'Snap · first node',
      closesLoop: true,
    });

    // Closing node badge
    const closingNode = snapPoint({
      pointMm: { x: 0.4, y: 0.3 },
      sketch,
      settings,
      viewScalePxPerMm: 4,
      options: { closingTargetIds: new Set(['p1']) },
    });
    expect(closingNode).toMatchObject({
      positionMm: { x: 0, y: 0 },
      kind: 'point',
      targetId: 'p1',
      label: 'Snap · node · closes',
      closesLoop: true,
    });

    // Intersection at (20, 0) also happens to be midpoint of l1 and l2; midpoint tier wins over intersection
    const mid = snapPoint({
      pointMm: { x: 20.4, y: 0.2 },
      sketch,
      settings,
      viewScalePxPerMm: 4,
    });
    expect(mid).toMatchObject({ positionMm: { x: 20, y: 0 }, kind: 'midpoint' });

    // Disable midpoint -> intersection wins at (20, 0)
    const noMid = toggleSnapType(settings, 'midpoint', false);
    const inter = snapPoint({
      pointMm: { x: 20.4, y: 0.2 },
      sketch,
      settings: noMid,
      viewScalePxPerMm: 4,
    });
    expect(inter).toMatchObject({
      positionMm: { x: 20, y: 0 },
      kind: 'intersection',
      label: 'Snap · intersection',
    });

    // Center snap (exclude cCenter point so center tier fires on circle)
    const centerHit = snapPoint({
      pointMm: { x: 80.5, y: 80.2 },
      sketch,
      settings,
      viewScalePxPerMm: 4,
      options: { excludeEntityIds: ['cCenter'] },
    });
    expect(centerHit).toMatchObject({
      positionMm: { x: 80, y: 80 },
      kind: 'center',
      targetId: 'c1',
      label: 'Snap · center',
    });
  });

  it('keeps off-by-default snap types disabled until toggled on', () => {
    const sketch = makeTestSketch();
    // At 8 px/mm, radius = 1.75 mm: (12, 0.5) is 2.06 mm from grid (10, 0) so grid misses,
    // while l1 at y=0 is 0.5 mm away.
    const defaultRes = snapPoint({
      pointMm: { x: 12, y: 0.5 },
      sketch,
      settings: DEFAULT_SNAP_SETTINGS,
      viewScalePxPerMm: 8,
    });
    expect(defaultRes.kind).toBe('none');

    const withOnCurve = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'onCurve', true);
    expect(
      snapPoint({
        pointMm: { x: 12, y: 0.5 },
        sketch,
        settings: withOnCurve,
        viewScalePxPerMm: 8,
      }),
    ).toMatchObject({ positionMm: { x: 12, y: 0 }, kind: 'on-curve', label: 'Snap · on curve' });

    const withPerp = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'perpendicular', true);
    expect(
      snapPoint({
        pointMm: { x: 12.2, y: 0.5 },
        sketch,
        settings: withPerp,
        viewScalePxPerMm: 8,
        options: { referencePointMm: { x: 12, y: 30 } },
      }),
    ).toMatchObject({
      positionMm: { x: 12, y: 0 },
      kind: 'perpendicular',
      label: 'Snap · perpendicular',
    });

    const withTangent = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'tangent', true);
    expect(
      snapPoint({
        pointMm: { x: 80.2, y: 90.2 },
        sketch,
        settings: withTangent,
        viewScalePxPerMm: 4,
        options: { referencePointMm: { x: 60, y: 90 } },
      }),
    ).toMatchObject({ kind: 'tangent', label: 'Snap · tangent' });

    const withAlign = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'alignment', true);
    expect(
      snapPoint({
        pointMm: { x: 40.3, y: 52.1 },
        sketch,
        settings: withAlign,
        viewScalePxPerMm: 4,
      }),
    ).toMatchObject({
      positionMm: { x: 40, y: 52.1 },
      kind: 'alignment',
      label: 'Snap · H/V align',
    });
  });
});
