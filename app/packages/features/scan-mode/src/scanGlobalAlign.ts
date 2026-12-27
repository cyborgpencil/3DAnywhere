import {
  updateScanNodeCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ScanTransform,
} from '@3da/core';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import {
  IDENTITY_SCAN_TRANSFORM,
  composeScanTransformMatrix,
  decomposeRigidTransformMatrix,
} from './scanAlignmentMath';
import { refineRegistrationIcp } from './scanRegistration';
import { solveLinearSystem } from './scanRegistrationMath';
import type { ScanPointCloudData } from './scanTypes';

export type GlobalAlignScanEntry = {
  readonly scanId: NodeId;
  readonly name: string;
  readonly cloud: ScanPointCloudData;
  readonly transform: ScanTransform;
  readonly locked?: boolean | undefined;
};

export type GlobalAlignPairEdge = {
  readonly scanAId: NodeId;
  readonly scanBId: NodeId;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly overlapPct: number;
  readonly inlierCount: number;
  readonly active: boolean;
  readonly prunedReason: string | null;
};

export type GlobalAlignOptions = {
  readonly fixedScanId: NodeId;
  readonly maxDistanceMm?: number | undefined;
  readonly minOverlapPct?: number | undefined;
  readonly maxOuterIterations?: number | undefined;
  readonly icpIterationsPerPair?: number | undefined;
  readonly maxSamples?: number | undefined;
};

export type GlobalAlignResult = {
  readonly fixedScanId: NodeId;
  readonly transforms: Readonly<Record<NodeId, ScanTransform>>;
  readonly pairwiseMatrix: readonly GlobalAlignPairEdge[];
  readonly initialMeanRmsMm: number;
  readonly finalMeanRmsMm: number;
  readonly activeEdgeCount: number;
  readonly prunedEdgeCount: number;
  readonly outerIterations: number;
  readonly converged: boolean;
  readonly warning: string | null;
};

type EdgeObservation = {
  readonly aIdx: number;
  readonly bIdx: number;
  readonly edge: GlobalAlignPairEdge;
  readonly relTwist: readonly number[];
  readonly weight: number;
};

function matrixToTwist(m: Matrix4): readonly number[] {
  const pos = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  m.decompose(pos, quat, scale);
  const e = new Euler().setFromQuaternion(quat, 'XYZ');
  return [pos.x, pos.y, pos.z, e.x, e.y, e.z];
}

function twistToMatrix(twist: readonly number[]): Matrix4 {
  const quat = new Quaternion().setFromEuler(
    new Euler(twist[3] ?? 0, twist[4] ?? 0, twist[5] ?? 0, 'XYZ'),
  );
  return new Matrix4().compose(
    new Vector3(twist[0] ?? 0, twist[1] ?? 0, twist[2] ?? 0),
    quat,
    new Vector3(1, 1, 1),
  );
}

function meanActiveRms(edges: readonly GlobalAlignPairEdge[]): number {
  const active = edges.filter((e) => e.active);
  if (active.length === 0) return 0;
  return active.reduce((sum, e) => sum + e.rmsErrorMm, 0) / active.length;
}

function evaluatePairwiseObservations(
  entries: readonly GlobalAlignScanEntry[],
  curTransforms: readonly ScanTransform[],
  opts: {
    readonly maxDistanceMm: number;
    readonly minOverlapPct: number;
    readonly icpIterationsPerPair: number;
    readonly maxSamples: number;
  },
): {
  readonly observations: readonly EdgeObservation[];
  readonly edges: readonly GlobalAlignPairEdge[];
} {
  const observations: EdgeObservation[] = [];
  const edges: GlobalAlignPairEdge[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const ea = entries[i];
      const eb = entries[j];
      const ta = curTransforms[i] ?? IDENTITY_SCAN_TRANSFORM;
      const tb = curTransforms[j] ?? IDENTITY_SCAN_TRANSFORM;
      if (!ea || !eb) continue;
      // Compute rigid update moving B onto A via ICP.
      const res = refineRegistrationIcp(eb.cloud, tb, ea.cloud, ta, {
        maxDistanceMm: opts.maxDistanceMm,
        maxIterations: opts.icpIterationsPerPair,
        maxSamples: opts.maxSamples,
      });
      const weakOverlap = res.overlapPct < opts.minOverlapPct;
      const tooFew = res.inlierCount < 6;
      const active = !weakOverlap && !tooFew;
      const prunedReason = tooFew
        ? `Only ${String(res.inlierCount)} inliers (<6)`
        : weakOverlap
          ? `Overlap ${res.overlapPct.toFixed(0)}% < ${opts.minOverlapPct.toFixed(0)}%`
          : null;
      const edge: GlobalAlignPairEdge = {
        scanAId: ea.scanId,
        scanBId: eb.scanId,
        rmsErrorMm: res.rmsErrorMm,
        maxErrorMm: res.maxErrorMm,
        overlapPct: res.overlapPct,
        inlierCount: res.inlierCount,
        active,
        prunedReason,
      };
      edges.push(edge);
      if (active) {
        const curMatB = composeScanTransformMatrix({ ...tb, scale: { x: 1, y: 1, z: 1 } });
        const icpMatB = composeScanTransformMatrix({
          ...res.transform,
          scale: { x: 1, y: 1, z: 1 },
        });
        const deltaMat = new Matrix4().multiplyMatrices(icpMatB, curMatB.clone().invert());
        const relTwist = matrixToTwist(deltaMat);
        const weight = Math.max(0.1, res.overlapPct / 100) / Math.max(0.05, res.rmsErrorMm);
        observations.push({ aIdx: i, bIdx: j, edge, relTwist, weight });
      }
    }
  }
  return { observations, edges };
}

