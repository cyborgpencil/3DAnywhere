import type { ElectronicsDrcPresetId } from '@3da/core';

/** Complete design-rule specification for one built-in PCB manufacturing preset. */
export type DrcRuleSet = {
  readonly id: ElectronicsDrcPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly minTraceWidthMm: number;
  readonly minClearanceMm: number;
  readonly minDrillMm: number;
  readonly minAnnularRingMm: number;
  readonly minEdgeClearanceMm: number;
  readonly maxLayers: 2 | 4;
  readonly teardropsRecommended: boolean;
  readonly warnFinePitchSmdMm: number | null;
  readonly warnNonRivetedVias: boolean;
};

/** Built-in DRC presets matching Fab Standard (JLCPCB) and Shop CNC Milled (Carvera Air / CNCEST 3040). */
export const DRC_PRESETS: Readonly<Record<ElectronicsDrcPresetId, DrcRuleSet>> = {
  'fab-standard': {
    id: 'fab-standard',
    label: 'Fab Standard (JLCPCB / 2-Layer)',
    shortLabel: 'Fab Standard',
    minTraceWidthMm: 0.15,
    minClearanceMm: 0.15,
    minDrillMm: 0.3,
    minAnnularRingMm: 0.15,
    minEdgeClearanceMm: 0.3,
    maxLayers: 4,
    teardropsRecommended: false,
    warnFinePitchSmdMm: null,
    warnNonRivetedVias: false,
  },
  'shop-cnc': {
    id: 'shop-cnc',
    label: 'Shop CNC Milled (Carvera Air / CNCEST 3040)',
    shortLabel: 'Shop CNC',
    minTraceWidthMm: 0.4,
    minClearanceMm: 0.4,
    minDrillMm: 0.8,
    minAnnularRingMm: 0.5,
    minEdgeClearanceMm: 0.5,
    maxLayers: 2,
    teardropsRecommended: true,
    warnFinePitchSmdMm: 0.8,
    warnNonRivetedVias: true,
  },
};

export const DRC_PRESET_LIST: readonly DrcRuleSet[] = [
  DRC_PRESETS['fab-standard'],
  DRC_PRESETS['shop-cnc'],
];
