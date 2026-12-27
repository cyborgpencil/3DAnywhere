import {
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ScanTransform,
  type Vec3,
} from '@3da/core';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Uint32BufferAttribute,
  Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  IDENTITY_SCAN_TRANSFORM,
  composeScanTransformMatrix,
  decomposeRigidTransformMatrix,
  transformPositionsByScan,
} from './scanAlignmentMath';
import {
  arePointsCollinear,
  huberWeight,
  rigidToMatrix4,
  solvePointToPlaneStep,
  solveWeightedKabsch,
} from './scanRegistrationMath';
import type { ScanPointCloudData } from './scanTypes';

export type ScanPointPair = {
  readonly id: string;
  readonly movingPtMm: Vec3;
  readonly fixedPtMm: Vec3;
};

export type KabschRegistrationResult = {
  readonly transform: ScanTransform;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly pairErrorsMm: readonly number[];
};

export type IcpRefineOptions = {
  readonly maxDistanceMm?: number | undefined;
  readonly maxNormalAngleDeg?: number | undefined;
  readonly maxIterations?: number | undefined;
  readonly maxSamples?: number | undefined;
  readonly movingTriangleFilter?: ReadonlySet<number> | undefined;
};

export type IcpRegistrationResult = {
  readonly transform: ScanTransform;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly overlapPct: number;
  readonly inlierCount: number;
  readonly sampleCount: number;
  readonly iterations: number;
  readonly converged: boolean;
  readonly warning: string | null;
};

function applyRigidToTransform(base: ScanTransform, deltaWorld: Matrix4): ScanTransform {
  const rigidOnly = composeScanTransformMatrix({
    positionMm: base.positionMm,
    rotationDeg: base.rotationDeg,
    scale: { x: 1, y: 1, z: 1 },
  });
  const composed = new Matrix4().multiplyMatrices(deltaWorld, rigidOnly);
  return decomposeRigidTransformMatrix(composed, base.scale);
}

/**
 * Aligns a moving scan to a fixed scan using 3+ non-collinear point pairs via Kabsch SVD.
 * Preserves the moving scan's scale factor (pure rigid motion, no scaling).
 */
export function solveKabschRigidTransform(
  movingPts: readonly Vec3[],
  fixedPts: readonly Vec3[],
  baseMovingTransform?: ScanTransform,
): KabschRegistrationResult {
  const base = baseMovingTransform ?? IDENTITY_SCAN_TRANSFORM;
  if (movingPts.length < 3 || fixedPts.length < 3 || movingPts.length !== fixedPts.length) {
    throw new Error('Pick at least 3 matching point pairs on both Moving and Fixed scans.');
  }
  if (arePointsCollinear(movingPts) || arePointsCollinear(fixedPts)) {
    throw new Error('Point pairs are collinear. Spread at least 3 pairs across the overlap.');
  }
  const { rotation, translation } = solveWeightedKabsch(movingPts, fixedPts);
  const delta = rigidToMatrix4(rotation, translation);
  const pairErrorsMm: number[] = [];
  let sumSq = 0;
  let maxErr = 0;
  for (let i = 0; i < movingPts.length; i += 1) {
    const mp = movingPts[i];
    const fp = fixedPts[i];
    if (!mp || !fp) continue;
    const tp = new Vector3(mp.x, mp.y, mp.z).applyMatrix4(delta);
    const err = Math.hypot(tp.x - fp.x, tp.y - fp.y, tp.z - fp.z);
    pairErrorsMm.push(err);
    sumSq += err * err;
    if (err > maxErr) maxErr = err;
  }
  return {
    transform: applyRigidToTransform(base, delta),
    rmsErrorMm: Math.sqrt(sumSq / Math.max(1, pairErrorsMm.length)),
    maxErrorMm: maxErr,
    pairErrorsMm,
  };
}

type SampledPt = { readonly p: Vector3; readonly n?: Vector3 | undefined };

function sampleMovingPoints(
  cloud: ScanPointCloudData,
  maxSamples: number,
  triFilter?: ReadonlySet<number>,
): readonly SampledPt[] {
  const out: SampledPt[] = [];
  if (cloud.mesh && cloud.mesh.indices.length >= 3 && triFilter && triFilter.size > 0) {
    const pos = cloud.mesh.positions;
    const idx = cloud.mesh.indices;
    const list = Array.from(triFilter);
    const step = Math.max(1, Math.floor(list.length / maxSamples));
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i < list.length; i += step) {
      const tri = list[i] ?? 0;
      const t = tri * 3;
      const ia = (idx[t] ?? 0) * 3;
      const ib = (idx[t + 1] ?? 0) * 3;
      const ic = (idx[t + 2] ?? 0) * 3;
      a.set(pos[ia] ?? 0, pos[ia + 1] ?? 0, pos[ia + 2] ?? 0);
      b.set(pos[ib] ?? 0, pos[ib + 1] ?? 0, pos[ib + 2] ?? 0);
      c.set(pos[ic] ?? 0, pos[ic + 1] ?? 0, pos[ic + 2] ?? 0);
      const center = new Vector3().add(a).add(b).add(c).divideScalar(3);
      const n = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      out.push({ p: center, n: n.lengthSq() > 0.5 ? n : undefined });
    }
    return out;
  }
  const pos = cloud.mesh ? cloud.mesh.positions : cloud.positions;
  const nrm = cloud.mesh?.normals ?? cloud.normals;
  const count = Math.floor(pos.length / 3);
  const step = Math.max(1, Math.floor(count / maxSamples));
  for (let i = 0; i < count; i += step) {
    const o = i * 3;
    const p = new Vector3(pos[o] ?? 0, pos[o + 1] ?? 0, pos[o + 2] ?? 0);
    const n =
      nrm && o + 2 < nrm.length
        ? new Vector3(nrm[o] ?? 0, nrm[o + 1] ?? 0, nrm[o + 2] ?? 0).normalize()
        : undefined;
    out.push({ p, n: n && n.lengthSq() > 0.5 ? n : undefined });
  }
  return out;
}

