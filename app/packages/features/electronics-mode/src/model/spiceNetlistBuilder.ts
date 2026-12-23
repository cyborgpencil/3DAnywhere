import type {
  ElectronicsProjectData,
  ElectronicsSimulationConfig,
  SpiceModelKind,
} from '@3da/core';
import { getLibraryPart } from '../library';

export type SpiceElement =
  | {
      readonly kind: 'R';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
    }
  | {
      readonly kind: 'C';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
    }
  | {
      readonly kind: 'L';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
    }
  | {
      readonly kind: 'D';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly isA?: number | undefined;
      readonly nFactor?: number | undefined;
    }
  | {
      readonly kind: 'V';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly dc: number;
      readonly acMag?: number | undefined;
      readonly wave?:
        | {
            readonly type: 'pulse';
            readonly vLow: number;
            readonly vHigh: number;
            readonly delayS: number;
            readonly periodS: number;
            readonly duty: number;
          }
        | {
            readonly type: 'sin';
            readonly offset: number;
            readonly amp: number;
            readonly freqHz: number;
          }
        | undefined;
    }
  | {
      readonly kind: 'I';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly dc: number;
    }
  | {
      readonly kind: 'OPAMP';
      readonly name: string;
      readonly inp: string;
      readonly inn: string;
      readonly out: string;
      readonly gain: number;
    }
  | {
      readonly kind: 'LOGIC';
      readonly gate: 'AND' | 'OR' | 'NAND' | 'NOR' | 'XOR' | 'INV';
      readonly name: string;
      readonly inA: string;
      readonly inB?: string | undefined;
      readonly out: string;
      readonly vHigh: number;
    };

export type SpiceCircuit = {
  readonly title: string;
  readonly elements: readonly SpiceElement[];
  readonly nodes: readonly string[];
  readonly netlistText: string;
};

export type SpicePresetDef = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly elements: readonly SpiceElement[];
  readonly defaultProbes: readonly string[];
};

const SUFFIX_MULT: Readonly<Record<string, number>> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  m: 1e-3,
  k: 1e3,
  meg: 1e6,
  g: 1e9,
};

/** Parses SPICE engineering notation (e.g. `10k`, `100n`, `4.7u`, `1meg`) into SI units. */
export function parseSpiceValue(raw: string, fallback = 1000): number {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[ωΩfFhHvVaA]+$/g, '');
  const m = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)\s*(meg|[fpnuµmkg])?/.exec(cleaned);
  if (!m) return fallback;
  const num = Number.parseFloat(m[1] ?? '');
  if (!Number.isFinite(num)) return fallback;
  const mult = m[2] ? (SUFFIX_MULT[m[2]] ?? 1) : 1;
  return num * mult;
}

/** Default Phase 9 simulation config attached when none is saved on the document yet. */
export function createDefaultSimulationConfig(): ElectronicsSimulationConfig {
  return {
    analysis: 'ac',
    presetId: 'rc-lowpass',
    sourceName: 'V1',
    dcStartV: 0,
    dcStopV: 5,
    dcStepV: 0.25,
    acStartHz: 10,
    acStopHz: 100_000,
    acPointsPerDec: 20,
    tranStepUs: 10,
    tranStopUs: 1000,
    ambientTempC: 25,
    probes: [
      { id: 'p-in', nodeName: 'in', kind: 'voltage', colorHex: '#ff9f1c', enabled: true },
      { id: 'p-out', nodeName: 'out', kind: 'voltage', colorHex: '#2ec4c6', enabled: true },
    ],
  };
}

