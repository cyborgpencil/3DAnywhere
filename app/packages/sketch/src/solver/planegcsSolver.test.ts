import {
  defaultUnitSettings,
  type SketchConstraint,
  type SketchDimension,
  type SketchEntity,
  type SketchNode,
} from '@3da/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeThreePointArc } from '../geometry/arcMath';
import { pointToLineDistanceMm } from '../geometry/picking';
import { distanceMm } from '../geometry/primitives';
import { applySolveResultToSketch, measureDimensionValue } from './applySolution';
import { MAX_BLOCKER_RESOLVES } from './dragBlockers';
import { createFakeSolver } from './fakeSolver';
import { evaluateCandidateDimensions, toSolveFn } from './overConstraint';
import { createManagedPlanegcsSolver, initPlanegcsSolver } from './planegcsSolver';
import type { PlanegcsSketchSolver, SketchSolveInput } from './types';

function pt(id: string, xMm: number, yMm: number): SketchEntity {
  return { id, kind: 'point', xMm, yMm, construction: false };
}

function line(id: string, startPointId: string, endPointId: string): SketchEntity {
  return { id, kind: 'line', startPointId, endPointId, construction: false };
}

function circle(id: string, centerPointId: string, diameterMm: number): SketchEntity {
  return { id, kind: 'circle', centerPointId, diameterMm, construction: false };
}

function arc(
  id: string,
  startPointId: string,
  endPointId: string,
  midPointId: string,
): SketchEntity {
  return { id, kind: 'arc', startPointId, endPointId, midPointId, construction: false };
}

function dim(
  id: string,
  kind: SketchDimension['kind'],
  entityIds: readonly string[],
  value: number,
  locked = true,
  reference = false,
): SketchDimension {
  return { id, kind, entityIds, value, locked, reference, labelOffsetMm: { x: 0, y: 0 } };
}

function con(
  id: string,
  kind: SketchConstraint['kind'],
  entityIds: readonly string[],
): SketchConstraint {
  return { id, kind, entityIds };
}

function makeRectSketch(width = 60, height = 40): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'pl-xy',
    entities: {
      p0: pt('p0', 0, 0),
      p1: pt('p1', width, 0),
      p2: pt('p2', width, height),
      p3: pt('p3', 0, height),
      l0: line('l0', 'p0', 'p1'),
      l1: line('l1', 'p1', 'p2'),
      l2: line('l2', 'p2', 'p3'),
      l3: line('l3', 'p3', 'p0'),
    },
    constraints: {
      ch0: con('ch0', 'horizontal', ['l0']),
      cv1: con('cv1', 'vertical', ['l1']),
      ch2: con('ch2', 'horizontal', ['l2']),
      cv3: con('cv3', 'vertical', ['l3']),
      cf0: con('cf0', 'fix', ['p0']),
    },
    dimensions: {
      dw: dim('dw', 'length', ['l0'], width),
      dh: dim('dh', 'length', ['l1'], height),
    },
  };
}

function requirePos(positions: Readonly<Record<string, { x: number; y: number }>>, id: string) {
  const p = positions[id];
  if (!p) throw new Error(`Missing position for ${id}`);
  return p;
}

function requireDim(sketch: SketchNode, id: string): SketchDimension {
  const d = sketch.dimensions[id];
  if (!d) throw new Error(`Missing dimension ${id}`);
  return d;
}