function buildFixedTarget(cloud: ScanPointCloudData, transform?: ScanTransform) {
  if (cloud.mesh && cloud.mesh.indices.length >= 3 && cloud.mesh.positions.length >= 9) {
    const worldPos = transformPositionsByScan(cloud.mesh.positions, transform);
    const geom = new BufferGeometry();
    geom.setAttribute('position', new Float32BufferAttribute(worldPos, 3));
    geom.setIndex(new Uint32BufferAttribute(cloud.mesh.indices, 1));
    const bvh = new MeshBVH(geom);
    return {
      query: (pt: Vector3, maxDist: number) => {
        const hit = bvh.closestPointToPoint(pt, undefined, 0, maxDist);
        if (!hit) return null;
        const tri = hit.faceIndex * 3;
        const idx = cloud.mesh?.indices;
        let normal: Vector3 | undefined;
        if (idx && tri + 2 < idx.length) {
          const i0 = (idx[tri] ?? 0) * 3;
          const i1 = (idx[tri + 1] ?? 0) * 3;
          const i2 = (idx[tri + 2] ?? 0) * 3;
          const v0 = new Vector3(worldPos[i0] ?? 0, worldPos[i0 + 1] ?? 0, worldPos[i0 + 2] ?? 0);
          const v1 = new Vector3(worldPos[i1] ?? 0, worldPos[i1 + 1] ?? 0, worldPos[i1 + 2] ?? 0);
          const v2 = new Vector3(worldPos[i2] ?? 0, worldPos[i2 + 1] ?? 0, worldPos[i2 + 2] ?? 0);
          const cross = new Vector3().crossVectors(v1.sub(v0), v2.sub(v0));
          if (cross.lengthSq() > 1e-12) normal = cross.normalize();
        }
        return { point: hit.point.clone(), distance: hit.distance, normal };
      },
      dispose: () => {
        geom.dispose();
      },
    };
  }
  const worldPos = transformPositionsByScan(cloud.positions, transform);
  const count = Math.floor(worldPos.length / 3);
  const step = Math.max(1, Math.floor(count / 2000));
  return {
    query: (pt: Vector3, maxDist: number) => {
      let bestSq = maxDist * maxDist;
      let bestIdx = -1;
      for (let i = 0; i < count; i += step) {
        const o = i * 3;
        const dx = (worldPos[o] ?? 0) - pt.x;
        const dy = (worldPos[o + 1] ?? 0) - pt.y;
        const dz = (worldPos[o + 2] ?? 0) - pt.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestSq) {
          bestSq = dSq;
          bestIdx = o;
        }
      }
      if (bestIdx < 0) return null;
      return {
        point: new Vector3(
          worldPos[bestIdx] ?? 0,
          worldPos[bestIdx + 1] ?? 0,
          worldPos[bestIdx + 2] ?? 0,
        ),
        distance: Math.sqrt(bestSq),
        normal: undefined,
      };
    },
    dispose: () => undefined,
  };
}

