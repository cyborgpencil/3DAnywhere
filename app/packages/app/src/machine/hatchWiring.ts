import { createElement, Fragment, type ReactNode } from 'react';
import { HATCH_ANGLE_KEY, HATCH_SPACING_KEY } from './hatchNumberPad';
import type { HatchSession } from './useHatchSession';
import type { useNumberPadControls } from '../useSketchNumberPad';

export function isEditingHatchPad(pad: ReturnType<typeof useNumberPadControls>): boolean {
  const key = pad.padState?.fieldKey;
  return key === HATCH_SPACING_KEY || key === HATCH_ANGLE_KEY;
}

/** Attaches Hatch fill rail callback, chrome, and NumberPad next-field flag onto assembled screen props. */
export function withHatchScreenProps<
  T extends {
    readonly viewChrome: ReactNode;
    readonly numberPad: { readonly hasNextField: boolean; readonly showToggleButton: boolean };
  },
>(
  assembled: T,
  hatch: HatchSession,
  pad: ReturnType<typeof useNumberPadControls>,
): T & { readonly hatchOpen: boolean; readonly onOpenHatch: () => void } {
  const chrome = hatch.renderChrome(pad, assembled.numberPad.showToggleButton);
  const viewChrome = chrome
    ? createElement(Fragment, null, assembled.viewChrome, chrome)
    : assembled.viewChrome;
  return {
    ...assembled,
    hatchOpen: hatch.open,
    onOpenHatch: hatch.openHatch,
    numberPad: {
      ...assembled.numberPad,
      hasNextField: assembled.numberPad.hasNextField || isEditingHatchPad(pad),
    },
    viewChrome,
  };
}
