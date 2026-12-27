import {
  updateAxisCommand,
  updatePlaneCommand,
  updatePointCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import { Vector3 } from 'three';
import { fromV3 } from './scanAlignmentMath';
import type { ExtendedFittedPrimitive } from './scanExtendedPrimitives';
import { pointToConeDist, pointToTorusDist } from './scanExtendedPrimitivesMath';
import { makeBasisFromNormal } from './scanPrimitivesMath';

export type PrimitiveConstraintKind =
  'parallel' | 'perpendicular' | 'coaxial' | 'coincident' | 'fixed-distance';

export type FittedPrimitiveEntry = {
  readonly id: string;
  readonly name: string;
  readonly scanId: NodeId;
  readonly unconstrained: ExtendedFittedPrimitive;
  readonly constrained: ExtendedFittedPrimitive;
  readonly createdNodeIds: readonly NodeId[];
  readonly constraintsApplied: readonly string[];
};

export type PrimitiveConstraintResult = {
  readonly kind: PrimitiveConstraintKind;
  readonly anchorId: string;
  readonly targetId: string;
  readonly targetDistanceMm: number | null;
  readonly updatedTarget: ExtendedFittedPrimitive;
  readonly angleDeltaDeg: number;
  readonly shiftDeltaMm: number;
  readonly rmsBeforeMm: number;
  readonly rmsAfterMm: number;
  readonly rmsDeltaMm: number;
  readonly summary: string;
};

function getAxis(p: ExtendedFittedPrimitive): Vec3 | null {
  if (p.kind === 'plane' || p.kind === 'circle') return p.normal;
  if (p.kind === 'cylinder' || p.kind === 'cone' || p.kind === 'torus') return p.axis;
  return null;
}

function getOrigin(p: ExtendedFittedPrimitive): Vec3 {
  if (p.kind === 'circle' || p.kind === 'sphere' || p.kind === 'torus') return p.centerMm;
  return p.originMm;
}

function withAxis(p: ExtendedFittedPrimitive, nextAxisRaw: Vec3): ExtendedFittedPrimitive {
  const b = makeBasisFromNormal(nextAxisRaw);
  if (p.kind === 'plane' || p.kind === 'circle') {
    return { ...p, normal: b.normal, xAxis: b.xAxis };
  }
  if (p.kind === 'cylinder' || p.kind === 'cone' || p.kind === 'torus') {
    return { ...p, axis: b.normal };
  }
  return p;
}

function withOrigin(p: ExtendedFittedPrimitive, nextOrigin: Vec3): ExtendedFittedPrimitive {
  if (p.kind === 'circle' || p.kind === 'sphere' || p.kind === 'torus') {
    return { ...p, centerMm: nextOrigin };
  }
  if (p.kind === 'cone') {
    const shift = {
      x: nextOrigin.x - p.originMm.x,
      y: nextOrigin.y - p.originMm.y,
      z: nextOrigin.z - p.originMm.z,
    };
    return {
      ...p,
      originMm: nextOrigin,
      apexMm: { x: p.apexMm.x + shift.x, y: p.apexMm.y + shift.y, z: p.apexMm.z + shift.z },
    };
  }
  return { ...p, originMm: nextOrigin };
}

function angleBetweenDeg(a: Vec3, b: Vec3): number {
  const va = new Vector3(a.x, a.y, a.z).normalize();
  const vb = new Vector3(b.x, b.y, b.z).normalize();
  const dot = Math.max(-1, Math.min(1, Math.abs(va.dot(vb))));
  return (Math.acos(dot) * 180) / Math.PI;
}

/** Evaluates exact point-to-primitive RMS distance for all 6 primitive types. */
export function evaluatePrimitiveRms(
  primitive: ExtendedFittedPrimitive,
  worldPoints: readonly Vec3[],
): number {
  if (worldPoints.length === 0) return primitive.rmsErrorMm;
  let sumSq = 0;
  for (const p of worldPoints) {
    let err: number;
    if (primitive.kind === 'plane') {
      const o = primitive.originMm;
      const n = primitive.normal;
      err = Math.abs((p.x - o.x) * n.x + (p.y - o.y) * n.y + (p.z - o.z) * n.z);
    } else if (primitive.kind === 'cylinder') {
      const o = primitive.originMm;
      const ax = primitive.axis;
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const dz = p.z - o.z;
      const t = dx * ax.x + dy * ax.y + dz * ax.z;
      const rho = Math.hypot(dx - t * ax.x, dy - t * ax.y, dz - t * ax.z);
      err = Math.abs(rho - primitive.radiusMm);
    } else if (primitive.kind === 'circle') {
      const c = primitive.centerMm;
      const n = primitive.normal;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const dz = p.z - c.z;
      const z = dx * n.x + dy * n.y + dz * n.z;
      const rho = Math.hypot(dx - z * n.x, dy - z * n.y, dz - z * n.z);
      err = Math.hypot(rho - primitive.radiusMm, z);
    } else if (primitive.kind === 'sphere') {
      const c = primitive.centerMm;
      err = Math.abs(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) - primitive.radiusMm);
    } else if (primitive.kind === 'cone') {
      err = pointToConeDist(
        p,
        new Vector3(primitive.apexMm.x, primitive.apexMm.y, primitive.apexMm.z),
        new Vector3(primitive.axis.x, primitive.axis.y, primitive.axis.z),
        (primitive.halfAngleDeg * Math.PI) / 180,
      );
    } else {
      err = Math.abs(
        pointToTorusDist(
          p,
          new Vector3(primitive.centerMm.x, primitive.centerMm.y, primitive.centerMm.z),
          new Vector3(primitive.axis.x, primitive.axis.y, primitive.axis.z),
          primitive.majorRadiusMm,
          primitive.minorRadiusMm,
        ),
      );
    }
    sumSq += err * err;
  }
  return Math.sqrt(sumSq / worldPoints.length);
}