/** Built-in simulation-ready starter circuit presets for instant testing and offline learning. */
export const SPICE_PRESETS: readonly SpicePresetDef[] = [
  {
    id: 'rc-lowpass',
    label: 'RC Low-Pass (1k / 100n)',
    description: 'First-order RC filter (fc = 1.59 kHz)',
    defaultProbes: ['in', 'out'],
    elements: [
      {
        kind: 'V',
        name: 'V1',
        n1: 'in',
        n2: '0',
        dc: 5,
        acMag: 1,
        wave: { type: 'pulse', vLow: 0, vHigh: 5, delayS: 0, periodS: 0.002, duty: 0.5 },
      },
      { kind: 'R', name: 'R1', n1: 'in', n2: 'out', value: 1000 },
      { kind: 'C', name: 'C1', n1: 'out', n2: '0', value: 100e-9 },
    ],
  },
  {
    id: 'diode-clamp',
    label: 'Diode Clamp (1k + Si Diode)',
    description: 'Resistive feed into forward-biased Shockley silicon diode',
    defaultProbes: ['in', 'out'],
    elements: [
      {
        kind: 'V',
        name: 'V1',
        n1: 'in',
        n2: '0',
        dc: 5,
        acMag: 1,
        wave: { type: 'sin', offset: 0, amp: 5, freqHz: 1000 },
      },
      { kind: 'R', name: 'R1', n1: 'in', n2: 'out', value: 1000 },
      { kind: 'D', name: 'D1', n1: 'out', n2: '0', isA: 1e-12, nFactor: 1.2 },
    ],
  },
  {
    id: 'rlc-bandpass',
    label: 'RLC Series Resonator',
    description: '100 Ohm, 10 mH, 100 nF series resonator (f0 ~ 5.03 kHz)',
    defaultProbes: ['in', 'out'],
    elements: [
      {
        kind: 'V',
        name: 'V1',
        n1: 'in',
        n2: '0',
        dc: 3.3,
        acMag: 1,
        wave: { type: 'pulse', vLow: 0, vHigh: 3.3, delayS: 0, periodS: 0.001, duty: 0.5 },
      },
      { kind: 'L', name: 'L1', n1: 'in', n2: 'mid', value: 10e-3 },
      { kind: 'C', name: 'C1', n1: 'mid', n2: 'out', value: 100e-9 },
      { kind: 'R', name: 'R1', n1: 'out', n2: '0', value: 100 },
    ],
  },
  {
    id: 'digital-nand-inv',
    label: 'Digital NAND + INV Gate',
    description: 'Mixed-signal CMOS logic primitive testbench (3.3 V rail)',
    defaultProbes: ['a', 'nand_out', 'out'],
    elements: [
      {
        kind: 'V',
        name: 'V1',
        n1: 'a',
        n2: '0',
        dc: 3.3,
        wave: { type: 'pulse', vLow: 0, vHigh: 3.3, delayS: 0, periodS: 0.0005, duty: 0.5 },
      },
      { kind: 'V', name: 'V2', n1: 'b', n2: '0', dc: 3.3 },
      { kind: 'LOGIC', gate: 'NAND', name: 'U1', inA: 'a', inB: 'b', out: 'nand_out', vHigh: 3.3 },
      { kind: 'LOGIC', gate: 'INV', name: 'U2', inA: 'nand_out', out: 'out', vHigh: 3.3 },
      { kind: 'R', name: 'R_load', n1: 'out', n2: '0', value: 10000 },
    ],
  },
];

function collectNodes(elements: readonly SpiceElement[]): readonly string[] {
  const set = new Set<string>();
  for (const el of elements) {
    if (el.kind === 'OPAMP') {
      set.add(el.inp);
      set.add(el.inn);
      set.add(el.out);
    } else if (el.kind === 'LOGIC') {
      set.add(el.inA);
      if (el.inB) set.add(el.inB);
      set.add(el.out);
    } else {
      set.add(el.n1);
      set.add(el.n2);
    }
  }
  set.delete('0');
  set.delete('gnd');
  set.delete('GND');
  return [...set].sort();
}

