import type { ElectronicsProjectData } from '@3da/core';
import { roundMm } from './geometry';

const COPPER_RESISTIVITY_OHM_M = 1.68e-8;
const C0_MM_PER_PS = 0.299792458;
const FR4_ER = 4.4;

export type NetSignalIntegrityEstimate = {
  readonly netId: string;
  readonly netName: string;
  readonly lengthMm: number;
  readonly avgWidthMm: number;
  readonly dcResistanceMilliohm: number;
  readonly impedanceOhm: number;
  readonly diffImpedanceOhm?: number | undefined;
  readonly delayPs: number;
  readonly isEstimate: true;
};

export type SignalIntegrityReport = {
  readonly isEstimate: true;
  readonly disclaimer: string;
  readonly nets: readonly NetSignalIntegrityEstimate[];
};

export type ComponentThermalEstimate = {
  readonly refDes: string;
  readonly footprintId: string;
  readonly powerW: number;
  readonly thetaJaCW: number;
  readonly deltaTC: number;
  readonly tempC: number;
  readonly status: 'ok' | 'warm' | 'hot';
  readonly isEstimate: true;
};

export type ThermalEstimateReport = {
  readonly isEstimate: true;
  readonly disclaimer: string;
  readonly ambientTempC: number;
  readonly totalPowerW: number;
  readonly maxTempC: number;
  readonly components: readonly ComponentThermalEstimate[];
};

function microstripZ0Ohm(widthMm: number, heightMm: number, thicknessMm: number): number {
  const effH = Math.max(0.05, heightMm);
  const ratio = (5.98 * effH) / Math.max(0.05, 0.8 * widthMm + thicknessMm);
  const z = (87 / Math.sqrt(FR4_ER + 1.41)) * Math.log(Math.max(1.05, ratio));
  return Math.max(15, Math.min(200, z));
}

/**
 * Computes clearly labeled offline signal-integrity estimates (length, copper DC resistance,
 * microstrip Z0 estimate, and propagation delay) from routed 2D PCB traces.
 */
export function computeSignalIntegrityEstimates(
  data: ElectronicsProjectData,
): SignalIntegrityReport {
  const oz = data.pcb2d.copperWeightOz ?? 1;
  const cuThickMm = oz * 0.0348;
  const dielectricH =
    data.pcb2d.layerCount === 4
      ? Math.max(0.15, data.pcb3d.thicknessMm * 0.18)
      : Math.max(0.4, data.pcb3d.thicknessMm);
  const tracesByNet = new Map<string, { len: number; wSum: number; count: number }>();
  for (const tr of data.pcb2d.traces) {
    const segLen = Math.hypot(tr.x2Mm - tr.x1Mm, tr.y2Mm - tr.y1Mm);
    const prev = tracesByNet.get(tr.netId) ?? { len: 0, wSum: 0, count: 0 };
    tracesByNet.set(tr.netId, {
      len: prev.len + segLen,
      wSum: prev.wSum + tr.widthMm,
      count: prev.count + 1,
    });
  }
  const erEff = (FR4_ER + 1) / 2 + ((FR4_ER - 1) / 2) * 0.8;
  const diffPairNets = new Map<string, number>();
  for (const dp of data.pcb2d.diffPairs ?? []) {
    diffPairNets.set(dp.positiveNetId, dp.gapMm);
    diffPairNets.set(dp.negativeNetId, dp.gapMm);
  }
  const nets: NetSignalIntegrityEstimate[] = [];
  for (const [netId, stats] of tracesByNet.entries()) {
    const avgW = stats.wSum / Math.max(1, stats.count);
    const areaM2 = avgW * 1e-3 * (cuThickMm * 1e-3);
    const rOhm = (COPPER_RESISTIVITY_OHM_M * (stats.len * 1e-3)) / Math.max(1e-12, areaM2);
    const z0 = microstripZ0Ohm(avgW, dielectricH, cuThickMm);
    const gap = diffPairNets.get(netId);
    const zDiff =
      gap !== undefined
        ? 2 * z0 * (1 - 0.48 * Math.exp(-0.96 * (gap / Math.max(0.05, dielectricH))))
        : undefined;
    const delayPs = (stats.len * Math.sqrt(erEff)) / C0_MM_PER_PS;
    const netName = data.nets.find((n) => n.id === netId)?.name ?? netId;
    nets.push({
      netId,
      netName,
      lengthMm: roundMm(stats.len),
      avgWidthMm: roundMm(avgW),
      dcResistanceMilliohm: Number((rOhm * 1000).toFixed(2)),
      impedanceOhm: Number(z0.toFixed(1)),
      ...(zDiff !== undefined ? { diffImpedanceOhm: Number(zDiff.toFixed(1)) } : {}),
      delayPs: Number(delayPs.toFixed(1)),
      isEstimate: true,
    });
  }
  return {
    isEstimate: true,
    disclaimer:
      'ESTIMATE ONLY — Analytical IPC-2141 / DC copper approximation (FR-4 εr=4.4). Verify critical high-speed traces with a field solver.',
    nets: nets.sort((a, b) => b.lengthMm - a.lengthMm),
  };
}

