import { createElement, Fragment, useCallback, useRef, type ReactNode } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { isEditingHatchPad } from './hatchWiring';
import { useHatchSession, type HatchSession } from './useHatchSession';
import { useStrokeOutlineSession, type StrokeOutlineSession } from './useStrokeOutlineSession';

export type ArtworkSessions = {
  readonly hatch: HatchSession;
  readonly strokeOutline: StrokeOutlineSession;
  readonly anyOpen: boolean;
  readonly bridges: readonly CustomNumberPadBridge[];
  readonly cancelAll: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
};

/** Coordinates mutually exclusive Modify artwork sessions (Hatch fill and Stroke to outline). */
export function useArtworkSessions(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): ArtworkSessions {
  const cancelStrokeRef = useRef<() => boolean>(() => false);
  const cancelHatchRef = useRef<() => boolean>(() => false);

  const hatch = useHatchSession({
    ...deps,
    onBeforeOpen: () => {
      cancelStrokeRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelHatchRef.current = hatch.cancelHatch;

  const strokeOutline = useStrokeOutlineSession({
    ...deps,
    onBeforeOpen: () => {
      cancelHatchRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelStrokeRef.current = strokeOutline.cancelStrokeOutline;

  const cancelAll = useCallback((): boolean => {
    const a = hatch.cancelHatch();
    const b = strokeOutline.cancelStrokeOutline();
    return a || b;
  }, [hatch, strokeOutline]);

  const onTap = useCallback(
    (event: ToolEvent): boolean => hatch.onTap(event) || strokeOutline.onTap(event),
    [hatch, strokeOutline],
  );

  return {
    hatch,
    strokeOutline,
    anyOpen: hatch.open || strokeOutline.open,
    bridges: [hatch.bridge, strokeOutline.bridge],
    cancelAll,
    onTap,
  };
}

/** Attaches artwork tool rail callbacks, chromes, and NumberPad next-field flag onto screen props. */
export function withArtworkScreenProps<
  T extends {
    readonly viewChrome: ReactNode;
    readonly numberPad: { readonly hasNextField: boolean; readonly showToggleButton: boolean };
  },
>(
  assembled: T,
  artwork: ArtworkSessions,
  pad: ReturnType<typeof useNumberPadControls>,
): T & {
  readonly hatchOpen: boolean;
  readonly onOpenHatch: () => void;
  readonly strokeOutlineOpen: boolean;
  readonly onOpenStrokeOutline: () => void;
} {
  const hatchChrome = artwork.hatch.renderChrome(pad, assembled.numberPad.showToggleButton);
  const strokeChrome = artwork.strokeOutline.renderChrome(
    pad,
    assembled.numberPad.showToggleButton,
  );
  const viewChrome =
    hatchChrome || strokeChrome
      ? createElement(Fragment, null, assembled.viewChrome, hatchChrome, strokeChrome)
      : assembled.viewChrome;
  return {
    ...assembled,
    hatchOpen: artwork.hatch.open,
    onOpenHatch: artwork.hatch.openHatch,
    strokeOutlineOpen: artwork.strokeOutline.open,
    onOpenStrokeOutline: artwork.strokeOutline.openStrokeOutline,
    numberPad: {
      ...assembled.numberPad,
      hasNextField: assembled.numberPad.hasNextField || isEditingHatchPad(pad),
    },
    viewChrome,
  };
}