/** Formats a canonical `SpiceCircuit` into readable SPICE3 netlist text. */
export function formatSpice3Netlist(title: string, elements: readonly SpiceElement[]): string {
  const lines = [`* ${title} — 3DAnywhere Offline SPICE (Clean-Room MNA)`];
  for (const el of elements) {
    if (el.kind === 'R' || el.kind === 'C' || el.kind === 'L') {
      lines.push(`${el.name} ${el.n1} ${el.n2} ${el.value.toExponential(3)}`);
    } else if (el.kind === 'D') {
      lines.push(`${el.name} ${el.n1} ${el.n2} D_SI`);
    } else if (el.kind === 'V') {
      lines.push(`${el.name} ${el.n1} ${el.n2} DC ${String(el.dc)} AC ${String(el.acMag ?? 0)}`);
    } else if (el.kind === 'I') {
      lines.push(`${el.name} ${el.n1} ${el.n2} DC ${String(el.dc)}`);
    } else if (el.kind === 'OPAMP') {
      lines.push(`${el.name} ${el.inp} ${el.inn} ${el.out} OPAMP_IDEAL`);
    } else {
      lines.push(`${el.name} ${el.inA}${el.inB ? ` ${el.inB}` : ''} ${el.out} LOGIC_${el.gate}`);
    }
  }
  lines.push('.end');
  return lines.join('\n');
}

function inferModelKind(refDes: string, libId: string): SpiceModelKind {
  if (/^C/i.test(refDes) || libId.startsWith('c-')) return 'C';
  if (/^L/i.test(refDes) || libId.startsWith('l-')) return 'L';
  if (/^(D|LED)/i.test(refDes) || libId.startsWith('d-') || libId.startsWith('led-')) return 'D';
  return 'R';
}

/** Builds a `SpiceCircuit` from the selected starter preset or live schematic nets. */
export function buildSpiceCircuitFromProject(
  data: ElectronicsProjectData,
  config: ElectronicsSimulationConfig,
): SpiceCircuit {
  if (config.presetId && config.presetId !== 'schematic') {
    const preset = SPICE_PRESETS.find((p) => p.id === config.presetId) ?? SPICE_PRESETS[0];
    if (preset) {
      return {
        title: preset.label,
        elements: preset.elements,
        nodes: collectNodes(preset.elements),
        netlistText: formatSpice3Netlist(preset.label, preset.elements),
      };
    }
  }
  const elements: SpiceElement[] = [];
  const netByPartPin = new Map<string, string>();
  for (const net of data.nets) {
    const normalized = net.isPower && /^gnd$/i.test(net.name) ? '0' : net.name.replace(/\s+/g, '_');
    for (const pin of net.pins) netByPartPin.set(`${pin.partId}:${pin.pinNumber}`, normalized);
  }
  const overrides = new Map((config.modelOverrides ?? []).map((o) => [o.partId, o]));
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId, data.customLibrary);
      if (part.powerSymbol || lib?.powerSymbol) continue;
      const ov = overrides.get(part.id);
      const kind = ov?.modelKind ?? inferModelKind(part.refDes, part.libraryPartId);
      const n1 = netByPartPin.get(`${part.id}:1`) ?? 'in';
      const n2 = netByPartPin.get(`${part.id}:2`) ?? '0';
      const val = parseSpiceValue(ov?.valueExpr ?? part.value, kind === 'C' ? 100e-9 : 1000);
      if (kind === 'C') elements.push({ kind: 'C', name: part.refDes, n1, n2, value: val });
      else if (kind === 'L') elements.push({ kind: 'L', name: part.refDes, n1, n2, value: val });
      else if (kind === 'D') elements.push({ kind: 'D', name: part.refDes, n1, n2 });
      else elements.push({ kind: 'R', name: part.refDes, n1, n2, value: Math.max(1e-3, val) });
    }
  }
  if (!elements.some((e) => e.kind === 'V')) {
    elements.unshift({ kind: 'V', name: 'V1', n1: 'in', n2: '0', dc: 5, acMag: 1 });
  }
  return {
    title: 'Active Schematic Netlist',
    elements,
    nodes: collectNodes(elements),
    netlistText: formatSpice3Netlist('Active Schematic Netlist', elements),
  };
}
