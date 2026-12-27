import { describe, expect, it } from 'vitest';
import { addAxisCommand, addPlaneCommand, createDocument } from '@3da/core';
import {
  applyPrimitiveConstraint,
  buildConstrainedPrimitiveUpdateCommands,
  type FittedPrimitiveEntry,
} from './scanPrimitiveConstraints';

function makePlaneEntry(id: string, z: number, tiltX = 0): FittedPrimitiveEntry {
  const nLen = Math.hypot(tiltX, 1);
  const prim = {
    kind: 'plane' as const,
    originMm: { x: 0, y: 0, z },
    normal: { x: tiltX / nLen, y: 0, z: 1 / nLen },
    xAxis: { x: 1, y: 0, z: 0 },
    rmsErrorMm: 0.05,
    maxErrorMm: 0.1,
    inlierPct: 98,
    inlierCount: 40,
  };
  return {
    id,
    name: id,
    scanId: 'scan-1',
    unconstrained: prim,
    constrained: prim,
    createdNodeIds: [`node-${id}`],
    constraintsApplied: [],
  };
}

function makeCylEntry(id: string, xOffset: number, tiltX = 0): FittedPrimitiveEntry {
  const len = Math.hypot(tiltX, 1);
  const prim = {
    kind: 'cylinder' as const,
    originMm: { x: xOffset, y: 0, z: 0 },
    axis: { x: tiltX / len, y: 0, z: 1 / len },
    radiusMm: 5,
    diameterMm: 10,
    heightMm: 20,
    rmsErrorMm: 0.04,
    maxErrorMm: 0.08,
    inlierPct: 96,
    inlierCount: 30,
  };
  return {
    id,
    name: id,
    scanId: 'scan-1',
    unconstrained: prim,
    constrained: prim,
    createdNodeIds: [`axis-${id}`],
    constraintsApplied: [],
  };
}

describe('scanPrimitiveConstraints (F3.7)', () => {
  it('enforces parallel, perpendicular, coaxial, coincident, and fixed-distance with exact deltas', () => {
    const pA = makePlaneEntry('pA', 0, 0);
    const pB = makePlaneEntry('pB', 12, 0.12);

    const par = applyPrimitiveConstraint(pA, pB, 'parallel');
    expect(par.angleDeltaDeg).toBeGreaterThan(5);
    expect(par.updatedTarget.kind === 'plane' && Math.abs(par.updatedTarget.normal.z)).toBeCloseTo(
      1,
      5,
    );

    const perp = applyPrimitiveConstraint(pA, pB, 'perpendicular');
    expect(
      perp.updatedTarget.kind === 'plane' && Math.abs(perp.updatedTarget.normal.z),
    ).toBeCloseTo(0, 5);

    const dist = applyPrimitiveConstraint(pA, pB, 'fixed-distance', { distanceMm: 25 });
    expect(dist.updatedTarget.kind === 'plane' && dist.updatedTarget.originMm.z).toBeCloseTo(25, 4);
    expect(dist.shiftDeltaMm).toBeCloseTo(13, 3);

    const coinc = applyPrimitiveConstraint(pA, pB, 'coincident');
    expect(coinc.updatedTarget.kind === 'plane' && coinc.updatedTarget.originMm.z).toBeCloseTo(
      0,
      5,
    );

    const cA = makeCylEntry('cA', 0, 0);
    const cB = makeCylEntry('cB', 1.8, 0.08);
    const coax = applyPrimitiveConstraint(cA, cB, 'coaxial');
    expect(coax.updatedTarget.kind === 'cylinder' && coax.updatedTarget.originMm.x).toBeCloseTo(
      0,
      5,
    );
    expect(
      coax.updatedTarget.kind === 'cylinder' && Math.abs(coax.updatedTarget.axis.z),
    ).toBeCloseTo(1, 5);
    expect(coax.angleDeltaDeg).toBeGreaterThan(4);
    expect(coax.shiftDeltaMm).toBeCloseTo(1.8, 3);

    const doc = createDocument();
    const axCmd = addAxisCommand({
      id: 'axis-cB',
      kind: 'axis',
      name: 'Axis cB',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 1.8, y: 0, z: 0 },
      direction: { x: 0.08, y: 0, z: 1 },
      source: { kind: 'two-points', pointA: { x: 0, y: 0, z: 0 }, pointB: { x: 0, y: 0, z: 10 } },
    });
    const plCmd = addPlaneCommand({
      id: 'node-pB',
      kind: 'plane',
      name: 'Plane pB',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 12 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'free' },
    });
    expect(axCmd).toBeDefined();
    expect(plCmd).toBeDefined();
    const docWithNode = {
      ...doc,
      nodes: {
        ...doc.nodes,
        'axis-cB': {
          id: 'axis-cB',
          kind: 'axis' as const,
          name: 'Axis cB',
          parentId: doc.activeComponentId,
          visible: true,
          locked: false,
          originMm: { x: 1.8, y: 0, z: 0 },
          direction: { x: 0.08, y: 0, z: 1 },
          source: {
            kind: 'two-points' as const,
            pointA: { x: 0, y: 0, z: 0 },
            pointB: { x: 0, y: 0, z: 10 },
          },
        },
      },
    };
    const cmds = buildConstrainedPrimitiveUpdateCommands(
      docWithNode,
      'scan-1',
      cB,
      coax,
      () => 'rec-1',
    );
    expect(cmds).toHaveLength(2);
  });
});