function solvePoseGraphTwists(
  scanCount: number,
  fixedMask: readonly boolean[],
  observations: readonly EdgeObservation[],
): readonly (readonly number[])[] | null {
  const freeMap = new Int32Array(scanCount).fill(-1);
  let freeCount = 0;
  for (let i = 0; i < scanCount; i += 1) {
    if (!fixedMask[i]) {
      freeMap[i] = freeCount;
      freeCount += 1;
    }
  }
  if (freeCount === 0 || observations.length === 0) return null;
  const dim = freeCount * 6;
  const jtj = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const jtr = new Array<number>(dim).fill(0);
  for (let d = 0; d < dim; d += 1) {
    const row = jtj[d];
    if (row) row[d] = 1e-4; // Levenberg damping
  }
  // For each active edge (A, B) with desired relative correction deltaB = tb' - tb:
  // residual on each of 6 twist components is (dx_B - dx_A) - relTwist.
  for (const obs of observations) {
    const fiA = freeMap[obs.aIdx] ?? -1;
    const fiB = freeMap[obs.bIdx] ?? -1;
    const w = obs.weight;
    for (let k = 0; k < 6; k += 1) {
      const rVal = obs.relTwist[k] ?? 0;
      if (fiA >= 0) {
        const ia = fiA * 6 + k;
        const rowA = jtj[ia];
        if (rowA) rowA[ia] = (rowA[ia] ?? 0) + w;
        jtr[ia] = (jtr[ia] ?? 0) - w * rVal;
      }
      if (fiB >= 0) {
        const ib = fiB * 6 + k;
        const rowB = jtj[ib];
        if (rowB) rowB[ib] = (rowB[ib] ?? 0) + w;
        jtr[ib] = (jtr[ib] ?? 0) + w * rVal;
      }
      if (fiA >= 0 && fiB >= 0) {
        const ia = fiA * 6 + k;
        const ib = fiB * 6 + k;
        const rowA = jtj[ia];
        const rowB = jtj[ib];
        if (rowA) rowA[ib] = (rowA[ib] ?? 0) - w;
        if (rowB) rowB[ia] = (rowB[ia] ?? 0) - w;
      }
    }
  }
  const sol = solveLinearSystem(jtj, jtr);
  if (!sol) return null;
  const out: (readonly number[])[] = [];
  for (let i = 0; i < scanCount; i += 1) {
    const fi = freeMap[i] ?? -1;
    if (fi < 0) out.push([0, 0, 0, 0, 0, 0]);
    else out.push(sol.slice(fi * 6, fi * 6 + 6));
  }
  return out;
}

function applyTwistUpdates(
  curTransforms: ScanTransform[],
  fixedMask: readonly boolean[],
  twists: readonly (readonly number[])[],
): { readonly maxTrans: number; readonly maxRotDeg: number } {
  let maxTrans = 0;
  let maxRotDeg = 0;
  for (let i = 0; i < curTransforms.length; i += 1) {
    if (fixedMask[i]) continue;
    const tw = twists[i];
    const base = curTransforms[i];
    if (!tw || !base) continue;
    const tNorm = Math.hypot(tw[0] ?? 0, tw[1] ?? 0, tw[2] ?? 0);
    const rDeg = Math.hypot(tw[3] ?? 0, tw[4] ?? 0, tw[5] ?? 0) * (180 / Math.PI);
    if (tNorm > maxTrans) maxTrans = tNorm;
    if (rDeg > maxRotDeg) maxRotDeg = rDeg;
    const rigidBase = composeScanTransformMatrix({ ...base, scale: { x: 1, y: 1, z: 1 } });
    curTransforms[i] = decomposeRigidTransformMatrix(
      new Matrix4().multiplyMatrices(twistToMatrix(tw), rigidBase),
      base.scale,
    );
  }
  return { maxTrans, maxRotDeg };
}

