import type { CamPostFlavor, CamProbeMacroKind, CamWcsCode } from '@3da/core';

export type CamProbeMacroInput = {
  readonly machine: CamPostFlavor;
  readonly wcsCode: CamWcsCode;
  readonly macroKind: CamProbeMacroKind;
  readonly probeToolMode: 'wired-z' | '3d-probe';
  readonly probeFeedMmMin?: number | undefined;
  readonly gridStepsX?: number | undefined;
  readonly gridStepsY?: number | undefined;
  readonly rotaryDiameterMm?: number | undefined;
  readonly rotaryLengthMm?: number | undefined;
};

export const CARVERA_MAX_PROBE_FEED_MM_MIN = 100;

function resolveProbeToolNumber(mode: 'wired-z' | '3d-probe'): number {
  return mode === '3d-probe' ? 999990 : 0;
}

/**
 * Generates clean-room Carvera / GRBL probing macro `.nc` files using documented G/M codes:
 * `T0` (wired Z+XYZ probe) / `T999990` (3D probe), `G38.2`, `M460-M469.1`, `M495` / `M495 R`, `G32`.
 */
export function generateCamProbeMacroGcode(input: CamProbeMacroInput): string {
  const safeFeed = Math.round(
    Math.min(CARVERA_MAX_PROBE_FEED_MM_MIN, Math.max(10, input.probeFeedMmMin ?? 60)),
  );
  const toolNum = resolveProbeToolNumber(input.probeToolMode);

  if (input.machine === 'grbl' && input.macroKind !== 'z-probe') {
    throw new Error(
      `GRBL 1.1 only supports basic G38.2 Z-probe; macro "${input.macroKind}" requires Carvera firmware.`,
    );
  }

  const lines: string[] = [
    '%',
    `(3DAnywhere CAM Probe Macro - ${input.macroKind})`,
    `(Dialect: ${input.machine} | Probe Tool: T${String(toolNum)} | Max Feed: ${String(safeFeed)} mm/min)`,
    'G21 G90 G17 G94',
    input.wcsCode,
  ];

  if (input.machine !== 'grbl') {
    lines.push(`M6 T${String(toolNum)}`, 'G21 G90 G17 G94', input.wcsCode);
  }

  if (input.macroKind === 'z-probe') {
    lines.push(
      '(Wired Z touch probe routine)',
      `G38.2 Z-30 F${String(safeFeed)}`,
      'G92 Z0',
      'G0 Z10',
    );
  } else if (input.macroKind === 'corner-xyz') {
    lines.push(
      '(Carvera XYZ corner probe M463 + probe tip radius M460)',
      `M460`,
      `M463 X10 Y10 Z-10 F${String(safeFeed)}`,
      'G0 Z15',
    );
  } else if (input.macroKind === 'bore-pocket') {
    lines.push(
      '(Carvera internal bore/pocket center probe M461)',
      `M461 X20 Y20 F${String(safeFeed)}`,
      'G0 Z15',
    );
  } else if (input.macroKind === 'boss-block') {
    lines.push(
      '(Carvera external boss/block center probe M462)',
      `M462 X40 Y40 F${String(safeFeed)}`,
      'G0 Z15',
    );
  } else if (input.macroKind === 'auto-level') {
    const gx = Math.max(2, Math.min(12, Math.round(input.gridStepsX ?? 4)));
    const gy = Math.max(2, Math.min(12, Math.round(input.gridStepsY ?? 4)));
    lines.push(
      '(Carvera margin scan & auto-level grid)',
      `M495 X50 Y40 I${String(gx)} J${String(gy)} F${String(safeFeed)}`,
      'G32',
      'G0 Z15',
    );
  } else {
    const len = Math.max(20, Math.round(input.rotaryLengthMm ?? 120));
    const dia = Math.max(10, Math.round(input.rotaryDiameterMm ?? 60));
    lines.push(
      '(Carvera 4th-axis rotary center calibration M469.1 + rotary auto-level M495 R)',
      `M469.1 D${String(dia)}`,
      `M495 R X${String(len)} F${String(safeFeed)}`,
      'G0 Z20',
    );
  }

  lines.push('M30', '%');
  return `${lines.join('\n')}\n`;
}