function applyFixedDistance(
  anchor: ExtendedFittedPrimitive,
  target: ExtendedFittedPrimitive,
  dist: number,
): ExtendedFittedPrimitive {
  const aAxis = getAxis(anchor);
  const aOrig = getOrigin(anchor);
  const tOrig = getOrigin(target);
  if (aAxis && (target.kind === 'plane' || target.kind === 'circle')) {
    const va = new Vector3(aAxis.x, aAxis.y, aAxis.z).normalize();
    const ao = new Vector3(aOrig.x, aOrig.y, aOrig.z);
    const curD = new Vector3(tOrig.x, tOrig.y, tOrig.z).sub(ao).dot(va);
    const sign = curD >= 0 ? 1 : -1;
    const next = ao.addScaledVector(va, sign * dist);
    return withOrigin(withAxis(target, fromV3(curD >= 0 ? va : va.clone().negate())), fromV3(next));
  }
  const ao = new Vector3(aOrig.x, aOrig.y, aOrig.z);
  let dir = new Vector3(tOrig.x, tOrig.y, tOrig.z).sub(ao);
  if (dir.lengthSq() < 1e-8) dir = new Vector3(1, 0, 0);
  return withOrigin(target, fromV3(ao.addScaledVector(dir.normalize(), dist)));
}

