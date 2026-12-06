import type { AppActionId, HoleType, PartRailDescriptor } from '@3da/core';

export const HOLE_TOOL_ID = 'part.hole';
export const HOLE_ACTION_ID: AppActionId = 'tool.hole';

export const HOLE_DEFAULTS = {
  holeType: 'simple' as HoleType,
  diameterMm: 6.4,
  depthMode: 'through' as const,
  distanceDepthMm: 10,
  counterboreDiameterMm: 11,
  counterboreDepthMm: 6,
  countersinkDiameterMm: 12,
  countersinkAngleDeg: 90,
};

/** Eager feature descriptor for the Part rail and command search; UI and apply logic stay lazy. */
export const HOLE_FEATURE_MANIFEST: PartRailDescriptor & {
  readonly icon: 'hole';
  readonly mode: 'part';
  readonly defaults: typeof HOLE_DEFAULTS;
} = {
  id: HOLE_TOOL_ID,
  actionId: HOLE_ACTION_ID,
  railId: 'hole',
  label: 'Hole',
  icon: 'hole',
  mode: 'part',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'hole', order: 50 },
  disabledReason: 'Hole: create a body first',
  defaults: HOLE_DEFAULTS,
} as const;
