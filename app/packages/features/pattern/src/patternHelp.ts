import type { DisplayUnit } from '@3da/core';
import type { OptionHelpEntry } from '@3da/ui';

export const PATTERN_TARGET_HELP =
  'Pattern whole Bodies (Join or New bodies) or pattern Features (Holes, Cuts, Bosses, Fillets) directly on their host body.';
export const PATTERN_ARRANGEMENT_HELP =
  'Choose 1D Linear, 2D Grid, or Circular radial pattern around an axis or clicked face center.';
export const PATTERN_DIRECTION_HELP =
  'Choose X, Y, Z, or click a straight edge or planar face in the 3D view; flip reverses sign.';
export const PATTERN_COUNT_HELP =
  'Total instances along this direction (2–200), including the original.';
export const PATTERN_MODE_HELP =
  'Measure center-to-center spacing per step or total end-to-end span.';
export const PATTERN_CIRCULAR_AXIS_HELP =
  'Pick X, Y, Z, a construction axis, or click any planar face or straight edge in the viewport.';
export const PATTERN_CIRCULAR_CENTER_HELP =
  'Rotate around the host body center or the world origin (0, 0, 0).';

export function patternDistanceHelp(
  distanceMode: 'spacing' | 'total',
  displayUnit: DisplayUnit,
): string {
  return distanceMode === 'total'
    ? `Total end-to-end span across all copies in ${displayUnit}.`
    : `Center-to-center spacing between adjacent copies in ${displayUnit}.`;
}

export function resolvePatternHelpEntry(
  helpActiveKey: string | null,
  distanceMode: 'spacing' | 'total',
  displayUnit: DisplayUnit,
): OptionHelpEntry | null {
  if (helpActiveKey === 'pattern-target') {
    return { key: 'pattern-target', title: 'Target', text: PATTERN_TARGET_HELP };
  }
  if (helpActiveKey === 'pattern-arrangement') {
    return { key: 'pattern-arrangement', title: 'Type', text: PATTERN_ARRANGEMENT_HELP };
  }
  if (helpActiveKey === 'pattern-direction') {
    return { key: 'pattern-direction', title: 'Direction', text: PATTERN_DIRECTION_HELP };
  }
  if (helpActiveKey === 'pattern-count') {
    return { key: 'pattern-count', title: 'Count', text: PATTERN_COUNT_HELP };
  }
  if (helpActiveKey === 'pattern-mode') {
    return { key: 'pattern-mode', title: 'Distance', text: PATTERN_MODE_HELP };
  }
  if (helpActiveKey === 'pattern-distance') {
    const label = distanceMode === 'total' ? 'Total' : 'Spacing';
    return {
      key: 'pattern-distance',
      title: `${label} (${displayUnit})`,
      text: patternDistanceHelp(distanceMode, displayUnit),
    };
  }
  if (helpActiveKey === 'pattern-circ-axis') {
    return { key: 'pattern-circ-axis', title: 'Circular Axis', text: PATTERN_CIRCULAR_AXIS_HELP };
  }
  if (helpActiveKey === 'pattern-circ-center') {
    return {
      key: 'pattern-circ-center',
      title: 'Pivot Center',
      text: PATTERN_CIRCULAR_CENTER_HELP,
    };
  }
  return null;
}
