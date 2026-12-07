import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import {
  collectIncidentDimensionsForPoint,
  detectSketchProfiles,
  findPartnerOpenEnds,
} from './detectLoops';
import { detectOpenChainPaths } from './openChains';
import {
  buildPickableProfileRegions,
  buildProfileRegions,
  findProfileRegionAtPoint,
} from './profileRegions';
import {
  buildSegmentsFromWalk,
  computeProfileAreaMm2,
  computeProfileBoundsMm,
} from './profileSegments';
import { polygonAreaMm2 } from './thicken';

function baseSketch(): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities: {},
    dimensions: {},
    constraints: {},
  };
}

describe('closed-profile and open-path detection', () => {
  it('detects closed profiles, divided faces, open paths, open ends, and incident dimensions', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        // Rect 60x40
        r0: { id: 'r0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        r1: { id: 'r1', kind: 'point', xMm: 60, yMm: 0, construction: false },
        r2: { id: 'r2', kind: 'point', xMm: 60, yMm: 40, construction: false },
        r3: { id: 'r3', kind: 'point', xMm: 0, yMm: 40, construction: false },
        rl1: { id: 'rl1', kind: 'line', startPointId: 'r0', endPointId: 'r1', construction: false },
        rl2: { id: 'rl2', kind: 'line', startPointId: 'r1', endPointId: 'r2', construction: false },
        rl3: { id: 'rl3', kind: 'line', startPointId: 'r2', endPointId: 'r3', construction: false },
        rl4: { id: 'rl4', kind: 'line', startPointId: 'r3', endPointId: 'r0', construction: false },
        // Circle dia 30
        c0: { id: 'c0', kind: 'point', xMm: 25, yMm: 85, construction: false },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'c0',
          diameterMm: 30,
          construction: false,
        },
        // 4-point closed line loop
        q0: { id: 'q0', kind: 'point', xMm: -55, yMm: 105, construction: false },
        q1: { id: 'q1', kind: 'point', xMm: -15, yMm: 105, construction: false },
        q2: { id: 'q2', kind: 'point', xMm: -15, yMm: 75, construction: false },
        q3: { id: 'q3', kind: 'point', xMm: -70, yMm: 75, construction: false },
        ql1: { id: 'ql1', kind: 'line', startPointId: 'q0', endPointId: 'q1', construction: false },
        ql2: { id: 'ql2', kind: 'line', startPointId: 'q1', endPointId: 'q2', construction: false },
        ql3: { id: 'ql3', kind: 'line', startPointId: 'q2', endPointId: 'q3', construction: false },
        ql4: { id: 'ql4', kind: 'line', startPointId: 'q3', endPointId: 'q0', construction: false },
        // Standalone arc
        a0: { id: 'a0', kind: 'point', xMm: 65, yMm: 75, construction: false },
        a1: { id: 'a1', kind: 'point', xMm: 107, yMm: 75, construction: false },
        am: { id: 'am', kind: 'point', xMm: 86, yMm: 87.12, construction: false },
        arc1: {
          id: 'arc1',
          kind: 'arc',
          startPointId: 'a0',
          endPointId: 'a1',
          midPointId: 'am',
          construction: false,
        },
        // Standalone node (does not create open shape warning)
        solo: { id: 'solo', kind: 'point', xMm: 200, yMm: 200, construction: false },
      },
    };

    const result = detectSketchProfiles(sketch);
    expect(result.profiles).toHaveLength(3);
    expect(result.profiles.map((p) => p.label)).toEqual([
      'Profile 1 · closed',
      'Profile 2 · closed',
      'Profile 3 · closed',
    ]);
    expect(result.openPaths).toHaveLength(1);
    expect(result.openPaths[0]).toMatchObject({
      kind: 'arc',
      tag: 'open path',
      displayLabel: 'Arc 1 · open path',
      statusLabel: 'open path',
    });
    expect(result.openShapeStatus).toBeNull();

    const divided: SketchNode = {
      ...baseSketch(),
      entities: {
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p1: { id: 'p1', kind: 'point', xMm: 40, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 80, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 80, yMm: 40, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 40, yMm: 40, construction: false },
        p5: { id: 'p5', kind: 'point', xMm: 0, yMm: 40, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
        l5: { id: 'l5', kind: 'line', startPointId: 'p4', endPointId: 'p5', construction: false },
        l6: { id: 'l6', kind: 'line', startPointId: 'p5', endPointId: 'p0', construction: false },
        mid: { id: 'mid', kind: 'line', startPointId: 'p1', endPointId: 'p4', construction: false },
        constLine: {
          id: 'constLine',
          kind: 'line',
          startPointId: 'p0',
          endPointId: 'p3',
          construction: true,
        },
      },
    };
    const dividedRes = detectSketchProfiles(divided);
    expect(dividedRes.profiles).toHaveLength(2);
    expect(dividedRes.profiles.reduce((sum, p) => sum + p.areaMm2, 0)).toBeCloseTo(3200, 2);

    const openChain: SketchNode = {
      ...baseSketch(),
      entities: {
        a: { id: 'a', kind: 'point', xMm: -38, yMm: 93, construction: false },
        b: { id: 'b', kind: 'point', xMm: 72, yMm: 93, construction: false },
        c: { id: 'c', kind: 'point', xMm: 102, yMm: 53, construction: false },
        d: { id: 'd', kind: 'point', xMm: -8, yMm: 53, construction: false },
        e: { id: 'e', kind: 'point', xMm: -41, yMm: 66, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'a', endPointId: 'b', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'b', endPointId: 'c', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'c', endPointId: 'd', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'd', endPointId: 'e', construction: false },
      },
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'length',
          entityIds: ['l4'],
          value: 35.47,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 4 },
        },
        dx: {
          id: 'dx',
          kind: 'distance-x',
          entityIds: ['e'],
          value: -41,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 4 },
        },
      },
    };
    const openRes = detectSketchProfiles(openChain);
    expect(openRes.profiles).toHaveLength(0);
    expect(openRes.openShapeStatus).toBe('Shape is open · 2 open ends');
    expect(new Set(openRes.openEndPointIds)).toEqual(new Set(['a', 'e']));
    expect(findPartnerOpenEnds(openChain, 'e')).toEqual(['a']);
    expect(findPartnerOpenEnds(openChain, 'c')).toEqual([]);

    const incident = collectIncidentDimensionsForPoint(openChain, 'e');
    expect(incident.map((dim) => dim.id).sort()).toEqual(['d1', 'dx']);

    // Profile regions: even-odd nesting (single hole, two holes, island, disjoint, touching, overlapping, creation order)
    const mkPoly = (id: string, pts: readonly [number, number][]) => {
      const polygonMm = pts.map(([x, y]) => ({ x, y }));
      return {
        id,
        index: 1,
        kind: 'polygon' as const,
        label: id,
        entityIds: [id],
        pointIds: pts.map((_, i) => `${id}-p${String(i)}`),
        polygonMm,
        areaMm2: Math.abs(polygonAreaMm2(polygonMm)),
        centroidMm: polygonMm[0] ?? { x: 0, y: 0 },
      };
    };
    const rectPts = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const rect30x20 = mkPoly('outer', rectPts(0, 0, 30, 20));
    const holeSketch: SketchNode = {
      ...baseSketch(),
      entities: {
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p1: { id: 'p1', kind: 'point', xMm: 30, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 30, yMm: 20, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 0, yMm: 20, construction: false },
        l0: { id: 'l0', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p0', construction: false },
        c0: { id: 'c0', kind: 'point', xMm: 15, yMm: 10, construction: false },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'c0',
          diameterMm: 10,
          construction: false,
        },
      },
    };
    const singleHoleProfiles = detectSketchProfiles(holeSketch).profiles;
    const singleHoleRegions = buildProfileRegions(singleHoleProfiles);
    expect(singleHoleRegions).toHaveLength(1);
    expect(singleHoleRegions[0]?.depth).toBe(0);
    expect(singleHoleRegions[0]?.holes).toHaveLength(1);
    expect(singleHoleRegions[0]?.netAreaMm2).toBeCloseTo(600 - Math.PI * 25, 2);
    expect(findProfileRegionAtPoint({ x: 5, y: 10 }, singleHoleRegions)?.outer.id).toBe(
      singleHoleRegions[0]?.outer.id,
    );
    expect(findProfileRegionAtPoint({ x: 15, y: 10 }, singleHoleRegions)).toBeNull();

    // True segments + exact area rows: rectangle, circle, forward/reversed D-profile, concave arc, collinear arc, open arc
    const rectSegProfile = singleHoleProfiles.find((p) => p.kind === 'polygon');
    const circleSegProfile = singleHoleProfiles.find((p) => p.kind === 'circle');
    expect(rectSegProfile?.startMm).toBeDefined();
    expect(rectSegProfile?.segmentsMm).toHaveLength(4);
    expect(rectSegProfile?.segmentsMm?.every((s) => s.kind === 'line')).toBe(true);
    expect(rectSegProfile?.areaMm2).toBeCloseTo(600, 4);
    expect(circleSegProfile?.polygonMm).toHaveLength(24);
    expect(circleSegProfile?.segmentsMm).toEqual([
      { kind: 'circle', centerMm: { x: 15, y: 10 }, radiusMm: 5 },
    ]);
    expect(circleSegProfile?.areaMm2).toBeCloseTo(Math.PI * 25, 3);

    const makeDSketch = (reverseArc: boolean): SketchNode => ({
      ...baseSketch(),
      entities: {
        d0: { id: 'd0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        d1: { id: 'd1', kind: 'point', xMm: 40, yMm: 0, construction: false },
        dm: { id: 'dm', kind: 'point', xMm: 20, yMm: 20, construction: false },
        dl: { id: 'dl', kind: 'line', startPointId: 'd0', endPointId: 'd1', construction: false },
        da: {
          id: 'da',
          kind: 'arc',
          startPointId: reverseArc ? 'd0' : 'd1',
          endPointId: reverseArc ? 'd1' : 'd0',
          midPointId: 'dm',
          construction: false,
        },
      },
    });
    for (const reversed of [false, true]) {
      const dProf = detectSketchProfiles(makeDSketch(reversed)).profiles[0];
      expect(dProf?.areaMm2).toBeCloseTo(0.5 * Math.PI * 400, 2);
      expect(dProf?.polygonMm.length).toBeGreaterThan(10);
      expect(dProf?.segmentsMm).toHaveLength(2);
      const arcSeg = dProf?.segmentsMm?.find((s) => s.kind === 'arc');
      expect(arcSeg).toBeDefined();
      expect(arcSeg?.kind === 'arc' ? arcSeg.midMm : null).toEqual({ x: 20, y: 20 });
      // Verify end-to-end continuity from startMm back to startMm
      let cur = dProf?.startMm;
      for (const seg of dProf?.segmentsMm ?? []) {
        if (seg.kind !== 'circle') cur = seg.endMm;
      }
      expect(cur).toEqual(dProf?.startMm);
    }

    // Concave inward arc cutout on a 40 x 40 square: 1600 - 0.5 * pi * 20^2
    const concaveSketch: SketchNode = {
      ...baseSketch(),
      entities: {
        s0: { id: 's0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        s1: { id: 's1', kind: 'point', xMm: 40, yMm: 0, construction: false },
        s2: { id: 's2', kind: 'point', xMm: 40, yMm: 40, construction: false },
        s3: { id: 's3', kind: 'point', xMm: 0, yMm: 40, construction: false },
        sm: { id: 'sm', kind: 'point', xMm: 20, yMm: 20, construction: false },
        sl0: { id: 'sl0', kind: 'line', startPointId: 's0', endPointId: 's1', construction: false },
        sl1: { id: 'sl1', kind: 'line', startPointId: 's1', endPointId: 's2', construction: false },
        sa2: {
          id: 'sa2',
          kind: 'arc',
          startPointId: 's2',
          endPointId: 's3',
          midPointId: 'sm',
          construction: false,
        },
        sl3: { id: 'sl3', kind: 'line', startPointId: 's3', endPointId: 's0', construction: false },
      },
    };
    const concaveProf = detectSketchProfiles(concaveSketch).profiles[0];
    expect(concaveProf?.areaMm2).toBeCloseTo(1600 - 0.5 * Math.PI * 400, 2);

    // Reversed arc walk directly via buildSegmentsFromWalk + collinear arc fallback + bounds
    const revWalk = buildSegmentsFromWalk([
      {
        kind: 'line',
        startMm: { x: 0, y: 0 },
        endMm: { x: 40, y: 0 },
        reversed: false,
      },
      {
        kind: 'arc',
        startMm: { x: 0, y: 0 },
        endMm: { x: 40, y: 0 },
        midMm: { x: 20, y: 20 },
        reversed: true,
      },
    ]);
    expect(revWalk.startMm).toEqual({ x: 0, y: 0 });
    expect(revWalk.segmentsMm).toEqual([
      { kind: 'line', endMm: { x: 40, y: 0 } },
      { kind: 'arc', midMm: { x: 20, y: 20 }, endMm: { x: 0, y: 0 } },
    ]);
    expect(computeProfileAreaMm2(revWalk)).toBeCloseTo(0.5 * Math.PI * 400, 3);
    expect(computeProfileBoundsMm(revWalk, [{ x: 0, y: 0 }])).toEqual({
      minX: 0,
      minY: 0,
      maxX: 40,
      maxY: 20,
    });
    const collinearWalk = buildSegmentsFromWalk([
      {
        kind: 'arc',
        startMm: { x: 0, y: 0 },
        endMm: { x: 10, y: 0 },
        midMm: { x: 5, y: 0 },
        reversed: false,
      },
    ]);
    expect(collinearWalk.segmentsMm).toEqual([{ kind: 'line', endMm: { x: 10, y: 0 } }]);

    // Open line + arc chain preserves analytic arc segment
    const openMixedSketch: SketchNode = {
      ...baseSketch(),
      entities: {
        o0: { id: 'o0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        o1: { id: 'o1', kind: 'point', xMm: 20, yMm: 0, construction: false },
        o2: { id: 'o2', kind: 'point', xMm: 40, yMm: 0, construction: false },
        om: { id: 'om', kind: 'point', xMm: 30, yMm: 10, construction: false },
        ol: { id: 'ol', kind: 'line', startPointId: 'o0', endPointId: 'o1', construction: false },
        oa: {
          id: 'oa',
          kind: 'arc',
          startPointId: 'o1',
          endPointId: 'o2',
          midPointId: 'om',
          construction: false,
        },
      },
    };
    const openPathsMm = detectOpenChainPaths(openMixedSketch);
    expect(openPathsMm).toHaveLength(1);
    expect(openPathsMm[0]?.segmentsMm).toHaveLength(2);
    expect(openPathsMm[0]?.segmentsMm.some((s) => s.kind === 'arc')).toBe(true);

    const outer60x40 = mkPoly('outer60', rectPts(0, 0, 60, 40));
    const holeA = mkPoly('holeA', rectPts(5, 5, 20, 20));
    const holeB = mkPoly('holeB', rectPts(35, 5, 50, 20));
    const twoHoleRegions = buildProfileRegions([outer60x40, holeA, holeB]);
    expect(twoHoleRegions).toHaveLength(1);
    expect(twoHoleRegions[0]?.holes.map((h) => h.id)).toEqual(['holeA', 'holeB']);
    expect(twoHoleRegions[0]?.netAreaMm2).toBeCloseTo(2400 - 225 - 225, 3);

    const midHole = mkPoly('midHole', rectPts(5, 5, 55, 35));
    const island = mkPoly('island', rectPts(15, 10, 35, 25));
    const islandRegions = buildProfileRegions([outer60x40, midHole, island]);
    expect(islandRegions).toHaveLength(2);
    expect(islandRegions[0]?.outer.id).toBe('outer60');
    expect(islandRegions[0]?.depth).toBe(0);
    expect(islandRegions[0]?.holes.map((h) => h.id)).toEqual(['midHole']);
    expect(islandRegions[0]?.netAreaMm2).toBeCloseTo(2400 - 1500, 3);
    expect(islandRegions[1]?.outer.id).toBe('island');
    expect(islandRegions[1]?.depth).toBe(2);
    expect(islandRegions[1]?.holes).toHaveLength(0);
    expect(islandRegions[1]?.netAreaMm2).toBeCloseTo(300, 3);
    expect(findProfileRegionAtPoint({ x: 25, y: 15 }, islandRegions)?.outer.id).toBe('island');
    expect(findProfileRegionAtPoint({ x: 10, y: 15 }, islandRegions)).toBeNull();

    const disjointB = mkPoly('disjointB', rectPts(100, 0, 120, 20));
    const disjointRegions = buildProfileRegions([rect30x20, disjointB]);
    expect(disjointRegions).toHaveLength(2);
    expect(disjointRegions.every((r) => r.holes.length === 0)).toBe(true);

    const touchingEdge = mkPoly('touchEdge', rectPts(0, 5, 10, 15));
    const touchingSibling = mkPoly('touchSibling', rectPts(30, 0, 50, 20));
    const touchingRegions = buildProfileRegions([rect30x20, touchingEdge, touchingSibling]);
    expect(touchingRegions).toHaveLength(3);
    expect(touchingRegions.every((r) => r.holes.length === 0)).toBe(true);

    const overlapping = mkPoly('overlap', rectPts(20, 5, 40, 15));
    const overlappingRegions = buildProfileRegions([rect30x20, overlapping]);
    expect(overlappingRegions).toHaveLength(2);
    expect(overlappingRegions.every((r) => r.holes.length === 0)).toBe(true);

    const reversedRegions = buildProfileRegions([island, midHole, outer60x40]);
    expect(
      reversedRegions.map((r) => ({
        id: r.outer.id,
        depth: r.depth,
        holes: r.holes.map((h) => h.id),
      })),
    ).toEqual([
      { id: 'island', depth: 2, holes: [] },
      { id: 'outer60', depth: 0, holes: ['midHole'] },
    ]);
  });

  it('skips reference entities when detecting closed profiles and open paths', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        rp0: { id: 'rp0', kind: 'point', xMm: 0, yMm: 0, construction: false, reference: true },
        rp1: { id: 'rp1', kind: 'point', xMm: 60, yMm: 0, construction: false, reference: true },
        rp2: { id: 'rp2', kind: 'point', xMm: 60, yMm: 40, construction: false, reference: true },
        rp3: { id: 'rp3', kind: 'point', xMm: 0, yMm: 40, construction: false, reference: true },
        rl0: {
          id: 'rl0',
          kind: 'line',
          startPointId: 'rp0',
          endPointId: 'rp1',
          construction: false,
          reference: true,
        },
        rl1: {
          id: 'rl1',
          kind: 'line',
          startPointId: 'rp1',
          endPointId: 'rp2',
          construction: false,
          reference: true,
        },
        rl2: {
          id: 'rl2',
          kind: 'line',
          startPointId: 'rp2',
          endPointId: 'rp3',
          construction: false,
          reference: true,
        },
        rl3: {
          id: 'rl3',
          kind: 'line',
          startPointId: 'rp3',
          endPointId: 'rp0',
          construction: false,
          reference: true,
        },
      },
    };
    const refOnly = detectSketchProfiles(sketch);
    expect(refOnly.profiles).toHaveLength(0);
    expect(refOnly.openPaths).toHaveLength(0);

    const withCircle: SketchNode = {
      ...sketch,
      entities: {
        ...sketch.entities,
        cc: { id: 'cc', kind: 'point', xMm: 30, yMm: 20, construction: false },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'cc',
          diameterMm: 10,
          construction: false,
        },
      },
    };
    const inner = detectSketchProfiles(withCircle);
    expect(inner.profiles).toHaveLength(1);
    expect(inner.profiles[0]?.kind).toBe('circle');
  });

  it('extracts a closed profile from a non-construction ellipse and ignores construction ellipses', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        ec: { id: 'ec', kind: 'point', xMm: 12, yMm: -5, construction: false },
        el: {
          id: 'el',
          kind: 'ellipse',
          centerPointId: 'ec',
          majorRadiusMm: 20,
          minorRadiusMm: 10,
          angleDeg: 30,
          construction: false,
        },
        ec2: { id: 'ec2', kind: 'point', xMm: 0, yMm: 0, construction: false },
        elConst: {
          id: 'elConst',
          kind: 'ellipse',
          centerPointId: 'ec2',
          majorRadiusMm: 15,
          minorRadiusMm: 5,
          angleDeg: 0,
          construction: true,
        },
      },
    };

    const result = detectSketchProfiles(sketch);
    expect(result.profiles).toHaveLength(1);
    expect(result.profiles[0]?.entityIds).toEqual(['el']);
    const expectedArea = Math.PI * 20 * 10;
    expect(result.profiles[0]?.areaMm2).toBeCloseTo(expectedArea, -1);
    expect(result.openPaths).toHaveLength(0);
  });

  it('exposes nested holes separately in buildPickableProfileRegions and assigns stable ids to open chains', () => {
    const rectLoop = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
      id,
      index: id === 'outer60' ? 0 : 1,
      label: id,
      kind: 'polygon' as const,
      entityIds: [id],
      pointIds: [`${id}-p0`, `${id}-p1`, `${id}-p2`, `${id}-p3`],
      centroidMm: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
      closed: true as const,
      polygonMm: [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
      areaMm2: Math.abs((x1 - x0) * (y1 - y0)),
    });
    const outer = rectLoop('outer60', 0, 0, 60, 40);
    const innerHole = rectLoop('hole15', 15, 10, 45, 30);

    // Default buildProfileRegions keeps only the outer ring with the hole cut out.
    const defaultRegions = buildProfileRegions([outer, innerHole]);
    expect(defaultRegions).toHaveLength(1);

    // Pickable regions expose both the outer ring and the nested hole independently.
    const pickable = buildPickableProfileRegions([outer, innerHole]);
    expect(pickable).toHaveLength(2);
    expect(findProfileRegionAtPoint({ x: 30, y: 20 }, pickable)?.outer.id).toBe('hole15');
    expect(findProfileRegionAtPoint({ x: 5, y: 5 }, pickable)?.outer.id).toBe('outer60');

    const openSketch: SketchNode = {
      ...baseSketch(),
      entities: {
        a0: { id: 'a0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        a1: { id: 'a1', kind: 'point', xMm: 20, yMm: 0, construction: false },
        b0: { id: 'b0', kind: 'point', xMm: 0, yMm: 20, construction: false },
        b1: { id: 'b1', kind: 'point', xMm: 20, yMm: 20, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'a0', endPointId: 'a1', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'b0', endPointId: 'b1', construction: false },
      },
    };
    const chains = detectOpenChainPaths(openSketch);
    expect(chains).toHaveLength(2);
    expect(chains.map((c) => c.id)).toEqual(['curve:l1', 'curve:l2']);
  });
});
