import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import { computeSignalIntegrityEstimates, computeThermalEstimate } from './signalThermalEstimates';
import {
  createDefaultSimulationConfig,
  parseSpiceValue,
  SPICE_PRESETS,
  type SpiceCircuit,
} from './spiceNetlistBuilder';
import { runSpiceSimulation } from './spiceSolverEngine';

function makeCircuit(
  elements: SpiceCircuit['elements'],
  nodes: readonly string[],
  title = 'Test',
): SpiceCircuit {
  return { title, elements, nodes, netlistText: '' };
}

describe('Electronics Mode Phase 9 — Offline SPICE MNA & SI/Thermal Estimates', () => {
  it('parses engineering notation suffixes accurately', () => {
    expect(parseSpiceValue('10k')).toBeCloseTo(10_000, 3);
    expect(parseSpiceValue('100n')).toBeCloseTo(1e-7, 12);
    expect(parseSpiceValue('4.7uF')).toBeCloseTo(4.7e-6, 12);
    expect(parseSpiceValue('1meg')).toBeCloseTo(1_000_000, 1);
  });

  it('solves DC operating point for resistor divider, diode drop, and digital NAND+INV', () => {
    const baseCfg = { ...createDefaultSimulationConfig(), analysis: 'op' as const };
    const divider = makeCircuit(
      [
        { kind: 'V', name: 'V1', n1: 'in', n2: '0', dc: 5 },
        { kind: 'R', name: 'R1', n1: 'in', n2: 'out', value: 1000 },
        { kind: 'R', name: 'R2', n1: 'out', n2: '0', value: 1000 },
      ],
      ['in', 'out'],
    );
    const divRes = runSpiceSimulation(divider, baseCfg);
    expect(divRes.nodeVoltages.out).toBeCloseTo(2.5, 4);

    const diodePreset = SPICE_PRESETS.find((p) => p.id === 'diode-clamp');
    if (!diodePreset) throw new Error('Missing diode-clamp preset');
    const diodeRes = runSpiceSimulation(makeCircuit(diodePreset.elements, ['in', 'out']), baseCfg);
    expect(diodeRes.nodeVoltages.out).toBeGreaterThan(0.55);
    expect(diodeRes.nodeVoltages.out).toBeLessThan(0.85);

    const digitalPreset = SPICE_PRESETS.find((p) => p.id === 'digital-nand-inv');
    if (!digitalPreset) throw new Error('Missing digital-nand-inv preset');
    const digRes = runSpiceSimulation(
      makeCircuit(digitalPreset.elements, ['a', 'b', 'nand_out', 'out']),
      baseCfg,
    );
    expect(digRes.nodeVoltages.nand_out).toBeCloseTo(0, 2);
    expect(digRes.nodeVoltages.out).toBeCloseTo(3.3, 2);
  });

  it('computes accurate DC sweep, AC Bode (-3 dB @ 1.59 kHz), and RC transient charging', () => {
    const rc = SPICE_PRESETS.find((p) => p.id === 'rc-lowpass');
    if (!rc) throw new Error('Missing rc-lowpass preset');
    const circuit = makeCircuit(rc.elements, ['in', 'out'], rc.label);

    const dcRes = runSpiceSimulation(circuit, {
      ...createDefaultSimulationConfig(),
      analysis: 'dc',
      dcStartV: 0,
      dcStopV: 5,
      dcStepV: 1,
    });
    expect(dcRes.xValues.length).toBe(6);
    expect(dcRes.traces[1]?.values[5]).toBeCloseTo(5, 3);

    const acRes = runSpiceSimulation(circuit, {
      ...createDefaultSimulationConfig(),
      analysis: 'ac',
      acStartHz: 10,
      acStopHz: 100_000,
      acPointsPerDec: 40,
    });
    const mag = acRes.traces[0]?.values ?? [];
    expect(mag[0]).toBeCloseTo(0, 1);
    expect(acRes.cutoffHz).toBeGreaterThan(1450);
    expect(acRes.cutoffHz).toBeLessThan(1750);
    expect(mag[mag.length - 1] ?? 0).toBeLessThan(-34);

    // At t = RC = 100 us, V(out) ≈ 5 * (1 - e^-1) ≈ 3.16 V
    const tranRes = runSpiceSimulation(circuit, {
      ...createDefaultSimulationConfig(),
      analysis: 'tran',
      tranStepUs: 5,
      tranStopUs: 500,
    });
    const idxAtRc = tranRes.xValues.findIndex((t) => Math.abs(t - 100) < 0.1);
    const vOutAtRc = tranRes.traces[1]?.values[idxAtRc] ?? 0;
    expect(vOutAtRc).toBeGreaterThan(2.95);
    expect(vOutAtRc).toBeLessThan(3.35);
  });

  it('computes clearly labeled offline SI and Thermal estimates', () => {
    const base = createDefaultElectronicsProjectData();
    const data = {
      ...base,
      pcb2d: {
        ...base.pcb2d,
        traces: [
          {
            id: 't1',
            netId: 'net-sig',
            layer: 'top' as const,
            widthMm: 0.25,
            x1Mm: 0,
            y1Mm: 0,
            x2Mm: 20,
            y2Mm: 0,
          },
        ],
        footprints: [
          {
            id: 'fp-u1',
            partId: 'u1',
            refDes: 'U1',
            value: 'REG',
            footprintId: 'SOT-223',
            xMm: 10,
            yMm: 10,
            rotationDeg: 0 as const,
            side: 'top' as const,
            locked: false,
          },
        ],
      },
    };
    const si = computeSignalIntegrityEstimates(data);
    expect(si.isEstimate).toBe(true);
    expect(si.disclaimer).toContain('ESTIMATE');
    expect(si.nets[0]?.lengthMm).toBeCloseTo(20, 3);
    expect(si.nets[0]?.impedanceOhm).toBeGreaterThan(20);
    expect(si.nets[0]?.impedanceOhm).toBeLessThan(180);

    const th = computeThermalEstimate(data, { U1: 1.2 }, 25);
    expect(th.isEstimate).toBe(true);
    expect(th.disclaimer).toContain('ESTIMATE');
    expect(th.components[0]?.tempC).toBeCloseTo(25 + 1.2 * 55, 1);
    expect(th.components[0]?.status).toBe('hot');
  });
});
