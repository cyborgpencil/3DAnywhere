import type { CamMaterialRecord, CamTool, CamToolKind, CamToolMaterialFeeds } from '@3da/core';

export type CamColletPreset = {
  readonly id: string;
  readonly label: string;
  readonly colletMm: number;
};

export const CARVERA_AIR_COLLETS: readonly CamColletPreset[] = [
  { id: 'collet-1-8', label: '1/8" (3.175 mm)', colletMm: 3.175 },
  { id: 'collet-3mm', label: '3 mm', colletMm: 3 },
  { id: 'collet-4mm', label: '4 mm', colletMm: 4 },
  { id: 'collet-6mm', label: '6 mm', colletMm: 6 },
  { id: 'collet-1-4', label: '1/4" (6.35 mm)', colletMm: 6.35 },
];

export const CAM_TOOL_GROUPS: readonly string[] = [
  'All',
  'Roughing',
  'Finishing',
  'Engraving',
  'Drilling',
  'Carvera Community',
];

export const CAM_TOOL_KINDS: readonly { readonly id: CamToolKind; readonly label: string }[] = [
  { id: 'flat', label: 'Flat End' },
  { id: 'ball', label: 'Ball Nose' },
  { id: 'tapered', label: 'Tapered Ball' },
  { id: 'vbit', label: 'V-Bit' },
  { id: 'drill', label: 'Drill' },
  { id: 'engrave', label: 'Engrave' },
  { id: 'bull', label: 'Bull Nose' },
  { id: 'chamfer', label: 'Chamfer' },
  { id: 'thread', label: 'Thread Mill' },
];

export const DEFAULT_STICK_OUT_MM = 25;

export const CAM_MATERIAL_PRESETS: readonly CamMaterialRecord[] = [
  { id: 'wood-soft', name: 'Softwood / Pine', category: 'wood', hardnessClass: 'soft' },
  { id: 'plywood', name: 'Birch Plywood', category: 'wood', hardnessClass: 'medium' },
  { id: 'wood-hard', name: 'Hardwood / Walnut', category: 'wood', hardnessClass: 'hard' },
  {
    id: 'plastic-abs',
    name: 'ABS / Acrylic Plastic',
    category: 'plastic',
    hardnessClass: 'soft',
    warning: 'Use single-flute cutters and keep feed brisk to avoid melting.',
  },
  {
    id: 'pcb-fr4',
    name: 'FR4 Copper PCB',
    category: 'plastic',
    hardnessClass: 'abrasive',
    warning: 'Use 30 deg V-bit or corn bit with shallow stepdowns and dust extraction.',
  },
  {
    id: 'tooling-board',
    name: 'Epoxy Tooling Board',
    category: 'plastic',
    hardnessClass: 'medium',
  },
  {
    id: 'aluminum-6061',
    name: '6061 Aluminum',
    category: 'aluminum',
    hardnessClass: 'non-ferrous',
    warning: 'Use shallow stepdowns and air/mist chip clearing.',
  },
];

type MaterialScale = {
  readonly rpm: number;
  readonly chipLoadMm: number;
  readonly plungeRatio: number;
  readonly stepdownRatio: number;
  readonly stepoverRatio: number;
};

const DEFAULT_SCALE: MaterialScale = {
  rpm: 12_000,
  chipLoadMm: 0.045,
  plungeRatio: 0.35,
  stepdownRatio: 0.5,
  stepoverRatio: 0.45,
};

const MATERIAL_SCALES: Readonly<Record<string, MaterialScale>> = {
  'wood-soft': DEFAULT_SCALE,
  plywood: {
    rpm: 12_000,
    chipLoadMm: 0.038,
    plungeRatio: 0.32,
    stepdownRatio: 0.45,
    stepoverRatio: 0.4,
  },
  'wood-hard': {
    rpm: 11_500,
    chipLoadMm: 0.03,
    plungeRatio: 0.3,
    stepdownRatio: 0.35,
    stepoverRatio: 0.35,
  },
  'plastic-abs': {
    rpm: 12_000,
    chipLoadMm: 0.05,
    plungeRatio: 0.35,
    stepdownRatio: 0.45,
    stepoverRatio: 0.4,
  },
  'pcb-fr4': {
    rpm: 12_000,
    chipLoadMm: 0.02,
    plungeRatio: 0.25,
    stepdownRatio: 0.15,
    stepoverRatio: 0.3,
  },
  'tooling-board': {
    rpm: 12_000,
    chipLoadMm: 0.06,
    plungeRatio: 0.4,
    stepdownRatio: 0.5,
    stepoverRatio: 0.4,
  },
  'aluminum-6061': {
    rpm: 12_000,
    chipLoadMm: 0.015,
    plungeRatio: 0.2,
    stepdownRatio: 0.12,
    stepoverRatio: 0.25,
  },
};

/** Computes conservative Carvera Air feeds/speeds for a cutter and material, clamped to `maxRpm`. */
export function calculateFeedsAndSpeeds(
  tool: Pick<CamTool, 'kind' | 'diameterMm' | 'flutes'>,
  materialId: string,
  maxRpm = 13_000,
): CamToolMaterialFeeds {
  const scale = MATERIAL_SCALES[materialId] ?? DEFAULT_SCALE;
  const flutes = Math.max(1, Math.round(tool.flutes || 2));
  const d = Math.max(0.5, tool.diameterMm);
  const baseRpm = tool.kind === 'drill' ? Math.min(scale.rpm, 8500) : scale.rpm;
  const rpm = Math.max(1000, Math.min(maxRpm, Math.round(baseRpm)));
  const diaFactor = Math.min(1.4, Math.max(0.45, d / 3.175));
  const rawFeed = rpm * flutes * scale.chipLoadMm * diaFactor;
  const feedXyMmMin = Math.max(60, Math.min(2400, Math.round(rawFeed / 10) * 10));
  const plungeMmMin = Math.max(40, Math.round((feedXyMmMin * scale.plungeRatio) / 10) * 10);
  const stepdownMm = Number(Math.max(0.15, Math.min(4, d * scale.stepdownRatio)).toFixed(2));
  const stepoverMm = Number(Math.max(0.2, d * scale.stepoverRatio).toFixed(2));
  return { rpm, feedXyMmMin, plungeMmMin, stepdownMm, stepoverMm };
}