/**
 * Simultaneously refines rigid transforms across 3+ overlapping scans via a weighted SE(3)
 * pose graph over pairwise ICP observations. Fixed and locked scans stay immutable; no scaling.
 */
export function runGlobalMultiScanAlignment(
  entries: readonly GlobalAlignScanEntry[],
  opts: GlobalAlignOptions,
): GlobalAlignResult {
  if (entries.length < 2) {
    throw new Error('Select at least 2 scans for global multi-scan alignment.');
  }
  const pairOpts = {
    maxDistanceMm: opts.maxDistanceMm ?? 10,
    minOverlapPct: opts.minOverlapPct ?? 15,
    icpIterationsPerPair: opts.icpIterationsPerPair ?? 10,
    maxSamples: opts.maxSamples ?? 200,
  };
  const maxOuterIterations = opts.maxOuterIterations ?? 5;
  const fixedMask = entries.map((e) => e.scanId === opts.fixedScanId || Boolean(e.locked));
  const curTransforms: ScanTransform[] = entries.map((e) => ({
    positionMm: { ...e.transform.positionMm },
    rotationDeg: { ...e.transform.rotationDeg },
    scale: { ...e.transform.scale },
  }));

  let initialMeanRmsMm = 0;
  let converged = false;
  let outerIterations = 0;
  let lastEdges: readonly GlobalAlignPairEdge[] = [];
  for (let iter = 0; iter < maxOuterIterations; iter += 1) {
    outerIterations = iter + 1;
    const { observations, edges } = evaluatePairwiseObservations(entries, curTransforms, pairOpts);
    lastEdges = edges;
    if (iter === 0) initialMeanRmsMm = meanActiveRms(edges);
    if (observations.length === 0) break;
    const twists = solvePoseGraphTwists(entries.length, fixedMask, observations);
    if (!twists) break;
    const { maxTrans, maxRotDeg } = applyTwistUpdates(curTransforms, fixedMask, twists);
    if (maxTrans < 0.01 && maxRotDeg < 0.02) {
      converged = true;
      break;
    }
  }
  const finalCheck = evaluatePairwiseObservations(entries, curTransforms, {
    ...pairOpts,
    icpIterationsPerPair: 1,
  });
  const matrixEdges = finalCheck.edges.length > 0 ? finalCheck.edges : lastEdges;
  const activeEdgeCount = matrixEdges.filter((e) => e.active).length;
  const prunedEdgeCount = matrixEdges.length - activeEdgeCount;
  const transforms: Record<NodeId, ScanTransform> = {};
  entries.forEach((e, i) => {
    const t = curTransforms[i];
    if (t) transforms[e.scanId] = t;
  });
  const warning =
    activeEdgeCount === 0
      ? 'No scan pairs met the overlap threshold. Move scans closer or increase max distance.'
      : prunedEdgeCount > 0
        ? `Pruned ${String(prunedEdgeCount)} weak pair(s) below ${pairOpts.minOverlapPct.toFixed(0)}% overlap.`
        : null;
  return {
    fixedScanId: opts.fixedScanId,
    transforms,
    pairwiseMatrix: matrixEdges,
    initialMeanRmsMm,
    finalMeanRmsMm: meanActiveRms(matrixEdges),
    activeEdgeCount,
    prunedEdgeCount,
    outerIterations,
    converged,
    warning,
  };
}

/** Emits undoable `updateScanNodeCommand` updates for moved scans + global-align history record. */
export function buildGlobalAlignCommands(
  entries: readonly GlobalAlignScanEntry[],
  result: GlobalAlignResult,
  nextId: IdGenerator,
): readonly Command[] {
  const cmds: Command[] = [];
  let movedCount = 0;
  for (const e of entries) {
    if (e.scanId === result.fixedScanId || e.locked) continue;
    const next = result.transforms[e.scanId];
    if (!next) continue;
    movedCount += 1;
    cmds.push(updateScanNodeCommand(e.scanId, { transform: next }, `Global align ${e.name}`));
  }
  cmds.push(
    upsertScanReFeatureCommand({
      id: nextId(),
      kind: 'scan-global-align',
      name: `Global Align (${String(entries.length)} scans)`,
      scanId: result.fixedScanId,
      suppressed: false,
      params: {
        fixedScanId: result.fixedScanId,
        scanCount: entries.length,
        movedCount,
        activeEdgeCount: result.activeEdgeCount,
        prunedEdgeCount: result.prunedEdgeCount,
        finalMeanRmsMm: Number(result.finalMeanRmsMm.toFixed(4)),
      },
    }),
  );
  return cmds;
}
