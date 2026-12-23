import type { ElectronicsSimulationConfig } from '@3da/core';
import {
  computeElementPowers,
  diodeState,
  nodeIndex,
  runAcSweep,
  type SpiceSimulationResult,
  type SpiceTraceSeries,
} from './spiceAcSolver';
import { solveRealLinear } from './spiceLinearMath';
import type { SpiceCircuit, SpiceElement } from './spiceNetlistBuilder';

export type { SpiceSimulationResult, SpiceTraceSeries };

type DcSolveOpts = {
  readonly overrideSourceName?: string | undefined;
  readonly overrideSourceV?: number | undefined;
  readonly tSec?: number | undefined;
  readonly dtSec?: number | undefined;
  readonly prevVoltages?: Readonly<Record<string, number>> | undefined;
  readonly prevIndCurrents?: ReadonlyMap<string, number> | undefined;
};

const TRACE_PALETTE = ['#2ec4c6', '#ff9f1c', '#a855f7', '#4ea8de', '#f97316', '#84cc16'];

function evalVoltageSource(
  el: Extract<SpiceElement, { kind: 'V' }>,
  tSec: number | undefined,
  dcOverride?: number,
): number {
  if (dcOverride !== undefined) return dcOverride;
  if (tSec === undefined || !el.wave) return el.dc;
  if (el.wave.type === 'sin') {
    return el.wave.offset + el.wave.amp * Math.sin(2 * Math.PI * el.wave.freqHz * tSec);
  }
  const t = tSec - el.wave.delayS;
  if (t < 0) return el.wave.vLow;
  const phase = (t % el.wave.periodS) / el.wave.periodS;
  return phase < el.wave.duty ? el.wave.vHigh : el.wave.vLow;
}

function evalLogicGate(
  el: Extract<SpiceElement, { kind: 'LOGIC' }>,
  vOf: (name: string) => number,
): number {
  const th = el.vHigh / 2;
  const a = vOf(el.inA) >= th;
  const b = el.inB ? vOf(el.inB) >= th : false;
  const high =
    el.gate === 'INV'
      ? !a
      : el.gate === 'AND'
        ? a && b
        : el.gate === 'OR'
          ? a || b
          : el.gate === 'NAND'
            ? !(a && b)
            : el.gate === 'NOR'
              ? !(a || b)
              : a !== b;
  return high ? el.vHigh : 0;
}

function buildNodeMap(circuit: SpiceCircuit): Map<string, number> {
  const map = new Map<string, number>();
  circuit.nodes.forEach((n, idx) => {
    map.set(n, idx);
  });
  return map;
}

function stampRealConductance(a: number[][], i: number, j: number, g: number): void {
  if (i >= 0) {
    const ri = a[i];
    if (ri) ri[i] = (ri[i] ?? 0) + g;
  }
  if (j >= 0) {
    const rj = a[j];
    if (rj) rj[j] = (rj[j] ?? 0) + g;
  }
  if (i >= 0 && j >= 0) {
    const ri = a[i];
    const rj = a[j];
    if (ri) ri[j] = (ri[j] ?? 0) - g;
    if (rj) rj[i] = (rj[i] ?? 0) - g;
  }
}

function stampRealVSource(
  a: number[][],
  b: number[],
  n1: number,
  n2: number,
  rowIdx: number,
  val: number,
): void {
  const row = a[rowIdx];
  if (!row) return;
  if (n1 >= 0) {
    row[n1] = 1;
    const rn1 = a[n1];
    if (rn1) rn1[rowIdx] = 1;
  }
  if (n2 >= 0) {
    row[n2] = -1;
    const rn2 = a[n2];
    if (rn2) rn2[rowIdx] = -1;
  }
  b[rowIdx] = val;
}

