import type { ElectronicsSimulationConfig } from '@3da/core';
import { cAbs, cAdd, cArgDeg, solveComplexLinear, type Complex } from './spiceLinearMath';
import type { SpiceCircuit, SpiceElement } from './spiceNetlistBuilder';

export type SpiceTraceSeries = {
  readonly label: string;
  readonly nodeName: string;
  readonly unit: 'V' | 'dB' | 'deg' | 'A';
  readonly colorHex: string;
  readonly values: readonly number[];
};

export type SpiceSimulationResult = {
  readonly analysis: ElectronicsSimulationConfig['analysis'];
  readonly title: string;
  readonly xLabel: string;
  readonly xValues: readonly number[];
  readonly logX: boolean;
  readonly nodeVoltages: Readonly<Record<string, number>>;
  readonly elementPowersW: Readonly<Record<string, number>>;
  readonly traces: readonly SpiceTraceSeries[];
  readonly cutoffHz?: number | undefined;
  readonly netlistText: string;
  readonly elapsedMs: number;
};

const VT = 0.02585;

/** Maps a SPICE node name to its MNA matrix index, or `-1` for ground. */
export function nodeIndex(node: string, map: ReadonlyMap<string, number>): number {
  if (node === '0' || node === 'gnd' || node === 'GND') return -1;
  return map.get(node) ?? -1;
}

/** Computes Shockley diode current and linearized conductance with safe exponent clamping. */
export function diodeState(
  vdRaw: number,
  el: Extract<SpiceElement, { kind: 'D' }>,
): { id: number; gd: number; vd: number } {
  const nVt = (el.nFactor ?? 1.2) * VT;
  const isA = el.isA ?? 1e-12;
  const vd = Math.max(-5, Math.min(1.2, vdRaw));
  const expArg = Math.min(40, vd / nVt);
  const expV = Math.exp(expArg);
  const id = isA * (expV - 1);
  const gd = Math.max(1e-12, (isA / nVt) * expV);
  return { id, gd, vd };
}

/** Computes steady-state power dissipation (W) for resistors and forward-biased diodes. */
export function computeElementPowers(
  circuit: SpiceCircuit,
  voltages: Readonly<Record<string, number>>,
): Record<string, number> {
  const powers: Record<string, number> = {};
  for (const el of circuit.elements) {
    if (el.kind === 'R') {
      const v = (voltages[el.n1] ?? 0) - (voltages[el.n2] ?? 0);
      powers[el.name] = (v * v) / Math.max(1e-6, el.value);
    } else if (el.kind === 'D') {
      const { id, vd } = diodeState((voltages[el.n1] ?? 0) - (voltages[el.n2] ?? 0), el);
      powers[el.name] = Math.max(0, vd * id);
    }
  }
  return powers;
}

function stampComplexAdmittance(a: Complex[][], i: number, j: number, y: Complex): void {
  if (i >= 0) {
    const ri = a[i];
    if (ri) ri[i] = cAdd(ri[i] ?? { re: 0, im: 0 }, y);
  }
  if (j >= 0) {
    const rj = a[j];
    if (rj) rj[j] = cAdd(rj[j] ?? { re: 0, im: 0 }, y);
  }
  if (i >= 0 && j >= 0) {
    const ri = a[i];
    const rj = a[j];
    const neg: Complex = { re: -y.re, im: -y.im };
    if (ri) ri[j] = cAdd(ri[j] ?? { re: 0, im: 0 }, neg);
    if (rj) rj[i] = cAdd(rj[i] ?? { re: 0, im: 0 }, neg);
  }
}

