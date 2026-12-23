import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbDiffPairRule,
  PcbTraceSegment,
} from '@3da/core';
import { roundMm } from './geometry';

export type DiffPairMetrics = {
  readonly pairId: string;
  readonly name: string;
  readonly posLengthMm: number;
  readonly negLengthMm: number;
  readonly skewMm: number;
  readonly withinRule: boolean;
  readonly shorterNetId: string | null;
};

/** Sums total copper trace length (mm) for one net. */
export function computeNetTraceLengthMm(data: ElectronicsProjectData, netId: string): number {
  let total = 0;
  for (const t of data.pcb2d.traces) {
    if (t.netId !== netId) continue;
    total += Math.hypot(t.x2Mm - t.x1Mm, t.y2Mm - t.y1Mm);
  }
  return roundMm(total);
}

/** Computes live positive/negative leg lengths and skew against a differential pair rule. */
export function computeDiffPairMetrics(
  data: ElectronicsProjectData,
  pair: PcbDiffPairRule,
): DiffPairMetrics {
  const posLengthMm = computeNetTraceLengthMm(data, pair.positiveNetId);
  const negLengthMm = computeNetTraceLengthMm(data, pair.negativeNetId);
  const skewMm = roundMm(Math.abs(posLengthMm - negLengthMm));
  const shorterNetId =
    skewMm <= 0.01 ? null : posLengthMm < negLengthMm ? pair.positiveNetId : pair.negativeNetId;
  return {
    pairId: pair.id,
    name: pair.name,
    posLengthMm,
    negLengthMm,
    skewMm,
    withinRule: skewMm <= pair.maxSkewMm + 0.001,
    shorterNetId,
  };
}

/** Adds or replaces a differential pair rule on `pcb2d.diffPairs`. */
export function upsertDiffPairRule(
  data: ElectronicsProjectData,
  rule: PcbDiffPairRule,
): ElectronicsProjectData {
  const existing = data.pcb2d.diffPairs ?? [];
  const next = existing.some((p) => p.id === rule.id)
    ? existing.map((p) => (p.id === rule.id ? rule : p))
    : [...existing, rule];
  return { ...data, pcb2d: { ...data.pcb2d, diffPairs: next } };
}

/** Removes a differential pair rule by ID. */
export function removeDiffPairRule(
  data: ElectronicsProjectData,
  pairId: string,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      diffPairs: (data.pcb2d.diffPairs ?? []).filter((p) => p.id !== pairId),
    },
  };
}

function offsetPolyline(
  pts: readonly ElectronicsPointMm[],
  offsetMm: number,
): readonly ElectronicsPointMm[] {
  const out: ElectronicsPointMm[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i];
    if (!cur) continue;
    const prev = pts[i - 1] ?? cur;
    const next = pts[i + 1] ?? cur;
    const dx = next.xMm - prev.xMm;
    const dy = next.yMm - prev.yMm;
    const len = Math.hypot(dx, dy) || 1;
    out.push({
      xMm: roundMm(cur.xMm - (dy / len) * offsetMm),
      yMm: roundMm(cur.yMm + (dx / len) * offsetMm),
    });
  }
  return out;
}

/** Routes coupled positive and negative parallel traces along a centerline polyline. */
export function routeDifferentialPair(
  data: ElectronicsProjectData,
  pairId: string,
  layer: PcbCopperLayer,
  centerlineMm: readonly ElectronicsPointMm[],
): ElectronicsProjectData {
  const rule = (data.pcb2d.diffPairs ?? []).find((p) => p.id === pairId);
  if (!rule || centerlineMm.length < 2) return data;
  const halfPitch = (rule.gapMm + rule.traceWidthMm) / 2;
  const posPts = offsetPolyline(centerlineMm, halfPitch);
  const negPts = offsetPolyline(centerlineMm, -halfPitch);
  const stamp = `${pairId}-${Date.now().toString(36)}`;
  const added: PcbTraceSegment[] = [];
  for (let i = 0; i + 1 < posPts.length; i += 1) {
    const p1 = posPts[i];
    const p2 = posPts[i + 1];
    const n1 = negPts[i];
    const n2 = negPts[i + 1];
    if (!p1 || !p2 || !n1 || !n2) continue;
    added.push(
      {
        id: `dp-p-${stamp}-${String(i)}`,
        netId: rule.positiveNetId,
        layer,
        widthMm: rule.traceWidthMm,
        x1Mm: p1.xMm,
        y1Mm: p1.yMm,
        x2Mm: p2.xMm,
        y2Mm: p2.yMm,
      },
      {
        id: `dp-n-${stamp}-${String(i)}`,
        netId: rule.negativeNetId,
        layer,
        widthMm: rule.traceWidthMm,
        x1Mm: n1.xMm,
        y1Mm: n1.yMm,
        x2Mm: n2.xMm,
        y2Mm: n2.yMm,
      },
    );
  }
  const kept = data.pcb2d.traces.filter(
    (t) => t.netId !== rule.positiveNetId && t.netId !== rule.negativeNetId,
  );
  return { ...data, pcb2d: { ...data.pcb2d, traces: [...kept, ...added] } };
}