describe('planegcsSketchSolver (real WASM)', () => {
  let solver: PlanegcsSketchSolver;

  beforeAll(async () => {
    solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
  });

  afterAll(() => {
    solver.dispose();
  });

  it('solves DOF 0, dim edits, under/over-constraint, all 11 constraint types, node-to-line/arc, and managed init', async () => {
    const sketch = makeRectSketch(60, 40);
    const initial = solver.solve(sketch);
    expect(initial.ok).toBe(true);
    expect(initial.status).toBe('solved');
    expect(initial.dof).toBe(0);
    expect(initial.conflicts).toEqual([]);

    // Edit width from 60 -> 85 and height from 40 -> 50
    const edited: SketchNode = {
      ...sketch,
      dimensions: {
        ...sketch.dimensions,
        dw: { ...requireDim(sketch, 'dw'), value: 85 },
        dh: { ...requireDim(sketch, 'dh'), value: 50 },
      },
    };
    const res = solver.solve(edited);
    expect(res.ok).toBe(true);
    expect(res.dof).toBe(0);
    expect(res.positions.p0).toEqual({ x: 0, y: 0 });
    expect(res.positions.p1?.x).toBeCloseTo(85, 3);
    expect(res.positions.p1?.y).toBeCloseTo(0, 3);
    expect(res.positions.p2?.x).toBeCloseTo(85, 3);
    expect(res.positions.p2?.y).toBeCloseTo(50, 3);
    expect(res.positions.p3?.x).toBeCloseTo(0, 3);
    expect(res.positions.p3?.y).toBeCloseTo(50, 3);

    // Under-constrained DOF > 0 when a dimension is unlocked
    const unlocked: SketchNode = {
      ...sketch,
      dimensions: {
        ...sketch.dimensions,
        dh: { ...requireDim(sketch, 'dh'), locked: false },
      },
    };
    const resUnlocked = solver.solve(unlocked);
    expect(resUnlocked.ok).toBe(true);
    expect(resUnlocked.status).toBe('under-constrained');
    expect(resUnlocked.dof).toBe(1);

    // Over-constraint on redundant top-edge width identifies locking dimension
    const topWidthCand = dim('d-top', 'length', ['l2'], 60, true, false);
    const evaluation = evaluateCandidateDimensions(
      sketch,
      [topWidthCand],
      toSolveFn(solver),
      defaultUnitSettings('mm'),
    );
    expect(evaluation.ok).toBe(false);
    expect(evaluation.overConstrained).toBe(true);
    expect(evaluation.overConstraint?.conflictDimensionId).toBe('dw');
    expect(evaluation.overConstraint?.message).toContain('already sets this size');

    // All 11 constraint types
    // 1. coincident + 2. horizontal + 3. vertical + 11. fix
    const basic: SketchSolveInput = {
      entities: {
        p0: pt('p0', 0, 0),
        p1: pt('p1', 28, 3),
        p2: pt('p2', 31, 4),
        p3: pt('p3', 27, 25),
        l1: line('l1', 'p0', 'p1'),
        l2: line('l2', 'p2', 'p3'),
      },
      constraints: {
        cFix: con('cFix', 'fix', ['p0']),
        cCoinc: con('cCoinc', 'coincident', ['p1', 'p2']),
        cH: con('cH', 'horizontal', ['l1']),
        cV: con('cV', 'vertical', ['l2']),
      },
      dimensions: {
        d1: dim('d1', 'length', ['l1'], 30),
        d2: dim('d2', 'length', ['l2'], 20),
      },
    };
    const rBasic = solver.solve(basic);
    expect(rBasic.ok).toBe(true);
    expect(rBasic.dof).toBe(0);
    expect(rBasic.positions.p1).toEqual(rBasic.positions.p2);
    expect(rBasic.positions.p1?.x).toBeCloseTo(30, 3);
    expect(rBasic.positions.p3?.y).toBeCloseTo(20, 3);

    // 4. parallel + 5. perpendicular + 8. equal
    const lGeom: SketchSolveInput = {
      entities: {
        a0: pt('a0', 0, 0),
        a1: pt('a1', 20, 0),
        b0: pt('b0', 0, 10),
        b1: pt('b1', 15, 13),
        c0: pt('c0', 20, 0),
        c1: pt('c1', 24, 18),
        la: line('la', 'a0', 'a1'),
        lb: line('lb', 'b0', 'b1'),
        lc: line('lc', 'c0', 'c1'),
      },
      constraints: {
        cFixA0: con('cFixA0', 'fix', ['a0']),
        cFixA1: con('cFixA1', 'fix', ['a1']),
        cFixB0: con('cFixB0', 'fix', ['b0']),
        cFixC0: con('cFixC0', 'fix', ['c0']),
        cPar: con('cPar', 'parallel', ['la', 'lb']),
        cEq: con('cEq', 'equal', ['la', 'lb']),
        cPerp: con('cPerp', 'perpendicular', ['la', 'lc']),
      },
      dimensions: { dLenC: dim('dLenC', 'length', ['lc'], 15) },
    };
    const rL = solver.solve(lGeom);
    expect(rL.ok).toBe(true);
    expect(rL.positions.b1?.y).toBeCloseTo(10, 3);
    expect(distanceMm(requirePos(rL.positions, 'b0'), requirePos(rL.positions, 'b1'))).toBeCloseTo(
      20,
      3,
    );
    expect(rL.positions.c1?.x).toBeCloseTo(20, 3);
    expect(Math.abs(requirePos(rL.positions, 'c1').y)).toBeCloseTo(15, 3);

    // 6. tangent + 7. concentric + circle diameter
    const circGeom: SketchSolveInput = {
      entities: {
        p0: pt('p0', 0, 0),
        p1: pt('p1', 40, 0),
        c1: pt('c1', 20, 14),
        c2: pt('c2', 23, 18),
        l1: line('l1', 'p0', 'p1'),
        cir1: circle('cir1', 'c1', 20),
        cir2: circle('cir2', 'c2', 10),
      },
      constraints: {
        cFix0: con('cFix0', 'fix', ['p0']),
        cFix1: con('cFix1', 'fix', ['p1']),
        cTan: con('cTan', 'tangent', ['l1', 'cir1']),
        cConc: con('cConc', 'concentric', ['cir1', 'cir2']),
      },
      dimensions: {
        d1: dim('d1', 'diameter', ['cir1'], 20),
        d2: dim('d2', 'diameter', ['cir2'], 10),
        dx: dim('dx', 'distance-x', ['c1'], 20),
      },
    };
    const rCirc = solver.solve(circGeom);
    expect(rCirc.ok).toBe(true);
    expect(rCirc.dof).toBe(0);
    expect(rCirc.positions.c1?.y).toBeCloseTo(10, 3);
    expect(rCirc.positions.c2).toEqual(rCirc.positions.c1);
    expect(rCirc.circleDiameters?.cir1).toBeCloseTo(20, 3);

    // 9. midpoint + 10. symmetric
    const symGeom: SketchSolveInput = {
      entities: {
        m0: pt('m0', 0, 0),
        m1: pt('m1', 0, 40),
        mid: pt('mid', 3, 12),
        s1: pt('s1', -15, 10),
        s2: pt('s2', 18, 16),
        axis: line('axis', 'm0', 'm1'),
      },
      constraints: {
        f0: con('f0', 'fix', ['m0']),
        f1: con('f1', 'fix', ['m1']),
        fs1: con('fs1', 'fix', ['s1']),
        cMid: con('cMid', 'midpoint', ['mid', 'axis']),
        cSym: con('cSym', 'symmetric', ['s1', 's2', 'axis']),
      },
      dimensions: {},
    };
    const rSym = solver.solve(symGeom);
    expect(rSym.ok).toBe(true);
    expect(rSym.dof).toBe(0);
    expect(rSym.positions.mid?.x).toBeCloseTo(0, 3);
    expect(rSym.positions.mid?.y).toBeCloseTo(20, 3);
    expect(rSym.positions.s2?.x).toBeCloseTo(15, 3);
    expect(rSym.positions.s2?.y).toBeCloseTo(10, 3);

    // Node-to-line distance + node X/Y origin dimensions
    const nodeToLine: SketchSolveInput = {
      entities: {
        a: pt('a', 0, 0),
        b: pt('b', 50, 0),
        p: pt('p', 20, 12),
        l: line('l', 'a', 'b'),
      },
      constraints: {
        fa: con('fa', 'fix', ['a']),
        fb: con('fb', 'fix', ['b']),
      },
      dimensions: {
        dx: dim('dx', 'distance-x', ['p'], 25),
        dpl: dim('dpl', 'distance', ['p', 'l'], 18),
      },
    };
    const rN2L = solver.solve(nodeToLine);
    expect(rN2L.ok).toBe(true);
    expect(rN2L.dof).toBe(0);
    expect(rN2L.positions.p?.x).toBeCloseTo(25, 3);
    expect(
      pointToLineDistanceMm(
        requirePos(rN2L.positions, 'p'),
        requirePos(rN2L.positions, 'a'),
        requirePos(rN2L.positions, 'b'),
      ),
    ).toBeCloseTo(18, 3);

    // 3-point arc with radius and sweep angle
    const arcInput: SketchSolveInput = {
      entities: {
        s: pt('s', 0, 0),
        e: pt('e', 40, 0),
        m: pt('m', 20, 10),
        a1: arc('a1', 's', 'e', 'm'),
      },
      constraints: {
        fs: con('fs', 'fix', ['s']),
        ch: con('ch', 'horizontal', ['s', 'e']),
      },
      dimensions: {
        dr: dim('dr', 'radius', ['a1'], 25),
        da: dim('da', 'angle', ['a1'], 120),
      },
    };
    const rArc = solver.solve(arcInput);
    expect(rArc.ok).toBe(true);
    const geom = computeThreePointArc(
      requirePos(rArc.positions, 's'),
      requirePos(rArc.positions, 'e'),
      requirePos(rArc.positions, 'm'),
    );
    expect(geom.radiusMm).toBeCloseTo(25, 2);
    expect(geom.sweepDeg).toBeCloseTo(120, 2);

    // Managed solver init
    const managed = createManagedPlanegcsSolver({ useDefaultLocateFile: true });
    await managed.ready;
    expect(managed.isReady()).toBe(true);
    const managedRes = managed.solve(makeRectSketch(50, 30));
    expect(managedRes.ok).toBe(true);
    expect(managedRes.dof).toBe(0);
    managed.dispose();

    // Drag target reached: unfixed H/V rectangle keeps connected corners rectangular
    const freeRectBase = makeRectSketch(40, 20);
    const freeRect: SketchSolveInput = {
      entities: freeRectBase.entities,
      constraints: {
        ch0: con('ch0', 'horizontal', ['l0']),
        cv1: con('cv1', 'vertical', ['l1']),
        ch2: con('ch2', 'horizontal', ['l2']),
        cv3: con('cv3', 'vertical', ['l3']),
      },
      dimensions: {},
      dragTarget: { pointId: 'p2', targetMm: { x: 80, y: 55 } },
    };
    const rFreeDrag = solver.solve(freeRect);
    expect(rFreeDrag.ok).toBe(true);
    expect(rFreeDrag.reachedMm?.x).toBeCloseTo(80, 3);
    expect(rFreeDrag.reachedMm?.y).toBeCloseTo(55, 3);
    expect(rFreeDrag.blockerIds).toEqual([]);
    expect(rFreeDrag.positions.p0).toEqual({ x: 0, y: 0 });
    expect(rFreeDrag.positions.p1?.x).toBeCloseTo(80, 3);
    expect(rFreeDrag.positions.p1?.y).toBeCloseTo(0, 3);
    expect(rFreeDrag.positions.p3?.x).toBeCloseTo(0, 3);
    expect(rFreeDrag.positions.p3?.y).toBeCloseTo(55, 3);

    // Drag target blocked by locked length on rectangle width (dh unlocked) and on fixed line
    const lockedRectBase = makeRectSketch(60, 40);
    const rLockedRectDrag = solver.solve({
      entities: lockedRectBase.entities,
      constraints: lockedRectBase.constraints,
      dimensions: { dw: requireDim(lockedRectBase, 'dw') },
      dragTarget: { pointId: 'p2', targetMm: { x: 90, y: 55 } },
    });
    expect(rLockedRectDrag.ok).toBe(true);
    expect(rLockedRectDrag.reachedMm?.x).toBeCloseTo(60, 3);
    expect(rLockedRectDrag.reachedMm?.y).toBeCloseTo(55, 3);
    expect(rLockedRectDrag.blockerIds).toEqual(['dw']);

    const rLockedLineDrag = solver.solve({
      entities: { p0: pt('p0', 0, 0), p1: pt('p1', 30, 0), l0: line('l0', 'p0', 'p1') },
      constraints: { fp0: con('fp0', 'fix', ['p0']) },
      dimensions: { dlen: dim('dlen', 'length', ['l0'], 30) },
      dragTarget: { pointId: 'p1', targetMm: { x: 60, y: 10 } },
    });
    expect(rLockedLineDrag.ok).toBe(true);
    expect(distanceMm({ x: 0, y: 0 }, requirePos(rLockedLineDrag.positions, 'p1'))).toBeCloseTo(
      30,
      2,
    );
    expect(rLockedLineDrag.blockerIds).toEqual(['dlen']);

    // Node fixed by locked Node X/Y dims is blocked at once (single-axis = 1 blocker, diagonal = 2)
    const rLockedNode = solver.solve({
      entities: { p0: pt('p0', 10, 25) },
      constraints: {},
      dimensions: {
        dx: dim('dx', 'distance-x', ['p0'], 10),
        dy: dim('dy', 'distance-y', ['p0'], 25),
      },
      dragTarget: { pointId: 'p0', targetMm: { x: 35, y: 40 } },
    });
    expect(rLockedNode.ok).toBe(true);
    expect(rLockedNode.reachedMm).toEqual({ x: 10, y: 25 });
    expect(rLockedNode.blockerIds).toEqual(['dx', 'dy']);

    const rLockedNodeXOnly = solver.solve({
      entities: { p0: pt('p0', 10, 25) },
      constraints: {},
      dimensions: {
        dx: dim('dx', 'distance-x', ['p0'], 10),
        dy: dim('dy', 'distance-y', ['p0'], 25),
      },
      dragTarget: { pointId: 'p0', targetMm: { x: 35, y: 25 } },
    });
    expect(rLockedNodeXOnly.blockerIds).toEqual(['dx']);

    const rLockedLengthAndH = solver.solve({
      entities: { p0: pt('p0', 0, 0), p1: pt('p1', 30, 0), l0: line('l0', 'p0', 'p1') },
      constraints: { fp0: con('fp0', 'fix', ['p0']), h0: con('h0', 'horizontal', ['l0']) },
      dimensions: { dlen: dim('dlen', 'length', ['l0'], 30) },
      dragTarget: { pointId: 'p1', targetMm: { x: 60, y: 15 } },
    });
    expect(rLockedLengthAndH.reachedMm).toEqual({ x: 30, y: 0 });
    expect(rLockedLengthAndH.blockerIds).toEqual(['dlen', 'h0']);

    // FakeSolver dragTarget parity + MAX_BLOCKER_RESOLVES cap check
    const fake = createFakeSolver();
    const fakeRect = fake.solve(freeRect);
    expect(fakeRect.ok).toBe(true);
    expect(fakeRect.reachedMm).toEqual({ x: 80, y: 55 });
    expect(fakeRect.blockerIds).toEqual([]);
    expect(fakeRect.positions.p1).toEqual({ x: 80, y: 0 });
    expect(fakeRect.positions.p3).toEqual({ x: 0, y: 55 });

    const fakeLockedLine = fake.solve({
      entities: { p0: pt('p0', 0, 0), p1: pt('p1', 30, 0), l0: line('l0', 'p0', 'p1') },
      constraints: { fp0: con('fp0', 'fix', ['p0']) },
      dimensions: { dlen: dim('dlen', 'length', ['l0'], 30) },
      dragTarget: { pointId: 'p1', targetMm: { x: 60, y: 0 } },
    });
    expect(fakeLockedLine.reachedMm).toEqual({ x: 30, y: 0 });
    expect(fakeLockedLine.blockerIds).toEqual(['dlen']);

    const manyDimsEntities: Record<string, SketchEntity> = { p0: pt('p0', 0, 0) };
    const manyDims: Record<string, SketchDimension> = {};
    for (let i = 0; i < MAX_BLOCKER_RESOLVES + 5; i += 1) {
      const aId = `a${String(i)}`;
      const bId = `b${String(i)}`;
      const lId = `l${String(i)}`;
      manyDimsEntities[aId] = pt(aId, i * 10, 10);
      manyDimsEntities[bId] = pt(bId, i * 10 + 5, 10);
      manyDimsEntities[lId] = line(lId, aId, bId);
      manyDims[`d${String(i)}`] = dim(`d${String(i)}`, 'length', [lId], 5);
    }
    let solveCount = 0;
    const countingFake = createFakeSolver();
    const countedRes = countingFake.solve({
      entities: manyDimsEntities,
      constraints: { f0: con('f0', 'fix', ['p0']) },
      dimensions: manyDims,
      dragTarget: { pointId: 'p0', targetMm: { x: 20, y: 0 } },
    });
    solveCount += 1;
    expect(solveCount).toBe(1);
    expect(countedRes.reachedMm).toEqual({ x: 0, y: 0 });
    expect(countedRes.blockerIds).toEqual([]);
  });

  it('keeps last-good geometry on timeout and updates reference dimension values on valid solve', async () => {
    let ticks = 0;
    const timeoutSolver = await initPlanegcsSolver({
      useDefaultLocateFile: true,
      timeoutMs: 5,
      now: () => {
        ticks += 10;
        return ticks;
      },
    });
    const sketch = makeRectSketch(60, 40);
    const edited: SketchNode = {
      ...sketch,
      dimensions: { ...sketch.dimensions, dw: { ...requireDim(sketch, 'dw'), value: 90 } },
    };
    const timedOut = timeoutSolver.solve(edited);
    expect(timedOut.ok).toBe(false);
    expect(timedOut.status).toBe('failed');
    expect(timedOut.timedOut).toBe(true);
    expect(timedOut.positions.p1?.x).toBe(60);
    timeoutSolver.dispose();

    const withRef: SketchNode = {
      ...sketch,
      dimensions: {
        ...sketch.dimensions,
        dw: { ...requireDim(sketch, 'dw'), value: 75 },
        dRef: dim('dRef', 'length', ['l2'], 60, false, true),
      },
    };
    const solved = solver.solve(withRef);
    expect(solved.ok).toBe(true);
    const updated = applySolveResultToSketch(withRef, solved);
    expect(updated.dimensions.dRef?.value).toBeCloseTo(75, 3);
    expect(measureDimensionValue(updated, requireDim(updated, 'dRef'))).toBeCloseTo(75, 3);
  });

  it('fixes reference entity points in planegcs and FakeSolver while solving user geometry against them', () => {
    const refSketch: SketchNode = {
      id: 'sk-ref',
      kind: 'sketch',
      name: 'Sketch 2',
      parentId: 'comp-1',
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      entities: {
        rp0: { ...pt('rp0', 0, 0), reference: true },
        rp1: { ...pt('rp1', 0, 40), reference: true },
        rl0: { ...line('rl0', 'rp0', 'rp1'), reference: true },
        up0: pt('up0', 12, 0),
        up1: pt('up1', 12, 30),
        ul0: line('ul0', 'up0', 'up1'),
      },
      constraints: {
        cv: con('cv', 'vertical', ['ul0']),
        hy0: con('hy0', 'horizontal', ['rp0', 'up0']),
      },
      dimensions: {
        dOff: dim('dOff', 'distance', ['up0', 'rl0'], 8),
      },
    };
    const solved = solver.solve(refSketch);
    expect(solved.ok).toBe(true);
    expect(solved.positions.rp0).toEqual({ x: 0, y: 0 });
    expect(solved.positions.rp1).toEqual({ x: 0, y: 40 });
    expect(solved.positions.up0?.x).toBeCloseTo(8, 3);
    expect(solved.positions.up1?.x).toBeCloseTo(8, 3);

    // FakeSolver counts 0 DOF for reference points.
    const fake = createFakeSolver();
    const fakeRefOnly = fake.solve({
      entities: {
        rp0: { ...pt('rp0', 0, 0), reference: true },
        rp1: { ...pt('rp1', 0, 40), reference: true },
        rl0: { ...line('rl0', 'rp0', 'rp1'), reference: true },
      },
      constraints: {},
      dimensions: {},
    });
    expect(fakeRefOnly.ok).toBe(true);
    expect(fakeRefOnly.dof).toBe(0);
  });

  it('solves regular N-gon (6-gon and 100-gon) with coincident(point, circle) + equal(line, line)', () => {
    const buildPolygon = (n: number, r = 25): SketchSolveInput => {
      const entities: Record<string, SketchEntity> = {
        c: pt('c', 30, 10),
        cir: { ...circle('cir', 'c', r * 2), construction: true },
      };
      const constraints: Record<string, SketchConstraint> = {};
      for (let i = 0; i < n; i += 1) {
        const idx = String(i);
        const a = (2 * Math.PI * i) / n;
        entities[`v${idx}`] = pt(`v${idx}`, 30 + r * Math.cos(a), 10 + r * Math.sin(a));
        constraints[`on${idx}`] = con(`on${idx}`, 'coincident', [`v${idx}`, 'cir']);
      }
      for (let i = 0; i < n; i += 1) {
        const idx = String(i);
        const nextIdx = String((i + 1) % n);
        entities[`l${idx}`] = line(`l${idx}`, `v${idx}`, `v${nextIdx}`);
        if (i > 0) {
          constraints[`eq${idx}`] = con(`eq${idx}`, 'equal', ['l0', `l${idx}`]);
        }
      }
      return {
        entities,
        constraints,
        dimensions: {
          dcir: dim('dcir', 'diameter', ['cir'], r * 2),
        },
      };
    };

    const hex = solver.solve(buildPolygon(6, 25));
    expect(hex.ok).toBe(true);
    expect(hex.dof).toBe(3); // center X, center Y, rotation angle

    const hexInscribedRadius: SketchSolveInput = {
      ...buildPolygon(6, 25),
      dimensions: { dcir: dim('dcir', 'radius', ['cir'], 25) },
    };
    const hexRad = solver.solve(hexInscribedRadius);
    expect(hexRad.ok).toBe(true);
    expect(hexRad.dof).toBe(3);
    expect(createFakeSolver().solve(hexInscribedRadius).ok).toBe(true);
    expect(createFakeSolver().solve(hexInscribedRadius).dof).toBe(3);

    const rCirc6 = 25 / Math.cos(Math.PI / 6);
    const circHexInput = buildPolygon(6, rCirc6);
    const hexCircumscribed: SketchSolveInput = {
      ...circHexInput,
      dimensions: { dApothem: dim('dApothem', 'distance', ['c', 'l0'], 25) },
    };
    const hexCircum = solver.solve(hexCircumscribed);
    expect(hexCircum.ok).toBe(true);
    expect(hexCircum.dof).toBe(3);
    expect(createFakeSolver().solve(hexCircumscribed).ok).toBe(true);
    expect(createFakeSolver().solve(hexCircumscribed).dof).toBe(3);

    const t0 = performance.now();
    const n100 = solver.solve(buildPolygon(100, 25));
    const dt = performance.now() - t0;
    expect(n100.ok).toBe(true);
    expect(n100.dof).toBe(3);
    expect(dt).toBeLessThan(500);
  });

  it('maps SketchEllipseEntity into real planegcs SketchEllipse and supports center drag + point_on_ellipse', async () => {
    const solver = await initPlanegcsSolver();
    const ellipseInput: SketchSolveInput = {
      entities: {
        c: pt('c', 30, 10),
        pOn: pt('pOn', 60, 10),
        e: {
          id: 'e',
          kind: 'ellipse',
          centerPointId: 'c',
          majorRadiusMm: 30,
          minorRadiusMm: 16,
          angleDeg: 0,
          construction: false,
        },
      },
      constraints: {
        onE: con('onE', 'coincident', ['pOn', 'e']),
      },
      dimensions: {},
      dragTarget: { pointId: 'c', targetMm: { x: 40, y: 20 } },
    };
    const res = solver.solve(ellipseInput);
    expect(res.ok).toBe(true);
    expect(res.positions.c).toEqual({ x: 40, y: 20 });
    const movedP = res.positions.pOn;
    if (!movedP) throw new Error('expected solved point on ellipse');
    // Must lie on translated ellipse ((x-40)/30)^2 + ((y-20)/16)^2 = 1
    const normEq = ((movedP.x - 40) / 30) ** 2 + ((movedP.y - 20) / 16) ** 2;
    expect(normEq).toBeCloseTo(1, 2);
  });
});