function stampRealElement(
  a: number[][],
  b: number[],
  el: SpiceElement,
  nodeMap: ReadonlyMap<string, number>,
  guess: readonly number[],
  opts: DcSolveOpts,
): void {
  const vOfGuess = (node: string): number => {
    const idx = nodeIndex(node, nodeMap);
    return idx >= 0 ? (guess[idx] ?? 0) : 0;
  };
  if (el.kind === 'R') {
    stampRealConductance(
      a,
      nodeIndex(el.n1, nodeMap),
      nodeIndex(el.n2, nodeMap),
      1 / Math.max(1e-6, el.value),
    );
    return;
  }
  if (el.kind === 'I') {
    const i1 = nodeIndex(el.n1, nodeMap);
    const i2 = nodeIndex(el.n2, nodeMap);
    if (i1 >= 0) b[i1] = (b[i1] ?? 0) - el.dc;
    if (i2 >= 0) b[i2] = (b[i2] ?? 0) + el.dc;
    return;
  }
  if (el.kind === 'C') {
    if (!opts.dtSec || !opts.prevVoltages) return;
    const gEq = el.value / opts.dtSec;
    const vPrev = (opts.prevVoltages[el.n1] ?? 0) - (opts.prevVoltages[el.n2] ?? 0);
    const i1 = nodeIndex(el.n1, nodeMap);
    const i2 = nodeIndex(el.n2, nodeMap);
    stampRealConductance(a, i1, i2, gEq);
    if (i1 >= 0) b[i1] = (b[i1] ?? 0) + gEq * vPrev;
    if (i2 >= 0) b[i2] = (b[i2] ?? 0) - gEq * vPrev;
    return;
  }
  if (el.kind === 'L') {
    const i1 = nodeIndex(el.n1, nodeMap);
    const i2 = nodeIndex(el.n2, nodeMap);
    if (opts.dtSec && opts.prevIndCurrents) {
      const gEq = opts.dtSec / Math.max(1e-12, el.value);
      const iPrev = opts.prevIndCurrents.get(el.name) ?? 0;
      stampRealConductance(a, i1, i2, gEq);
      if (i1 >= 0) b[i1] = (b[i1] ?? 0) - iPrev;
      if (i2 >= 0) b[i2] = (b[i2] ?? 0) + iPrev;
    } else {
      stampRealConductance(a, i1, i2, 1e3);
    }
    return;
  }
  if (el.kind === 'D') {
    const { id, gd, vd } = diodeState(vOfGuess(el.n1) - vOfGuess(el.n2), el);
    const iEq = id - gd * vd;
    const i1 = nodeIndex(el.n1, nodeMap);
    const i2 = nodeIndex(el.n2, nodeMap);
    stampRealConductance(a, i1, i2, gd);
    if (i1 >= 0) b[i1] = (b[i1] ?? 0) - iEq;
    if (i2 >= 0) b[i2] = (b[i2] ?? 0) + iEq;
  }
}

function solveDcState(
  circuit: SpiceCircuit,
  nodeMap: ReadonlyMap<string, number>,
  opts: DcSolveOpts = {},
): { readonly voltages: Record<string, number>; readonly indCurrents: Map<string, number> } {
  const numNodes = nodeMap.size;
  const vSources = circuit.elements.filter((e) => e.kind === 'V');
  const logicGates = circuit.elements.filter((e) => e.kind === 'LOGIC');
  const hasDiode = circuit.elements.some((e) => e.kind === 'D');
  const size = numNodes + vSources.length + logicGates.length;
  let guess = new Array<number>(size).fill(0);
  const maxIter = hasDiode ? 80 : 24;
  for (let iter = 0; iter < maxIter; iter += 1) {
    const a: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const b = new Array<number>(size).fill(0);
    for (let i = 0; i < numNodes; i += 1) stampRealConductance(a, i, -1, 1e-12);
    for (const el of circuit.elements) stampRealElement(a, b, el, nodeMap, guess, opts);
    vSources.forEach((vs, idx) => {
      const ov = vs.name === opts.overrideSourceName ? opts.overrideSourceV : undefined;
      const val = evalVoltageSource(vs, opts.tSec, ov);
      stampRealVSource(
        a,
        b,
        nodeIndex(vs.n1, nodeMap),
        nodeIndex(vs.n2, nodeMap),
        numNodes + idx,
        val,
      );
    });
    logicGates.forEach((lg, idx) => {
      const outV = evalLogicGate(lg, (n) => {
        const idxN = nodeIndex(n, nodeMap);
        return idxN >= 0 ? (guess[idxN] ?? 0) : 0;
      });
      stampRealVSource(
        a,
        b,
        nodeIndex(lg.out, nodeMap),
        -1,
        numNodes + vSources.length + idx,
        outV,
      );
    });
    const nextRaw = solveRealLinear(a, b);
    const next = new Array<number>(size);
    let maxDiff = 0;
    for (let k = 0; k < size; k += 1) {
      const rawStep = (nextRaw[k] ?? 0) - (guess[k] ?? 0);
      const step = hasDiode && k < numNodes ? Math.max(-0.15, Math.min(0.15, rawStep)) : rawStep;
      next[k] = (guess[k] ?? 0) + step;
      maxDiff = Math.max(maxDiff, Math.abs(step));
    }
    guess = next;
    if (maxDiff < 1e-6) break;
  }
  const voltages: Record<string, number> = { '0': 0 };
  for (const [name, idx] of nodeMap.entries()) voltages[name] = guess[idx] ?? 0;
  const indCurrents = new Map<string, number>();
  for (const el of circuit.elements) {
    if (el.kind === 'L' && opts.dtSec) {
      const iPrev = opts.prevIndCurrents?.get(el.name) ?? 0;
      const vDrop = (voltages[el.n1] ?? 0) - (voltages[el.n2] ?? 0);
      indCurrents.set(el.name, iPrev + (opts.dtSec / Math.max(1e-12, el.value)) * vDrop);
    }
  }
  return { voltages, indCurrents };
}

