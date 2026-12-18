export type ReliefWoodMaterialId = 'wood-soft' | 'plywood' | 'wood-hard';

export const RELIEF_WOOD_MATERIALS: readonly {
  readonly id: ReliefWoodMaterialId;
  readonly label: string;
}[] = [
  { id: 'wood-soft', label: 'Softwood / Pine' },
  { id: 'plywood', label: 'Birch Plywood' },
  { id: 'wood-hard', label: 'Hardwood / Walnut' },
];