function computeConstrainedTarget(
  anchor: ExtendedFittedPrimitive,
  target: ExtendedFittedPrimitive,
  kind: PrimitiveConstraintKind,
  distanceMm?: number,
): { readonly updated: ExtendedFittedPrimitive; readonly targetDistanceMm: number | null } {
  const aAxis = getAxis(anchor);
  const tAxis = getAxis(target);
  const aOrig = getOrigin(anchor);
  const tOrig = getOrigin(target);
  if (kind === 'fixed-distance') {
    const dist = Math.max(0, distanceMm ?? 0);
    return { updated: applyFixedDistance(anchor, target, dist), targetDistanceMm: dist };
  }
  if (kind === 'parallel' || kind === 'coaxial') {
    if (!aAxis || !tAxis) throw new Error(`${kind} constraint requires two oriented primitives.`);
    const va = new Vector3(aAxis.x, aAxis.y, aAxis.z).normalize();
    if (va.dot(new Vector3(tAxis.x, tAxis.y, tAxis.z).normalize()) < 0) va.negate();
    const oriented = withAxis(target, fromV3(va));
    if (kind === 'parallel') return { updated: oriented, targetDistanceMm: null };
    const ao = new Vector3(aOrig.x, aOrig.y, aOrig.z);
    const proj = ao.addScaledVector(va, new Vector3(tOrig.x, tOrig.y, tOrig.z).sub(ao).dot(va));
    return { updated: withOrigin(oriented, fromV3(proj)), targetDistanceMm: null };
  }
  if (kind === 'perpendicular') {
    if (!aAxis || !tAxis) {
      throw new Error('Perpendicular constraint requires two oriented primitives.');
    }
    const va = new Vector3(aAxis.x, aAxis.y, aAxis.z).normalize();
    const vt = new Vector3(tAxis.x, tAxis.y, tAxis.z).normalize();
    let ortho = vt.clone().addScaledVector(va, -vt.dot(va));
    if (ortho.lengthSq() < 1e-8) {
      const ref = Math.abs(va.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
      ortho = ref.addScaledVector(va, -ref.dot(va));
    }
    return { updated: withAxis(target, fromV3(ortho.normalize())), targetDistanceMm: null };
  }
  if (anchor.kind === 'plane' && target.kind === 'plane') {
    const va = new Vector3(anchor.normal.x, anchor.normal.y, anchor.normal.z).normalize();
    if (va.dot(new Vector3(target.normal.x, target.normal.y, target.normal.z)) < 0) va.negate();
    return {
      updated: withOrigin(withAxis(target, fromV3(va)), anchor.originMm),
      targetDistanceMm: null,
    };
  }
  if (anchor.kind === 'plane') {
    const va = new Vector3(anchor.normal.x, anchor.normal.y, anchor.normal.z).normalize();
    const ao = new Vector3(anchor.originMm.x, anchor.originMm.y, anchor.originMm.z);
    const to = new Vector3(tOrig.x, tOrig.y, tOrig.z);
    return {
      updated: withOrigin(target, fromV3(to.addScaledVector(va, -to.clone().sub(ao).dot(va)))),
      targetDistanceMm: null,
    };
  }
  const pt =
    anchor.kind === 'cylinder' || anchor.kind === 'cone' ? anchor.originMm : anchor.centerMm;
  return { updated: withOrigin(target, pt), targetDistanceMm: null };
}

/**
 * Applies a design-intent constraint (`parallel`, `perpendicular`, `coaxial`, `coincident`,
 * `fixed-distance`) moving `target` to satisfy `anchor` while keeping `unconstrained` intact.
 */
export function applyPrimitiveConstraint(
  anchorEntry: FittedPrimitiveEntry,
  targetEntry: FittedPrimitiveEntry,
  kind: PrimitiveConstraintKind,
  opts?: {
    readonly distanceMm?: number | undefined;
    readonly targetWorldPoints?: readonly Vec3[] | undefined;
  },
): PrimitiveConstraintResult {
  const anchor = anchorEntry.constrained;
  const target = targetEntry.constrained;
  const { updated, targetDistanceMm } = computeConstrainedTarget(
    anchor,
    target,
    kind,
    opts?.distanceMm,
  );
  const aAxis = getAxis(anchor);
  const tAxis = getAxis(target);
  const newAxis = getAxis(updated);
  const tOrig = getOrigin(target);
  const newOrig = getOrigin(updated);
  const angleDeltaDeg = aAxis && tAxis && newAxis ? angleBetweenDeg(tAxis, newAxis) : 0;
  const shiftDeltaMm = Math.hypot(newOrig.x - tOrig.x, newOrig.y - tOrig.y, newOrig.z - tOrig.z);
  const rmsBeforeMm = evaluatePrimitiveRms(target, opts?.targetWorldPoints ?? []);
  const rmsAfterMm = evaluatePrimitiveRms(updated, opts?.targetWorldPoints ?? []);
  const rmsDeltaMm = rmsAfterMm - rmsBeforeMm;
  const label = kind === 'fixed-distance' ? `Distance ${String(targetDistanceMm ?? 0)} mm` : kind;
  return {
    kind,
    anchorId: anchorEntry.id,
    targetId: targetEntry.id,
    targetDistanceMm,
    updatedTarget: updated,
    angleDeltaDeg,
    shiftDeltaMm,
    rmsBeforeMm,
    rmsAfterMm,
    rmsDeltaMm,
    summary: `${label}: Δangle ${angleDeltaDeg.toFixed(2)}° · Δshift ${shiftDeltaMm.toFixed(2)} mm · RMS ${rmsBeforeMm.toFixed(3)} → ${rmsAfterMm.toFixed(3)} mm`,
  };
}

/** Updates existing Parts reference nodes for a constrained primitive + logs RE history. */
export function buildConstrainedPrimitiveUpdateCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  entry: FittedPrimitiveEntry,
  res: PrimitiveConstraintResult,
  nextId: IdGenerator,
): readonly Command[] {
  const cmds: Command[] = [];
  const p = res.updatedTarget;
  for (const nodeId of entry.createdNodeIds) {
    const node = doc.nodes[nodeId];
    if (!node) continue;
    if (node.kind === 'plane' && (p.kind === 'plane' || p.kind === 'circle')) {
      cmds.push(
        updatePlaneCommand(nodeId, {
          originMm: p.kind === 'plane' ? p.originMm : p.centerMm,
          normal: p.normal,
          xAxis: p.xAxis,
        }),
      );
    } else if (
      node.kind === 'axis' &&
      (p.kind === 'cylinder' || p.kind === 'cone' || p.kind === 'torus')
    ) {
      cmds.push(
        updateAxisCommand(nodeId, {
          originMm: p.kind === 'torus' ? p.centerMm : p.originMm,
          direction: p.axis,
        }),
      );
    } else if (node.kind === 'point') {
      const pos =
        p.kind === 'cylinder'
          ? p.originMm
          : p.kind === 'cone'
            ? p.apexMm
            : p.kind === 'sphere' || p.kind === 'torus' || p.kind === 'circle'
              ? p.centerMm
              : p.originMm;
      cmds.push(updatePointCommand(nodeId, { positionMm: pos }));
    }
  }
  cmds.push(
    upsertScanReFeatureCommand({
      id: nextId(),
      kind: 'scan-primitive-constraint',
      name: `${entry.name} (${res.kind})`,
      scanId,
      suppressed: false,
      params: {
        constraint: res.kind,
        anchorId: res.anchorId,
        targetId: res.targetId,
        targetDistanceMm: res.targetDistanceMm,
        angleDeltaDeg: Number(res.angleDeltaDeg.toFixed(3)),
        shiftDeltaMm: Number(res.shiftDeltaMm.toFixed(3)),
        rmsBeforeMm: Number(res.rmsBeforeMm.toFixed(4)),
        rmsAfterMm: Number(res.rmsAfterMm.toFixed(4)),
      },
    }),
  );
  return cmds;
}