function runSweepLoop(
  circuit: SpiceCircuit,
  nodeMap: ReadonlyMap<string, number>,
  config: ElectronicsSimulationConfig,
  probeNodes: readonly string[],
  hooks?: {
    readonly onProgress?: (done: number, total: number) => void;
    readonly isCancelled?: () => boolean;
  },
): { xValues: number[]; series: Map<string, number[]> } {
  const series = new Map<string, number[]>(probeNodes.map((n) => [n, []]));
  const xValues: number[] = [];
  if (config.analysis === 'dc') {
    const step = Math.max(0.01, Math.abs(config.dcStepV));
    const count = Math.max(
      2,
      Math.min(200, Math.floor(Math.abs(config.dcStopV - config.dcStartV) / step) + 1),
    );
    for (let i = 0; i < count; i += 1) {
      if (hooks?.isCancelled?.()) break;
      const vSrc = config.dcStartV + ((config.dcStopV - config.dcStartV) * i) / (count - 1);
      const res = solveDcState(circuit, nodeMap, {
        overrideSourceName: config.sourceName,
        overrideSourceV: vSrc,
      });
      xValues.push(vSrc);
      for (const n of probeNodes) series.get(n)?.push(res.voltages[n] ?? 0);
    }
    return { xValues, series };
  }
  const dt = Math.max(1e-7, config.tranStepUs * 1e-6);
  const stopS = Math.max(dt * 2, config.tranStopUs * 1e-6);
  const steps = Math.min(400, Math.max(10, Math.round(stopS / dt)));
  let prevV: Record<string, number> = Object.fromEntries(circuit.nodes.map((n) => [n, 0]));
  let prevI = new Map<string, number>();
  for (let s = 0; s <= steps; s += 1) {
    if (hooks?.isCancelled?.()) break;
    const tSec = s * dt;
    const res = solveDcState(circuit, nodeMap, {
      tSec,
      dtSec: dt,
      prevVoltages: prevV,
      prevIndCurrents: prevI,
    });
    prevV = res.voltages;
    prevI = res.indCurrents;
    xValues.push(tSec * 1e6);
    for (const n of probeNodes) series.get(n)?.push(res.voltages[n] ?? 0);
    if (s % 25 === 0) hooks?.onProgress?.(s + 1, steps);
  }
  return { xValues, series };
}

/** Runs offline SPICE simulation (`.op`, `.dc`, `.ac`, or `.tran`) via clean-room MNA. */
export function runSpiceSimulation(
  circuit: SpiceCircuit,
  config: ElectronicsSimulationConfig,
  hooks?: {
    readonly onProgress?: (done: number, total: number) => void;
    readonly isCancelled?: () => boolean;
  },
): SpiceSimulationResult {
  const t0 = performance.now();
  const nodeMap = buildNodeMap(circuit);
  const op = solveDcState(circuit, nodeMap);
  const opPowers = computeElementPowers(circuit, op.voltages);
  if (config.analysis === 'op') {
    return {
      analysis: 'op',
      title: circuit.title,
      xLabel: 'Node',
      xValues: circuit.nodes.map((_, i) => i),
      logX: false,
      nodeVoltages: op.voltages,
      elementPowersW: opPowers,
      traces: [
        {
          label: 'DC OP (V)',
          nodeName: 'op',
          unit: 'V',
          colorHex: '#2ec4c6',
          values: circuit.nodes.map((n) => op.voltages[n] ?? 0),
        },
      ],
      netlistText: circuit.netlistText,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
  if (config.analysis === 'ac') {
    return runAcSweep(
      circuit,
      nodeMap,
      config,
      op.voltages,
      t0,
      circuit.netlistText,
      hooks?.onProgress,
    );
  }
  const activeProbes = config.probes.filter((p) => p.enabled && circuit.nodes.includes(p.nodeName));
  const probeNodes =
    activeProbes.length > 0 ? activeProbes.map((p) => p.nodeName) : circuit.nodes.slice(0, 2);
  const { xValues, series } = runSweepLoop(circuit, nodeMap, config, probeNodes, hooks);
  return {
    analysis: config.analysis,
    title: circuit.title,
    xLabel: config.analysis === 'dc' ? 'V' : 'µs',
    xValues,
    logX: false,
    nodeVoltages: op.voltages,
    elementPowersW: opPowers,
    traces: probeNodes.map((n, idx) => ({
      label: `V(${n})`,
      nodeName: n,
      unit: 'V' as const,
      colorHex: TRACE_PALETTE[idx % TRACE_PALETTE.length] ?? '#2ec4c6',
      values: series.get(n) ?? [],
    })),
    netlistText: circuit.netlistText,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
