import type { DisplayUnit } from '@3da/core';
import type { OptionHelpEntry } from '@3da/ui';

export const PATTERN_DIRECTION_HELP =
  'Choose X, Y, Z, or a picked linear edge direction; flip reverses sign.';
export const PATTERN_COUNT_HELP =
  'Total instances in the pattern (1–100), including the original body.';
export const PATTERN_MODE_HELP =
  'Measure center-to-center spacing per step or total end-to-end span.';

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
  return null;
}
