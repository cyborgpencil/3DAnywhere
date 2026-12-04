import type { HoleType } from '@3da/core';

export const HOLE_TOOL_ID = 'part.hole';
export const HOLE_ACTION_ID = 'tool.hole';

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
export const HOLE_FEATURE_MANIFEST = {
  id: HOLE_TOOL_ID,
  actionId: HOLE_ACTION_ID,
  label: 'Hole',
  icon: 'hole',
  mode: 'part',
  defaults: HOLE_DEFAULTS,
} as const;
