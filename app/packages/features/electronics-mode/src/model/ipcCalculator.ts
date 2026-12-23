import type { PcbCopperWeightOz } from '@3da/core';

/** Copper layer placement affecting IPC-2221 heat-dissipation constant `k`. */
export type IpcLayerPlacement = 'external' | 'internal';

/** Input parameters for IPC-2152/2221 conservative trace-width sizing. */
export type IpcTraceInput = {
  readonly currentA: number;
  readonly copperOz: PcbCopperWeightOz;
  readonly tempRiseC: number;
  readonly layer: IpcLayerPlacement;
};

/** Computed minimum trace width and IPC-2152 guidance note. */
export type IpcTraceResult = {
  readonly areaMil2: number;
  readonly widthMil: number;
  readonly widthMm: number;
  readonly recommendedWidthMm: number;
  readonly ipc2152Note: string;
};

/** Shop/power presets covering logic, 12V relay, 24V stepper, and 48V bus designs. */
export type IpcBoardPreset = {
  readonly id: 'logic' | '12v' | '24v' | '48v';
  readonly label: string;
  readonly description: string;
  readonly input: IpcTraceInput;
};

export const IPC_BOARD_PRESETS: readonly IpcBoardPreset[] = [
  {
    id: 'logic',
    label: 'Logic 0.5A',
    description: '3.3V / 5V logic & sensor rails',
    input: { currentA: 0.5, copperOz: 1, tempRiseC: 10, layer: 'external' },
  },
  {
    id: '12v',
    label: '12V 3A',
    description: '12V shop relay, LED & fan channels',
    input: { currentA: 3.0, copperOz: 1, tempRiseC: 10, layer: 'external' },
  },
  {
    id: '24v',
    label: '24V 4A',
    description: '24V stepper driver & controller feeds',
    input: { currentA: 4.0, copperOz: 1, tempRiseC: 10, layer: 'external' },
  },
  {
    id: '48v',
    label: '48V 6A',
    description: '48V power bus & spindle/driver supply',
    input: { currentA: 6.0, copperOz: 2, tempRiseC: 10, layer: 'external' },
  },
];

const MIL_TO_MM = 0.0254;
const OZ_TO_MIL_THICKNESS = 1.378;

/**
 * Computes conservative minimum copper trace width using IPC-2221 baseline equations
 * (`A = (I / (k * dT^0.44))^(1 / 0.725)`) and surfaces an IPC-2152 plane-proximity note.
 */
export function computeIpcTraceWidth(input: IpcTraceInput): IpcTraceResult {
  const currentA = Math.max(0.01, Number.isFinite(input.currentA) ? input.currentA : 0.1);
  const copperOz = input.copperOz;
  const tempRiseC = Math.max(
    5,
    Math.min(60, Number.isFinite(input.tempRiseC) ? input.tempRiseC : 10),
  );
  const k = input.layer === 'external' ? 0.048 : 0.024;
  const areaMil2 = Math.pow(currentA / (k * Math.pow(tempRiseC, 0.44)), 1 / 0.725);
  const widthMil = areaMil2 / (copperOz * OZ_TO_MIL_THICKNESS);
  const widthMm = widthMil * MIL_TO_MM;
  const recommendedWidthMm = Math.max(0.15, Math.ceil(widthMm * 20) / 20);
  const ipc2152Note =
    input.layer === 'external'
      ? 'Conservative IPC-2221 baseline. IPC-2152 adjacent copper planes run ~15–25% cooler.'
      : 'Internal layer uses k=0.024 (less airflow). Prefer pouring copper planes per IPC-2152.';
  return {
    areaMil2: Math.round(areaMil2 * 10) / 10,
    widthMil: Math.round(widthMil * 10) / 10,
    widthMm: Math.round(widthMm * 100) / 100,
    recommendedWidthMm: Math.round(recommendedWidthMm * 100) / 100,
    ipc2152Note,
  };
}
