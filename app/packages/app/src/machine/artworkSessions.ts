import { createElement, Fragment, useCallback, useRef, type ReactNode } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { isEditingHatchPad } from './hatchWiring';
import { useCombineRegionsSession, type CombineRegionsSession } from './useCombineRegionsSession';
import { useHatchSession, type HatchSession } from './useHatchSession';
import { useOffsetSession, type OffsetSession } from './useOffsetSession';
import { useStrokeOutlineSession, type StrokeOutlineSession } from './useStrokeOutlineSession';

export type ArtworkToolActionId =
  'tool.offset' | 'tool.hatch' | 'tool.strokeOutline' | 'tool.combineRegions';
export type ArtworkScopeKey = 'offset' | 'hatch' | 'stroke-outline' | 'combine-regions';

export type ArtworkSessions = {
  readonly offset: OffsetSession;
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
  offset: OffsetSession,
  hatch: HatchSession,
  strokeOutline: StrokeOutlineSession,
  combineRegions: CombineRegionsSession,
): { readonly activeScopeKey: ArtworkScopeKey | null; readonly canApplyActive: boolean } {
  if (offset.open) return { activeScopeKey: 'offset', canApplyActive: offset.canApply };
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
  offset: OffsetSession,
  hatch: HatchSession,
  strokeOutline: StrokeOutlineSession,
  combineRegions: CombineRegionsSession,
) {
  const cancelAll = useCallback((): boolean => {
    const o = offset.cancelOffset();
    const a = hatch.cancelHatch();
    const b = strokeOutline.cancelStrokeOutline();
    const c = combineRegions.cancelCombineRegions();
    return o || a || b || c;
  }, [combineRegions, hatch, offset, strokeOutline]);
  const applyActive = useCallback((): void => {
    if (offset.open) offset.applyOffset();
    else if (hatch.open) hatch.applyHatch();
    else if (strokeOutline.open) strokeOutline.applyStrokeOutline();
    else if (combineRegions.open) combineRegions.applyCombineRegions();
  }, [combineRegions, hatch, offset, strokeOutline]);
  const openTool = useCallback(
    (action: ArtworkToolActionId): void => {
      if (action === 'tool.offset') offset.openOffset();
      else if (action === 'tool.hatch') hatch.openHatch();
      else if (action === 'tool.strokeOutline') strokeOutline.openStrokeOutline();
      else combineRegions.openCombineRegions();
    },
    [combineRegions, hatch, offset, strokeOutline],
  );
  const onTap = useCallback(
    (event: ToolEvent): boolean =>
      offset.onTap(event) ||
      hatch.onTap(event) ||
      strokeOutline.onTap(event) ||
      combineRegions.onTap(event),
    [combineRegions, hatch, offset, strokeOutline],
  );
  return { cancelAll, applyActive, openTool, onTap };
}

/** Coordinates mutually exclusive Modify artwork sessions (Offset, Hatch fill, Stroke to outline, Combine regions). */
export function useArtworkSessions(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): ArtworkSessions {
  const cancelOffsetRef = useRef<() => boolean>(() => false);
  const cancelHatchRef = useRef<() => boolean>(() => false);
  const cancelStrokeRef = useRef<() => boolean>(() => false);
  const cancelCombineRef = useRef<() => boolean>(() => false);
  const offset = useOffsetSession({
    ...deps,
    onBeforeOpen: () => {
      cancelHatchRef.current();
      cancelStrokeRef.current();
      cancelCombineRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelOffsetRef.current = offset.cancelOffset;
  const hatch = useHatchSession({
    ...deps,
    onBeforeOpen: () => {
      cancelOffsetRef.current();
      cancelStrokeRef.current();
      cancelCombineRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelHatchRef.current = hatch.cancelHatch;
  const strokeOutline = useStrokeOutlineSession({
    ...deps,
    onBeforeOpen: () => {
      cancelOffsetRef.current();
      cancelHatchRef.current();
      cancelCombineRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelStrokeRef.current = strokeOutline.cancelStrokeOutline;
  const combineRegions = useCombineRegionsSession({
    ...deps,
    onBeforeOpen: () => {
      cancelOffsetRef.current();
      cancelHatchRef.current();
      cancelStrokeRef.current();
      deps.onBeforeOpen();
    },
  });
  cancelCombineRef.current = combineRegions.cancelCombineRegions;
  const coordinators = useArtworkCoordinators(offset, hatch, strokeOutline, combineRegions);
  const { activeScopeKey, canApplyActive } = resolveArtworkState(
    offset,
    hatch,
    strokeOutline,
    combineRegions,
  );

  return {
    offset,
    hatch,
    strokeOutline,
    combineRegions,
    anyOpen: activeScopeKey !== null,
    activeScopeKey,
    canApplyActive,
    bridges: [offset.bridge, hatch.bridge, strokeOutline.bridge],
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
  readonly offsetOpen: boolean;
  readonly onOpenOffset: () => void;
  readonly hatchOpen: boolean;
  readonly onOpenHatch: () => void;
  readonly strokeOutlineOpen: boolean;
  readonly onOpenStrokeOutline: () => void;
  readonly combineRegionsOpen: boolean;
  readonly onOpenCombineRegions: () => void;
} {
  const offsetChrome = artwork.offset.renderChrome(pad, assembled.numberPad.showToggleButton);
  const hatchChrome = artwork.hatch.renderChrome(pad, assembled.numberPad.showToggleButton);
  const strokeChrome = artwork.strokeOutline.renderChrome(
    pad,
    assembled.numberPad.showToggleButton,
  );
  const combineChrome = artwork.combineRegions.renderChrome(assembled.numberPad.showToggleButton);
  const viewChrome =
    offsetChrome || hatchChrome || strokeChrome || combineChrome
      ? createElement(
          Fragment,
          null,
          assembled.viewChrome,
          offsetChrome,
          hatchChrome,
          strokeChrome,
          combineChrome,
        )
      : assembled.viewChrome;
  return {
    ...assembled,
    offsetOpen: artwork.offset.open,
    onOpenOffset: artwork.offset.openOffset,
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
