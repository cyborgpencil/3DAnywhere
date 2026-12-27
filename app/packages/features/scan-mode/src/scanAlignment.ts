import {
  addPlaneCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type ScanTransform,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { Matrix4, Vector3 } from 'three';
import {
  IDENTITY_SCAN_TRANSFORM,
  buildCovarianceFromPoints,
  composeScanTransformMatrix,
  decomposeRigidTransformMatrix,
  fitPlaneFromPoints,
  fromV3,
  inverseTransformPointByScan,
  symmetricEigen3x3,
  toV3,
  transformPointByScan,
  transformPositionsByScan,
} from './scanAlignmentMath';

export {
  IDENTITY_SCAN_TRANSFORM,
  composeScanTransformMatrix,
  decomposeRigidTransformMatrix,
  fitPlaneFromPoints,
  inverseTransformPointByScan,
  transformPointByScan,
  transformPositionsByScan,
};

export type DatumAxisName = 'X' | 'Y' | 'Z';

export type DatumFrame3D = {
  readonly originMm: Vec3Mm;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly zAxis: Vec3;
};

export type DatumPrimarySpec = {
  readonly kind: 'plane';
  readonly points: readonly Vec3[];
  readonly targetAxis: DatumAxisName;
  readonly flip: boolean;
  readonly offsetMm: number;
};

export type DatumSecondarySpec = {
  readonly kind: 'axis';
  readonly p0: Vec3;
  readonly p1: Vec3;
  readonly targetAxis: DatumAxisName;
  readonly flip: boolean;
  readonly offsetMm: number;
};

export type DatumTertiarySpec = {
  readonly kind: 'point';
  readonly point: Vec3;
  readonly offsetMm: Vec3Mm;
};

export type Datum321Spec = {
  readonly primary: DatumPrimarySpec | null;
  readonly secondary: DatumSecondarySpec | null;
  readonly tertiary: DatumTertiarySpec | null;
};

export type LockedDofState = {
  readonly tx: boolean;
  readonly ty: boolean;
  readonly tz: boolean;
  readonly rx: boolean;
  readonly ry: boolean;
  readonly rz: boolean;
};

export type Datum321Result = {
  readonly lockedDof: LockedDofState;
  readonly freeDofCount: number;
  readonly datumFrame: DatumFrame3D;
  readonly deltaMatrix: Matrix4;
  readonly nextTransform: ScanTransform;
  readonly primaryPlaneRmsMm: number | null;
};

function unitAxisVec(axis: DatumAxisName, flip: boolean): Vector3 {
  const s = flip ? -1 : 1;
  if (axis === 'X') return new Vector3(s, 0, 0);
  if (axis === 'Y') return new Vector3(0, s, 0);
  return new Vector3(0, 0, s);
}

/** Computes a rigid transform aligning a point cloud's principal axes to world XYZ at origin. */
export function computePcaAutoOrientTransform(
  positions: Float32Array,
  currentTransform?: ScanTransform,
): { readonly transform: ScanTransform; readonly frame: DatumFrame3D } {
  const n = Math.floor(positions.length / 3);
  if (n < 3) {
    throw new Error('Scan needs at least 3 points for PCA auto-orient.');
  }
  const stride = Math.max(1, Math.floor(n / 4096));
  const worldPts: Vec3[] = [];
  const mat = composeScanTransformMatrix(currentTransform);
  const tmp = new Vector3();
  for (let i = 0; i < n; i += stride) {
    tmp
      .set(positions[i * 3] ?? 0, positions[i * 3 + 1] ?? 0, positions[i * 3 + 2] ?? 0)
      .applyMatrix4(mat);
    worldPts.push(fromV3(tmp));
  }
  const { centroid, cov } = buildCovarianceFromPoints(worldPts);
  const eig = symmetricEigen3x3(cov);
  const xAxis = eig.vectors[0].clone().normalize();
  const yAxis = eig.vectors[1].clone().normalize();
  const zAxis = new Vector3().crossVectors(xAxis, yAxis).normalize();
  const frame: DatumFrame3D = {
    originMm: fromV3(centroid),
    xAxis: fromV3(xAxis),
    yAxis: fromV3(yAxis),
    zAxis: fromV3(zAxis),
  };
  const basisWorldToLocal = new Matrix4().makeBasis(xAxis, yAxis, zAxis).transpose();
  const delta = new Matrix4()
    .multiply(basisWorldToLocal)
    .multiply(new Matrix4().makeTranslation(-centroid.x, -centroid.y, -centroid.z));
  const nextMat = new Matrix4().multiplyMatrices(delta, mat);
  return {
    transform: decomposeRigidTransformMatrix(
      nextMat,
      currentTransform?.scale ?? IDENTITY_SCAN_TRANSFORM.scale,
    ),
    frame,
  };
}

/** Rotates a scan around its world centroid so its local front faces the current camera view. */
export function computeAlignToViewTransform(
  cameraForward: Vec3,
  cameraUp: Vec3,
  centroidWorld: Vec3,
  currentTransform?: ScanTransform,
): ScanTransform {
  const zAxis = toV3(cameraForward).negate().normalize();
  let yAxis = toV3(cameraUp);
  yAxis = yAxis.sub(zAxis.clone().multiplyScalar(yAxis.dot(zAxis)));
  if (yAxis.lengthSq() < 1e-8) {
    yAxis = Math.abs(zAxis.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
    yAxis.sub(zAxis.clone().multiplyScalar(yAxis.dot(zAxis)));
  }
  yAxis.normalize();
  const xAxis = new Vector3().crossVectors(yAxis, zAxis).normalize();
  const rot = new Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const c = toV3(centroidWorld);
  const delta = new Matrix4()
    .makeTranslation(c.x, c.y, c.z)
    .multiply(rot)
    .multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  const curMat = composeScanTransformMatrix(currentTransform);
  return decomposeRigidTransformMatrix(
    new Matrix4().multiplyMatrices(delta, curMat),
    currentTransform?.scale ?? IDENTITY_SCAN_TRANSFORM.scale,
  );
}

function finalizeRightHanded(axes: Record<DatumAxisName, Vector3>, rem: DatumAxisName): void {
  if (rem === 'X') axes.X.crossVectors(axes.Y, axes.Z).normalize();
  else if (rem === 'Y') axes.Y.crossVectors(axes.Z, axes.X).normalize();
  else axes.Z.crossVectors(axes.X, axes.Y).normalize();
}

function buildOrthonormalTargetAxes(
  primaryAxisName: DatumAxisName,
  primaryWorld: Vector3,
  secondarySpec: DatumSecondarySpec | null,
): { readonly x: Vector3; readonly y: Vector3; readonly z: Vector3 } {
  const axes: Record<DatumAxisName, Vector3> = {
    X: new Vector3(),
    Y: new Vector3(),
    Z: new Vector3(),
  };
  axes[primaryAxisName] = primaryWorld.clone().normalize();
  const allNames: DatumAxisName[] = ['X', 'Y', 'Z'];
  if (secondarySpec) {
    if (secondarySpec.targetAxis === primaryAxisName) {
      throw new Error('Secondary datum axis must differ from the primary datum axis.');
    }
    const raw = toV3(secondarySpec.p1).sub(toV3(secondarySpec.p0));
    if (raw.lengthSq() < 1e-8) {
      throw new Error('Pick two distinct points for the secondary datum axis.');
    }
    const pVec = axes[primaryAxisName];
    const proj = raw.sub(pVec.clone().multiplyScalar(raw.dot(pVec)));
    if (proj.lengthSq() < 1e-6) {
      throw new Error('Secondary datum axis is parallel to the primary datum plane normal.');
    }
    proj.normalize();
    axes[secondarySpec.targetAxis] = secondarySpec.flip ? proj.negate() : proj;
    const rem = allNames.find((n) => n !== primaryAxisName && n !== secondarySpec.targetAxis);
    if (rem) finalizeRightHanded(axes, rem);
  } else {
    const pVec = axes[primaryAxisName];
    const fallback = Math.abs(pVec.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const tangent = fallback.sub(pVec.clone().multiplyScalar(fallback.dot(pVec))).normalize();
    const otherNames = allNames.filter((n) => n !== primaryAxisName);
    const firstOther = otherNames[0];
    const secondOther = otherNames[1];
    if (firstOther) axes[firstOther] = tangent;
    if (secondOther) finalizeRightHanded(axes, secondOther);
  }
  return { x: axes.X, y: axes.Y, z: axes.Z };
}

function resolvePrimaryDatum(spec: Datum321Spec): {
  primaryAxisName: DatumAxisName;
  primaryWorld: Vector3;
  planeOrigin: Vector3;
  rmsMm: number | null;
} {
  if (spec.primary) {
    const fitted = fitPlaneFromPoints(spec.primary.points);
    const n = toV3(fitted.normal).normalize();
    if (spec.primary.flip) n.negate();
    return {
      primaryAxisName: spec.primary.targetAxis,
      primaryWorld: n,
      planeOrigin: toV3(fitted.origin),
      rmsMm: fitted.rmsMm,
    };
  }
  if (spec.secondary) {
    const raw = toV3(spec.secondary.p1).sub(toV3(spec.secondary.p0));
    if (raw.lengthSq() < 1e-8) {
      throw new Error('Pick two distinct points for the secondary datum axis.');
    }
    raw.normalize();
    if (spec.secondary.flip) raw.negate();
    return {
      primaryAxisName: spec.secondary.targetAxis,
      primaryWorld: raw,
      planeOrigin: toV3(spec.secondary.p0),
      rmsMm: null,
    };
  }
  return {
    primaryAxisName: 'Z',
    primaryWorld: new Vector3(0, 0, 1),
    planeOrigin: new Vector3(0, 0, 0),
    rmsMm: null,
  };
}

function computeLockedDof(spec: Datum321Spec): {
  readonly lockedDof: LockedDofState;
  readonly freeDofCount: number;
} {
  const pAxis = spec.primary?.targetAxis;
  const sAxis = spec.secondary?.targetAxis;
  const allT = Boolean(spec.tertiary);
  const allR = Boolean(spec.secondary);
  const lockedDof: LockedDofState = {
    tx: allT || pAxis === 'X' || sAxis === 'X',
    ty: allT || pAxis === 'Y' || sAxis === 'Y',
    tz: allT || pAxis === 'Z' || sAxis === 'Z',
    rx: allR || pAxis === 'Z' || pAxis === 'Y',
    ry: allR || pAxis === 'Z' || pAxis === 'X',
    rz: allR || pAxis === 'Y' || pAxis === 'X',
  };
  const freeDofCount = Object.values(lockedDof).filter((v) => !v).length;
  return { lockedDof, freeDofCount };
}

/**
 * Solves 3-2-1 datum alignment (primary plane, secondary axis, tertiary origin point).
 * Preserves `currentTransform.scale` and returns DOF lock status + world-space datum frame.
 */
export function solveDatum321Alignment(
  spec: Datum321Spec,
  currentTransform?: ScanTransform,
): Datum321Result {
  const primary = resolvePrimaryDatum(spec);
  const ortho = buildOrthonormalTargetAxes(
    primary.primaryAxisName,
    primary.primaryWorld,
    spec.primary ? spec.secondary : null,
  );
  const origin = spec.tertiary
    ? toV3(spec.tertiary.point)
    : spec.secondary
      ? toV3(spec.secondary.p0)
      : primary.planeOrigin;
  const frame: DatumFrame3D = {
    originMm: fromV3(origin),
    xAxis: fromV3(ortho.x),
    yAxis: fromV3(ortho.y),
    zAxis: fromV3(ortho.z),
  };
  const rotMat = new Matrix4().makeBasis(ortho.x, ortho.y, ortho.z).transpose();
  const desiredOffset = new Vector3();
  if (spec.primary) {
    desiredOffset.add(
      unitAxisVec(spec.primary.targetAxis, false).multiplyScalar(spec.primary.offsetMm),
    );
  }
  if (spec.secondary) {
    desiredOffset.add(
      unitAxisVec(spec.secondary.targetAxis, false).multiplyScalar(spec.secondary.offsetMm),
    );
  }
  if (spec.tertiary) desiredOffset.add(toV3(spec.tertiary.offsetMm));
  const rotatedOrigin = origin.clone().applyMatrix4(rotMat);
  const deltaMatrix = new Matrix4()
    .makeTranslation(
      desiredOffset.x - rotatedOrigin.x,
      desiredOffset.y - rotatedOrigin.y,
      desiredOffset.z - rotatedOrigin.z,
    )
    .multiply(rotMat);
  const curMat = composeScanTransformMatrix(currentTransform);
  const nextTransform = decomposeRigidTransformMatrix(
    new Matrix4().multiplyMatrices(deltaMatrix, curMat),
    currentTransform?.scale ?? IDENTITY_SCAN_TRANSFORM.scale,
  );
  const { lockedDof, freeDofCount } = computeLockedDof(spec);
  return {
    lockedDof,
    freeDofCount,
    datumFrame: frame,
    deltaMatrix,
    nextTransform,
    primaryPlaneRmsMm: primary.rmsMm,
  };
}

/** Creates a persistent Parts `PlaneNode` from a 3-2-1 datum frame for native Parts sketching. */
export function buildDatumPlaneNodeCommand(
  doc: ProjectDocument,
  frame: DatumFrame3D,
  name: string,
  nextId: IdGenerator,
): { readonly planeId: NodeId; readonly command: Command } {
  const planeId = nextId();
  const node: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    originMm: frame.originMm,
    normal: frame.zAxis,
    xAxis: frame.xAxis,
    source: { kind: 'offset', offsetMm: 0 },
    fixedPlacement: true,
  };
  return { planeId, command: addPlaneCommand(node) };
}
