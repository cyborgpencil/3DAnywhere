export type ClearancePresetId = 'snug' | 'normal' | 'loose';

export const CLEARANCE_PRESETS: Readonly<
  Record<ClearancePresetId, { readonly label: string; readonly offsetMm: number }>
> = {
  snug: { label: 'Snug', offsetMm: 0.15 },
  normal: { label: 'Normal', offsetMm: 0.25 },
  loose: { label: 'Loose', offsetMm: 0.4 },
};
