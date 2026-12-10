export const MATERIAL_PRESET_IDS = [
  'steel',
  'aluminum',
  'brass',
  'copper',
  'abs-white',
  'pla-teal',
  'pla-red',
  'matte-black',
  'oak',
  'clear-acrylic',
] as const;

export type MaterialPresetId = (typeof MATERIAL_PRESET_IDS)[number];

export type BodyStyle = {
  readonly colorHex: string;
  readonly preset?: MaterialPresetId | undefined;
  readonly roughness: number;
  readonly metalness: number;
};