function buildMeanderSegments(
  seg: PcbTraceSegment,
  extraMm: number,
  amplitudeMm: number,
  bumps: number,
): PcbTraceSegment[] {
  const dx = seg.x2Mm - seg.x1Mm;
  const dy = seg.y2Mm - seg.y1Mm;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const amp = Math.max(0.25, Math.min(amplitudeMm, extraMm / Math.max(2, bumps * 2)));
  const spanStart = len * 0.15;
  const spanLen = len * 0.7;
  const step = spanLen / (bumps * 2);
  const pts: ElectronicsPointMm[] = [
    { xMm: seg.x1Mm, yMm: seg.y1Mm },
    { xMm: roundMm(seg.x1Mm + ux * spanStart), yMm: roundMm(seg.y1Mm + uy * spanStart) },
  ];
  for (let i = 0; i < bumps; i += 1) {
    const dir = i % 2 === 0 ? 1 : -1;
    const d0 = spanStart + i * step * 2;
    const d1 = d0 + step;
    pts.push(
      { xMm: roundMm(seg.x1Mm + ux * d0), yMm: roundMm(seg.y1Mm + uy * d0) },
      {
        xMm: roundMm(seg.x1Mm + ux * d0 + nx * amp * dir),
        yMm: roundMm(seg.y1Mm + uy * d0 + ny * amp * dir),
      },
      {
        xMm: roundMm(seg.x1Mm + ux * d1 + nx * amp * dir),
        yMm: roundMm(seg.y1Mm + uy * d1 + ny * amp * dir),
      },
      { xMm: roundMm(seg.x1Mm + ux * d1), yMm: roundMm(seg.y1Mm + uy * d1) },
    );
  }
  pts.push({ xMm: seg.x2Mm, yMm: seg.y2Mm });
  const out: PcbTraceSegment[] = [];
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b || Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm) < 0.01) continue;
    out.push({
      id: `${seg.id}-m${String(i)}`,
      netId: seg.netId,
      layer: seg.layer,
      widthMm: seg.widthMm,
      x1Mm: a.xMm,
      y1Mm: a.yMm,
      x2Mm: b.xMm,
      y2Mm: b.yMm,
    });
  }
  return out;
}

/** Replaces the longest trace segment on `netId` with a serpentine trombone meander hitting `targetLengthMm`. */
export function applyMeanderLengthTune(
  data: ElectronicsProjectData,
  netId: string,
  targetLengthMm: number,
  opts?: { readonly amplitudeMm?: number | undefined; readonly bumps?: number | undefined },
): {
  readonly data: ElectronicsProjectData;
  readonly achievedMm: number;
  readonly addedMm: number;
} {
  const curLen = computeNetTraceLengthMm(data, netId);
  const needed = targetLengthMm - curLen;
  if (needed <= 0.05) return { data, achievedMm: curLen, addedMm: 0 };
  let longest: PcbTraceSegment | null = null;
  let longestLen = 0;
  for (const t of data.pcb2d.traces) {
    if (t.netId !== netId) continue;
    const len = Math.hypot(t.x2Mm - t.x1Mm, t.y2Mm - t.y1Mm);
    if (len > longestLen) {
      longest = t;
      longestLen = len;
    }
  }
  if (!longest || longestLen < 2) return { data, achievedMm: curLen, addedMm: 0 };
  const bumps = Math.max(1, Math.min(12, opts?.bumps ?? Math.ceil(needed / 2)));
  const perBumpMax = opts?.amplitudeMm ?? 3.5;
  const amp = Math.min(perBumpMax, needed / (bumps * 2));
  const meandered = buildMeanderSegments(longest, needed, amp, bumps);
  const traces = data.pcb2d.traces.flatMap((t) => (t.id === longest.id ? meandered : [t]));
  const next = { ...data, pcb2d: { ...data.pcb2d, traces } };
  const achievedMm = computeNetTraceLengthMm(next, netId);
  return { data: next, achievedMm, addedMm: roundMm(achievedMm - curLen) };
}

/** QuickTune: automatically meanders the shorter leg of a differential pair to close skew. */
export function quickTuneDiffPair(
  data: ElectronicsProjectData,
  pairId: string,
): { readonly data: ElectronicsProjectData; readonly metrics: DiffPairMetrics | null } {
  const rule = (data.pcb2d.diffPairs ?? []).find((p) => p.id === pairId);
  if (!rule) return { data, metrics: null };
  const before = computeDiffPairMetrics(data, rule);
  if (before.withinRule || !before.shorterNetId) return { data, metrics: before };
  const target = Math.max(before.posLengthMm, before.negLengthMm);
  const tuned = applyMeanderLengthTune(data, before.shorterNetId, target);
  return { data: tuned.data, metrics: computeDiffPairMetrics(tuned.data, rule) };
}
