import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import { snapPoint } from './snapEngine';
import {
  DEFAULT_SNAP_SETTINGS,
  setGridShown,
  setSnapEnabled,
  setSnapGridSize,
  toggleSnapType,
} from './types';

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
  it('enforces defaults, master switch, grid/entity snap tiers, and off-by-default toggles', () => {
    expect(DEFAULT_SNAP_SETTINGS.enabled).toBe(true);
    expect(DEFAULT_SNAP_SETTINGS.showGrid).toBe(true);
    expect(setGridShown(DEFAULT_SNAP_SETTINGS, false)).toMatchObject({
      showGrid: false,
      types: { grid: false },
    });
    expect(DEFAULT_SNAP_SETTINGS.gridSizeMm).toBe(5);
    expect(DEFAULT_SNAP_SETTINGS.types).toEqual({
      grid: true,
      node: true,
      midpoint: true,
      center: true,
      faceCenter: true,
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

    const settings = DEFAULT_SNAP_SETTINGS; // radius = 14 px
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

    const mid = snapPoint({
      pointMm: { x: 20.4, y: 0.2 },
      sketch,
      settings,
      viewScalePxPerMm: 4,
    });
    expect(mid).toMatchObject({ positionMm: { x: 20, y: 0 }, kind: 'midpoint' });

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

    const faceSketch: SketchNode = {
      ...sketch,
      entities: {
        rp1: { id: 'rp1', kind: 'point', xMm: 100, yMm: 100, construction: false, reference: true },
        rp2: { id: 'rp2', kind: 'point', xMm: 140, yMm: 100, construction: false, reference: true },
        rp3: { id: 'rp3', kind: 'point', xMm: 140, yMm: 120, construction: false, reference: true },
        rp4: { id: 'rp4', kind: 'point', xMm: 100, yMm: 120, construction: false, reference: true },
        rl1: {
          id: 'rl1',
          kind: 'line',
          startPointId: 'rp1',
          endPointId: 'rp2',
          construction: false,
          reference: true,
        },
      },
    };
    const faceHit = snapPoint({
      pointMm: { x: 120.4, y: 110.2 },
      sketch: faceSketch,
      settings: DEFAULT_SNAP_SETTINGS,
      viewScalePxPerMm: 4,
    });
    expect(faceHit).toMatchObject({
      positionMm: { x: 120, y: 110 },
      kind: 'face-center',
      label: 'Snap · face center',
    });
  });

  it('snaps to circle and rotated ellipse 4 quadrants with center > quadrant > tangent priority', () => {
    const sketch: SketchNode = {
      ...makeTestSketch(),
      entities: {
        ...makeTestSketch().entities,
        eCenter: { id: 'eCenter', kind: 'point', xMm: 200, yMm: 200, construction: false },
        e1: {
          id: 'e1',
          kind: 'ellipse',
          centerPointId: 'eCenter',
          majorRadiusMm: 20,
          minorRadiusMm: 10,
          angleDeg: 30,
          construction: false,
        },
      },
    };
    const circleQuadrants = [
      { x: 80, y: 90, suffix: 'Top' },
      { x: 90, y: 80, suffix: 'Right' },
      { x: 80, y: 70, suffix: 'Bottom' },
      { x: 70, y: 80, suffix: 'Left' },
    ];
    for (const q of circleQuadrants) {
      expect(
        snapPoint({
          pointMm: { x: q.x + 0.3, y: q.y - 0.2 },
          sketch,
          settings: DEFAULT_SNAP_SETTINGS,
          viewScalePxPerMm: 4,
        }),
      ).toMatchObject({
        kind: 'quadrant',
        label: `Snap · Quadrant (${q.suffix})`,
        positionMm: { x: q.x, y: q.y },
      });
    }
    const cos30 = Math.cos(Math.PI / 6);
    const sin30 = Math.sin(Math.PI / 6);
    const rotRight = { x: 200 + 20 * cos30, y: 200 + 20 * sin30 };
    expect(
      snapPoint({
        pointMm: { x: rotRight.x + 0.2, y: rotRight.y - 0.2 },
        sketch,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 4,
      }),
    ).toMatchObject({ kind: 'quadrant', label: 'Snap · Quadrant (Right)' });

    const withTangent = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'tangent', true);
    expect(
      snapPoint({
        pointMm: { x: 80.2, y: 90.2 },
        sketch,
        settings: withTangent,
        viewScalePxPerMm: 4,
        options: { referencePointMm: { x: 60, y: 90 } },
      }),
    ).toMatchObject({ kind: 'tangent' });
  });

  it('snaps to axis-aligned and rotated 2D sketch rectangle/square centers and 4 cross-section midpoints', () => {
    const sketch: SketchNode = {
      ...makeTestSketch(),
      entities: {
        a0: { id: 'a0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        a1: { id: 'a1', kind: 'point', xMm: 40, yMm: 0, construction: false },
        a2: { id: 'a2', kind: 'point', xMm: 40, yMm: 20, construction: false },
        a3: { id: 'a3', kind: 'point', xMm: 0, yMm: 20, construction: false },
        la0: { id: 'la0', kind: 'line', startPointId: 'a0', endPointId: 'a1', construction: false },
        la1: { id: 'la1', kind: 'line', startPointId: 'a1', endPointId: 'a2', construction: false },
        la2: { id: 'la2', kind: 'line', startPointId: 'a2', endPointId: 'a3', construction: false },
        la3: { id: 'la3', kind: 'line', startPointId: 'a3', endPointId: 'a0', construction: false },
      },
    };
    const centerHit = snapPoint({
      pointMm: { x: 20.3, y: 9.8 },
      sketch,
      settings: DEFAULT_SNAP_SETTINGS,
      viewScalePxPerMm: 4,
    });
    expect(centerHit).toMatchObject({
      positionMm: { x: 20, y: 10 },
      kind: 'face-center',
      label: 'Snap · Face Center',
      crossSection: { shape: 'rect', centerMm: { x: 20, y: 10 } },
    });

    const mids = [
      { pt: { x: 20, y: 20 }, label: 'Snap · Midpoint (Top)', dir: 'top' },
      { pt: { x: 40, y: 10 }, label: 'Snap · Midpoint (Right)', dir: 'right' },
      { pt: { x: 20, y: 0 }, label: 'Snap · Midpoint (Bottom)', dir: 'bottom' },
      { pt: { x: 0, y: 10 }, label: 'Snap · Midpoint (Left)', dir: 'left' },
    ] as const;
    for (const m of mids) {
      expect(
        snapPoint({
          pointMm: { x: m.pt.x + 0.25, y: m.pt.y - 0.2 },
          sketch,
          settings: DEFAULT_SNAP_SETTINGS,
          viewScalePxPerMm: 4,
        }),
      ).toMatchObject({
        kind: 'midpoint',
        label: m.label,
        quadrant: m.dir,
        positionMm: m.pt,
        crossSection: { shape: 'rect' },
      });
    }

    // 30-degree rotated 20x20 square centered at (100, 100)
    const rad = Math.PI / 6;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const rot = (dx: number, dy: number) => ({
      x: 100 + dx * c - dy * s,
      y: 100 + dx * s + dy * c,
    });
    const r0 = rot(-10, -10);
    const r1 = rot(10, -10);
    const r2 = rot(10, 10);
    const r3 = rot(-10, 10);
    const rotSketch: SketchNode = {
      ...makeTestSketch(),
      entities: {
        r0: { id: 'r0', kind: 'point', xMm: r0.x, yMm: r0.y, construction: false },
        r1: { id: 'r1', kind: 'point', xMm: r1.x, yMm: r1.y, construction: false },
        r2: { id: 'r2', kind: 'point', xMm: r2.x, yMm: r2.y, construction: false },
        r3: { id: 'r3', kind: 'point', xMm: r3.x, yMm: r3.y, construction: false },
        lr0: { id: 'lr0', kind: 'line', startPointId: 'r0', endPointId: 'r1', construction: false },
        lr1: { id: 'lr1', kind: 'line', startPointId: 'r1', endPointId: 'r2', construction: false },
        lr2: { id: 'lr2', kind: 'line', startPointId: 'r2', endPointId: 'r3', construction: false },
        lr3: { id: 'lr3', kind: 'line', startPointId: 'r3', endPointId: 'r0', construction: false },
      },
    };
    const rotRightMid = rot(10, 0);
    expect(
      snapPoint({
        pointMm: { x: rotRightMid.x + 0.2, y: rotRightMid.y - 0.1 },
        sketch: rotSketch,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 4,
      }),
    ).toMatchObject({
      kind: 'midpoint',
      label: 'Snap · Midpoint (Right)',
      quadrant: 'right',
      crossSection: { shape: 'rect', centerMm: { x: 100, y: 100 } },
    });
  });
});
