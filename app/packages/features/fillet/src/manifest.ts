import type { AppMode, IconId, ParamSchema, RailGroup } from '@3da/core';

export const FILLET_TOOL_ID = 'part.fillet';
export const CHAMFER_TOOL_ID = 'part.chamfer';

export const DEFAULT_FILLET_RADIUS_MM = 3;
export const DEFAULT_CHAMFER_DISTANCE_MM = 3;
export const DEFAULT_CHAMFER_ANGLE_DEG = 45;

export type PartToolDescriptor = {
  readonly id: string;
  readonly label: string;
  readonly shortcut: string;
  readonly modes: readonly AppMode[];
  readonly rail: { readonly group: RailGroup; readonly icon: IconId; readonly order: number };
  readonly params: ParamSchema;
};

export const FILLET_TOOL_DESCRIPTOR: PartToolDescriptor = {
  id: FILLET_TOOL_ID,
  label: 'Fillet',
  shortcut: 'Shift+F',
  modes: ['model'],
  rail: { group: 'left-upper', icon: 'fillet', order: 20 },
  params: [
    {
      key: 'radiusMm',
      label: 'Radius',
      kind: 'length',
      defaultValue: DEFAULT_FILLET_RADIUS_MM,
      min: 0.01,
    },
  ],
};

export const CHAMFER_TOOL_DESCRIPTOR: PartToolDescriptor = {
  id: CHAMFER_TOOL_ID,
  label: 'Chamfer',
  shortcut: 'Shift+C',
  modes: ['model'],
  rail: { group: 'left-upper', icon: 'chamfer', order: 30 },
  params: [
    {
      key: 'distanceMm',
      label: 'Distance',
      kind: 'length',
      defaultValue: DEFAULT_CHAMFER_DISTANCE_MM,
      min: 0.01,
    },
  ],
};

export const FILLET_PART_TOOL_DESCRIPTORS: readonly PartToolDescriptor[] = [
  FILLET_TOOL_DESCRIPTOR,
  CHAMFER_TOOL_DESCRIPTOR,
];