function solveAcFrequencyPoint(
  circuit: SpiceCircuit,
  nodeMap: ReadonlyMap<string, number>,
  dcVoltages: Readonly<Record<string, number>>,
  freq: number,
  targetNode: string,
): { db: number; phase: number } {
  const numNodes = nodeMap.size;
  const vSources = circuit.elements.filter((e) => e.kind === 'V');
  const size = numNodes + vSources.length;
  const omega = 2 * Math.PI * freq;
  const a: Complex[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ re: 0, im: 0 })),
  );
  const b: Complex[] = Array.from({ length: size }, () => ({ re: 0, im: 0 }));
  for (let i = 0; i < numNodes; i += 1) stampComplexAdmittance(a, i, -1, { re: 1e-12, im: 0 });
  for (const el of circuit.elements) {
    if (el.kind === 'R') {
      stampComplexAdmittance(a, nodeIndex(el.n1, nodeMap), nodeIndex(el.n2, nodeMap), {
        re: 1 / Math.max(1e-6, el.value),
        im: 0,
      });
    } else if (el.kind === 'C') {
      stampComplexAdmittance(a, nodeIndex(el.n1, nodeMap), nodeIndex(el.n2, nodeMap), {
        re: 0,
        im: omega * el.value,
      });
    } else if (el.kind === 'L') {
      stampComplexAdmittance(a, nodeIndex(el.n1, nodeMap), nodeIndex(el.n2, nodeMap), {
        re: 0,
        im: -1 / Math.max(1e-12, omega * el.value),
      });
    } else if (el.kind === 'D') {
      const { gd } = diodeState((dcVoltages[el.n1] ?? 0) - (dcVoltages[el.n2] ?? 0), el);
      stampComplexAdmittance(a, nodeIndex(el.n1, nodeMap), nodeIndex(el.n2, nodeMap), {
        re: gd,
        im: 0,
      });
    }
  }
  vSources.forEach((vs, idx) => {
    const r = numNodes + idx;
    const n1 = nodeIndex(vs.n1, nodeMap);
    const n2 = nodeIndex(vs.n2, nodeMap);
    const row = a[r];
    if (row) {
      if (n1 >= 0) {
        row[n1] = { re: 1, im: 0 };
        const rn = a[n1];
        if (rn) rn[r] = { re: 1, im: 0 };
      }
      if (n2 >= 0) {
        row[n2] = { re: -1, im: 0 };
        const rn = a[n2];
        if (rn) rn[r] = { re: -1, im: 0 };
      }
    }
    b[r] = { re: vs.acMag ?? 0, im: 0 };
  });
  const sol = solveComplexLinear(a, b);
  const outC = sol[nodeIndex(targetNode, nodeMap)] ?? { re: 0, im: 0 };
  return { db: 20 * Math.log10(Math.max(1e-9, cAbs(outC))), phase: cArgDeg(outC) };
}

/** Runs logarithmic AC small-signal Bode sweep using complex MNA around the DC operating point. */
export function runAcSweep(
  circuit: SpiceCircuit,
  nodeMap: ReadonlyMap<string, number>,
  config: ElectronicsSimulationConfig,
  dcVoltages: Readonly<Record<string, number>>,
  elapsedStart: number,
  netlistText: string,
  onProgress?: (done: number, total: number) => void,
): SpiceSimulationResult {
  const decades = Math.max(0.1, Math.log10(config.acStopHz / config.acStartHz));
  const totalPts = Math.max(5, Math.min(400, Math.round(decades * config.acPointsPerDec)));
  const freqs: number[] = [];
  const targetNode = circuit.nodes.includes('out') ? 'out' : (circuit.nodes[0] ?? 'out');
  const magDb: number[] = [];
  const phaseDeg: number[] = [];
  let cutoffHz: number | undefined;
  for (let p = 0; p < totalPts; p += 1) {
    const frac = p / Math.max(1, totalPts - 1);
    const freq = config.acStartHz * Math.pow(config.acStopHz / config.acStartHz, frac);
    const pt = solveAcFrequencyPoint(circuit, nodeMap, dcVoltages, freq, targetNode);
    freqs.push(freq);
    magDb.push(pt.db);
    phaseDeg.push(pt.phase);
    if (cutoffHz === undefined && pt.db <= (magDb[0] ?? 0) - 3) cutoffHz = freq;
    if (p % 10 === 0) onProgress?.(p + 1, totalPts);
  }
  return {
    analysis: 'ac',
    title: circuit.title,
    xLabel: 'Hz',
    xValues: freqs,
    logX: true,
    nodeVoltages: dcVoltages,
    elementPowersW: computeElementPowers(circuit, dcVoltages),
    cutoffHz,
    traces: [
      {
        label: `|V(${targetNode})|`,
        nodeName: targetNode,
        unit: 'dB',
        colorHex: '#2ec4c6',
        values: magDb,
      },
      {
        label: `∠V(${targetNode})`,
        nodeName: targetNode,
        unit: 'deg',
        colorHex: '#ff9f1c',
        values: phaseDeg,
      },
    ],
    netlistText,
    elapsedMs: Math.round(performance.now() - elapsedStart),
  };
}