function runIcpStep(
  samples: readonly SampledPt[],
  target: ReturnType<typeof buildFixedTarget>,
  curMat: Matrix4,
  distGate: number,
  maxAngleCos: number,
): {
  readonly inlierCount: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly stepMat: Matrix4 | null;
  readonly converged: boolean;
} {
  const huberDelta = Math.max(0.25, distGate * 0.3);
  const rotMat = new Matrix4().extractRotation(curMat);
  const p2p: { readonly p: Vec3; readonly q: Vec3; readonly n: Vec3; readonly w: number }[] = [];
  const srcPts: Vec3[] = [];
  const dstPts: Vec3[] = [];
  const weights: number[] = [];
  let sumSq = 0;
  let localMax = 0;
  for (const s of samples) {
    const pw = s.p.clone().applyMatrix4(curMat);
    const hit = target.query(pw, distGate);
    if (!hit) continue;
    if (s.n && hit.normal) {
      const nw = s.n.clone().applyMatrix4(rotMat).normalize();
      if (Math.abs(nw.dot(hit.normal)) < maxAngleCos) continue;
    }
    const w = huberWeight(hit.distance, huberDelta);
    srcPts.push(pw);
    dstPts.push(hit.point);
    weights.push(w);
    if (hit.normal) p2p.push({ p: pw, q: hit.point, n: hit.normal, w });
    sumSq += hit.distance * hit.distance;
    if (hit.distance > localMax) localMax = hit.distance;
  }
  if (srcPts.length < 3) {
    return {
      inlierCount: srcPts.length,
      rmsErrorMm: Number.POSITIVE_INFINITY,
      maxErrorMm: Number.POSITIVE_INFINITY,
      stepMat: null,
      converged: false,
    };
  }
  let stepMat = p2p.length >= 6 ? solvePointToPlaneStep(p2p) : null;
  if (!stepMat) {
    const k = solveWeightedKabsch(srcPts, dstPts, weights);
    stepMat = rigidToMatrix4(k.rotation, k.translation);
  }
  const el = stepMat.elements;
  const moveNorm = Math.hypot(el[12], el[13], el[14]);
  const trace = el[0] + el[5] + el[10];
  const rotAngle = Math.acos(Math.max(-1, Math.min(1, (trace - 1) * 0.5)));
  return {
    inlierCount: srcPts.length,
    rmsErrorMm: Math.sqrt(sumSq / srcPts.length),
    maxErrorMm: localMax,
    stepMat,
    converged: moveNorm < 1e-3 && rotAngle < 1e-4,
  };
}

/**
 * Coarse-to-fine Huber-weighted point-to-plane (+ point-to-point fallback) ICP refinement.
 * Keeps the fixed scan locked and updates only the moving scan's rigid transform (no scaling).
 */
export function refineRegistrationIcp(
  movingCloud: ScanPointCloudData,
  movingTransform: ScanTransform | undefined,
  fixedCloud: ScanPointCloudData,
  fixedTransform: ScanTransform | undefined,
  opts?: IcpRefineOptions,
): IcpRegistrationResult {
  const baseMove = movingTransform ?? IDENTITY_SCAN_TRANSFORM;
  const maxDistStart = opts?.maxDistanceMm ?? 10;
  const maxAngleCos = Math.cos(((opts?.maxNormalAngleDeg ?? 60) * Math.PI) / 180);
  const maxIters = opts?.maxIterations ?? 24;
  const samples = sampleMovingPoints(
    movingCloud,
    opts?.maxSamples ?? 320,
    opts?.movingTriangleFilter,
  );
  const target = buildFixedTarget(fixedCloud, fixedTransform);
  let curMat = composeScanTransformMatrix(baseMove);
  let rmsErrorMm = 0;
  let maxErrorMm = 0;
  let inlierCount = 0;
  let converged = false;
  let iterations = 0;
  try {
    for (let iter = 0; iter < maxIters; iter += 1) {
      iterations = iter + 1;
      const frac = iter / Math.max(1, maxIters - 1);
      const step = runIcpStep(
        samples,
        target,
        curMat,
        maxDistStart * (1 - 0.5 * frac),
        maxAngleCos,
      );
      inlierCount = step.inlierCount;
      rmsErrorMm = step.rmsErrorMm;
      maxErrorMm = step.maxErrorMm;
      if (!step.stepMat) break;
      curMat = new Matrix4().multiplyMatrices(step.stepMat, curMat);
      if (step.converged) {
        converged = true;
        break;
      }
    }
  } finally {
    target.dispose();
  }
  const overlapPct = samples.length > 0 ? (inlierCount / samples.length) * 100 : 0;
  const warning =
    inlierCount < 3
      ? 'Insufficient overlap within max distance — add point pairs first.'
      : overlapPct < 25
        ? `Low overlap (${overlapPct.toFixed(0)}%). Check initial alignment.`
        : !converged
          ? 'ICP reached max iterations; consider increasing max distance or pairing.'
          : null;
  return {
    transform: decomposeRigidTransformMatrix(curMat, baseMove.scale),
    rmsErrorMm: Number.isFinite(rmsErrorMm) ? rmsErrorMm : 0,
    maxErrorMm: Number.isFinite(maxErrorMm) ? maxErrorMm : 0,
    overlapPct,
    inlierCount,
    sampleCount: samples.length,
    iterations,
    converged,
    warning,
  };
}

/** Builds an undoable command storing the registration summary in `doc.scanRe.features`. */
export function buildRegistrationRecordCommand(
  movingScanId: NodeId,
  fixedScanId: NodeId,
  result: Pick<IcpRegistrationResult, 'rmsErrorMm' | 'maxErrorMm' | 'overlapPct' | 'inlierCount'>,
  nextId: IdGenerator,
): Command {
  return upsertScanReFeatureCommand({
    id: nextId(),
    kind: 'scan-registration',
    name: 'Scan Registration',
    scanId: movingScanId,
    suppressed: false,
    params: {
      fixedScanId,
      rmsErrorMm: Number(result.rmsErrorMm.toFixed(4)),
      maxErrorMm: Number(result.maxErrorMm.toFixed(4)),
      overlapPct: Number(result.overlapPct.toFixed(2)),
      inlierCount: result.inlierCount,
    },
  });
}
