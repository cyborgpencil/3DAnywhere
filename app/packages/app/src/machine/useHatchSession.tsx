import { useCallback, useMemo, type ComponentType, type ReactElement } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  renderArtworkPadChrome,
  togglePickedSketchRegionAtTap,
  useRegisteredArtworkSession,
  type ArtworkPadChromeProps,
} from './artworkSessionHelpers';
import { getLoadedHatchFeature, loadHatchFeature, type HatchFeatureModule } from './hatchLoader';
import { createHatchNumberPadBridge, type HatchDraft } from './hatchNumberPad';
import { LazyHatchChrome } from './LazyHatchChrome';

export type HatchSession = {
  readonly open: boolean;
  readonly draft: HatchDraft | null;
  readonly canApply: boolean;
  readonly bridge: CustomNumberPadBridge;
  readonly openHatch: () => void;
  readonly updateDraft: (patch: Partial<HatchDraft>) => void;
  readonly applyHatch: () => void;
  readonly cancelHatch: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderChrome: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function createInitialHatchDraft(sketchId: string): HatchDraft {
  return {
    sketchId,
    pickedRegionIds: [],
    spacingMm: 1.5,
    angleDeg: 45,
    crossHatch: false,
    outline: 'keep',
    putOn: 'same',
  };
}

function commitHatchWithModule(
  mod: HatchFeatureModule,
  runtime: AppRuntime,
  current: HatchDraft,
  showToast: ShowToast,
  clear: () => void,
): void {
  const result = mod.applyHatchFill(
    runtime.store,
    current.sketchId,
    current.pickedRegionIds,
    current,
    runtime.nextId,
  );
  if (result.exceededCap) {
    showToast('Exceeds 20,000 segments — increase spacing.', 'warn');
    return;
  }
  if (!result.ok) {
    showToast('Click a closed region before applying Hatch fill.', 'warn');
    return;
  }
  clear();
  showToast(`Hatch fill · ${String(result.segmentCount)} lines added`);
}

/** Eager session controller for Modify > Hatch fill; UI and math load lazily via hatchLoader. */
export function useHatchSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): HatchSession {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const s = useRegisteredArtworkSession<HatchDraft, HatchFeatureModule>({
    sessionId: 'hatch-session',
    runtime,
    doc,
    showToast,
    onBeforeOpen,
    missingSketchMessage: 'Open a sketch before using Hatch fill.',
    loadErrorMessage: 'Hatch fill tool could not be loaded.',
    getLoadedMod: getLoadedHatchFeature,
    loadMod: loadHatchFeature,
    createInitialDraft: createInitialHatchDraft,
    canCommit: useCallback((d) => d.pickedRegionIds.length > 0, []),
    commitWithMod: useCallback(
      (mod, cur, clear) => {
        commitHatchWithModule(mod, runtime, cur, showToast, clear);
      },
      [runtime, showToast],
    ),
    onTapDraft: useCallback(
      (cur, ev, upd) => togglePickedSketchRegionAtTap(runtime, cur, ev, upd),
      [runtime],
    ),
  });
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createHatchNumberPadBridge({
        isOpen: () => s.draftRef.current !== null,
        getDraft: () => s.draftRef.current,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft: s.updateDraft,
      }),
    [runtime, s.draftRef, s.updateDraft],
  );
  return {
    open: s.draft !== null,
    draft: s.draft,
    canApply: s.canApply,
    bridge,
    openHatch: s.open,
    updateDraft: s.updateDraft,
    applyHatch: s.apply,
    cancelHatch: s.cancel,
    onTap: s.onTap,
    renderChrome: (pad, showKeypadButton) =>
      renderArtworkPadChrome(LazyHatchChrome as ComponentType<ArtworkPadChromeProps<HatchDraft>>, {
        runtime,
        doc,
        camera,
        viewport,
        showToast,
        showKeypadButton,
        pad,
        s,
      }),
  };
}