function defaultThetaJaForFootprint(fpId: string): number {
  const upper = fpId.toUpperCase();
  if (upper.includes('TO-220')) return 45;
  if (upper.includes('SOT-223') || upper.includes('QFN')) return 55;
  if (upper.includes('SOIC') || upper.includes('DIP')) return 85;
  if (upper.includes('ESP32') || upper.includes('NANO') || upper.includes('PICO')) return 40;
  return 120;
}

function defaultPowerForFootprint(refDes: string, fpId: string): number {
  if (
    /^U/i.test(refDes) ||
    fpId.toUpperCase().includes('REG') ||
    fpId.toUpperCase().includes('SOT-223')
  ) {
    return 0.25;
  }
  if (/^(D|LED)/i.test(refDes)) return 0.04;
  return 0.015;
}

/**
 * Computes clearly labeled offline component thermal estimates (`ΔT = P · θJA`) from
 * SPICE DC OP power dissipation (when present), user overrides, or conservative defaults.
 */
export function computeThermalEstimate(
  data: ElectronicsProjectData,
  opPowersW: Readonly<Record<string, number>> = {},
  ambientTempC = 25,
): ThermalEstimateReport {
  const overrideByRef = new Map<
    string,
    { powerW?: number | undefined; thetaJa?: number | undefined }
  >();
  for (const ov of data.simulation?.modelOverrides ?? []) {
    overrideByRef.set(ov.partId, { powerW: ov.powerWatts, thetaJa: ov.thetaJaCW });
  }
  const components: ComponentThermalEstimate[] = data.pcb2d.footprints.map((fp) => {
    const ov = overrideByRef.get(fp.partId) ?? overrideByRef.get(fp.refDes);
    const powerW = Math.max(
      0,
      ov?.powerW ?? opPowersW[fp.refDes] ?? defaultPowerForFootprint(fp.refDes, fp.footprintId),
    );
    const thetaJaCW = Math.max(10, ov?.thetaJa ?? defaultThetaJaForFootprint(fp.footprintId));
    const deltaTC = powerW * thetaJaCW;
    const tempC = ambientTempC + deltaTC;
    const status: ComponentThermalEstimate['status'] =
      tempC >= 85 ? 'hot' : tempC >= 55 ? 'warm' : 'ok';
    return {
      refDes: fp.refDes,
      footprintId: fp.footprintId,
      powerW: Number(powerW.toFixed(3)),
      thetaJaCW,
      deltaTC: Number(deltaTC.toFixed(1)),
      tempC: Number(tempC.toFixed(1)),
      status,
      isEstimate: true,
    };
  });
  const totalPowerW = components.reduce((s, c) => s + c.powerW, 0);
  const maxTempC = components.reduce((m, c) => Math.max(m, c.tempC), ambientTempC);
  return {
    isEstimate: true,
    disclaimer:
      'ESTIMATE ONLY — Simplified steady-state θJA thermal model (still air, no CFD/copper-spreading solver).',
    ambientTempC,
    totalPowerW: Number(totalPowerW.toFixed(3)),
    maxTempC: Number(maxTempC.toFixed(1)),
    components: components.sort((a, b) => b.tempC - a.tempC),
  };
}
