import type { BodyStyle, MaterialPresetId } from '@3da/core';

export type MaterialPreset = {
  readonly id: MaterialPresetId;
  readonly label: string;
  readonly colorHex: string;
  readonly roughness: number;
  readonly metalness: number;
};

/** Built-in preset list for basic Materials mode (`spb2-14`, schema 9). */
export const MATERIAL_PRESETS: readonly MaterialPreset[] = [
  { id: 'steel', label: 'Steel', colorHex: '#9AA3AD', roughness: 0.35, metalness: 0.9 },
  { id: 'aluminum', label: 'Aluminum', colorHex: '#CDD4DC', roughness: 0.28, metalness: 0.85 },
  { id: 'brass', label: 'Brass', colorHex: '#D1A94B', roughness: 0.3, metalness: 0.88 },
  { id: 'copper', label: 'Copper', colorHex: '#C8744B', roughness: 0.32, metalness: 0.9 },
  { id: 'abs-white', label: 'ABS White', colorHex: '#EAECEF', roughness: 0.48, metalness: 0.0 },
  { id: 'pla-teal', label: 'PLA Teal', colorHex: '#2EC4C6', roughness: 0.45, metalness: 0.05 },
  { id: 'pla-red', label: 'PLA Red', colorHex: '#D94B4B', roughness: 0.45, metalness: 0.05 },
  { id: 'matte-black', label: 'Matte Black', colorHex: '#2A2F34', roughness: 0.8, metalness: 0.05 },
  { id: 'oak', label: 'Oak', colorHex: '#B6895B', roughness: 0.72, metalness: 0.0 },
  {
    id: 'clear-acrylic',
    label: 'Clear Acrylic',
    colorHex: '#BFE4F0',
    roughness: 0.14,
    metalness: 0.0,
  },
];

export function materialPresetById(id: MaterialPresetId): MaterialPreset | undefined {
  return MATERIAL_PRESETS.find((p) => p.id === id);
}

export function bodyStyleFromPreset(preset: MaterialPreset): BodyStyle {
  return {
    colorHex: preset.colorHex,
    preset: preset.id,
    roughness: preset.roughness,
    metalness: preset.metalness,
  };
}
