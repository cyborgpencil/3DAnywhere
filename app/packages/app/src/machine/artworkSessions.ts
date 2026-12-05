import { createElement, Fragment, useCallback, useRef, type ReactNode } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { isEditingHatchPad } from './hatchWiring';
import { useCombineRegionsSession, type CombineRegionsSession } from './useCombineRegionsSession';
import { useHatchSession, type HatchSession } from './useHatchSession';
import { useStrokeOutlineSession, type StrokeOutlineSession } from './useStrokeOutlineSession';

export type ArtworkToolActionId = 'tool.hatch' | 'tool.strokeOutline' | 'tool.combineRegions';
export type ArtworkScopeKey = 'hatch' | 'stroke-outline' | 'combine-regions';

export type ArtworkSessions = {
  readonly hatch: HatchSession;
  readonly strokeOutline: StrokeOutlineSession;
  readonly combineRegions: CombineRegionsSession;
  readonly anyOpen: boolean;
  readonly activeScopeKey: ArtworkScopeKey | null;
  readonly canApplyActive: boolean;
  readonly bridges: readonly CustomNumberPadBridge[];
  readonly openTool: (action: ArtworkToolActionId) => void;
  readonly applyActive: () => void;
  readonly cancelAll: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
};

function resolveArtworkState(
  hatch: HatchSession,
  strokeOutline: StrokeOutlineSession,
  combineRegions: CombineRegionsSession,
): { readonly activeScopeKey: ArtworkScopeKey | null; readonly canApplyActive: boolean } {
  if (hatch.open) return { activeScopeKey: 'hatch', canApplyActive: hatch.canApply };
  if (strokeOutline.open) {
    return { activeScopeKey: 'stroke-outline', canApplyActive: strokeOutline.canApply };
  }
  if (combineRegions.open) {
    return { activeScopeKey: 'combine-regions', canApplyActive: combineRegions.canApply };
  }
  return { activeScopeKey: null, canApplyActive: false };
}

function useArtworkCoordinators(
  hatch: HatchSession,
  strokeOutline: StrokeOutlineSession,
  combineRegions: CombineRegionsSession,
) {
  const cancelAll = useCallback((): boolean => {
    const a = hatch.cancelHatch();
    const b = strokeOutline.cancelStrokeOutline();
    const c = combineRegions.cancelCombineRegions();
    return a || b || c;
  }, [combineRegions, hatch, strokeOutline]);
  const applyActive = useCallback((): void => {
    if (hatch.open) hatch.applyHatch();
    else if (strokeOutline.open) strokeOutline.applyStrokeOutline();
    else if (combineRegions.open) combineRegions.applyCombineRegions();
  }, [combineRegions, hatch, strokeOutline]);
  const openTool = useCallback(
    (action: ArtworkToolActionId): void => {
      if (action === 'tool.hatch') hatch.openHatch();
      else if (action === 'tool.strokeOutline') strokeOutline.openStrokeOutline();
      else combineRegions.openCombineRegions();
    },
    [combineRegions, hatch, strokeOutline],
  );
  const onTap = useCallback(
    (event: ToolEvent): boolean =>
      hatch.onTap(event) || strokeOutline.onTap(event) || combineRegions.onTap(event),
    [combineRegions, hatch, strokeOutline],
  );
  return { cancelAll, applyActive, openTool, onTap };
}

/** Coordinates mutually exclusive Modify artwork sessions (Hatch fill, Stroke to outline, Combine regions). */
export function useArtworkSessions(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): ArtworkSessions {
  const cancelHatchRef = useRef<() => boolean>(() => false);
  const cancelStrokeRef = useRef<() => boolean>(() => false);
  const cancelCombineRef = useRef<() => boolean>(() => false);
  const hatch = useHatchSession({
    ...deps,
    onBeforeOpen: () => {
      cancelStrokeRef.current();
      cancelCombineRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelHatchRef.current = hatch.cancelHatch;
  const strokeOutline = useStrokeOutlineSession({
    ...deps,
    onBeforeOpen: () => {
      cancelHatchRef.current();
      cancelCombineRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelStrokeRef.current = strokeOutline.cancelStrokeOutline;
  const combineRegions = useCombineRegionsSession({
    ...deps,
    onBeforeOpen: () => {
      cancelHatchRef.current();
      cancelStrokeRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelCombineRef.current = combineRegions.cancelCombineRegions;
  const coordinators = useArtworkCoordinators(hatch, strokeOutline, combineRegions);
  const { activeScopeKey, canApplyActive } = resolveArtworkState(
    hatch,
    strokeOutline,
    combineRegions,
  );

  return {
    hatch,
    strokeOutline,
    combineRegions,
    anyOpen: activeScopeKey !== null,
    activeScopeKey,
    canApplyActive,
    bridges: [hatch.bridge, strokeOutline.bridge],
    ...coordinators,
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
  readonly combineRegionsOpen: boolean;
  readonly onOpenCombineRegions: () => void;
} {
  const hatchChrome = artwork.hatch.renderChrome(pad, assembled.numberPad.showToggleButton);
  const strokeChrome = artwork.strokeOutline.renderChrome(
    pad,
    assembled.numberPad.showToggleButton,
  );
  const combineChrome = artwork.combineRegions.renderChrome(assembled.numberPad.showToggleButton);
  const viewChrome =
    hatchChrome || strokeChrome || combineChrome
      ? createElement(
          Fragment,
          null,
          assembled.viewChrome,
          hatchChrome,
          strokeChrome,
          combineChrome,
        )
      : assembled.viewChrome;
  return {
    ...assembled,
    hatchOpen: artwork.hatch.open,
    onOpenHatch: artwork.hatch.openHatch,
    strokeOutlineOpen: artwork.strokeOutline.open,
    onOpenStrokeOutline: artwork.strokeOutline.openStrokeOutline,
    combineRegionsOpen: artwork.combineRegions.open,
    onOpenCombineRegions: artwork.combineRegions.openCombineRegions,
    numberPad: {
      ...assembled.numberPad,
      hasNextField: assembled.numberPad.hasNextField || isEditingHatchPad(pad),
    },
    viewChrome,
  };
}
