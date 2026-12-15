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
import { LazyOffsetChrome } from './LazyOffsetChrome';
import {
  getLoadedOffsetFeature,
  loadOffsetFeature,
  type OffsetFeatureModule,
} from './offsetLoader';
import { createOffsetNumberPadBridge, type OffsetDraft } from './offsetNumberPad';

export type OffsetSession = {
  readonly open: boolean;
  readonly draft: OffsetDraft | null;
  readonly canApply: boolean;
  readonly bridge: CustomNumberPadBridge;
  readonly openOffset: () => void;
  readonly updateDraft: (patch: Partial<OffsetDraft>) => void;
  readonly applyOffset: () => void;
  readonly cancelOffset: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderChrome: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function createInitialOffsetDraft(sketchId: string): OffsetDraft {
  return {
    sketchId,
    pickedRegionIds: [],
    distanceMm: 1.0,
    side: 'outside',
    corners: 'round',
    original: 'keep',
    putOn: 'same',
  };
}

function commitOffsetWithModule(
  mod: OffsetFeatureModule,
  runtime: AppRuntime,
  current: OffsetDraft,
  showToast: ShowToast,
  clear: () => void,
): void {
  const result = mod.applyOffsetRegions(
    runtime.store,
    current.sketchId,
    current.pickedRegionIds,
    current,
    runtime.nextId,
  );
  if (result.exceededCap) {
    showToast('Exceeds 20,000 segments — pick fewer regions.', 'warn');
    return;
  }
  if (result.isEmpty) {
    showToast('Nothing left', 'warn');
    return;
  }
  if (!result.ok) {
    showToast('Click a closed region before applying Offset.', 'warn');
    return;
  }
  clear();
  showToast(
    `Offset · ${String(result.loopCount)} ${result.loopCount === 1 ? 'loop' : 'loops'} added`,
  );
}

/** Eager session controller for Modify > Offset; UI and math load lazily. */
export function useOffsetSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): OffsetSession {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const s = useRegisteredArtworkSession<OffsetDraft, OffsetFeatureModule>({
    sessionId: 'offset-session',
    runtime,
    doc,
    showToast,
    onBeforeOpen,
    missingSketchMessage: 'Open a sketch before using Offset.',
    loadErrorMessage: 'Offset tool could not be loaded.',
    getLoadedMod: getLoadedOffsetFeature,
    loadMod: loadOffsetFeature,
    createInitialDraft: createInitialOffsetDraft,
    canCommit: useCallback((d) => d.pickedRegionIds.length > 0, []),
    commitWithMod: useCallback(
      (mod, cur, clear) => {
        commitOffsetWithModule(mod, runtime, cur, showToast, clear);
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
      createOffsetNumberPadBridge({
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
    openOffset: s.open,
    updateDraft: s.updateDraft,
    applyOffset: s.apply,
    cancelOffset: s.cancel,
    onTap: s.onTap,
    renderChrome: (pad, showKeypadButton) =>
      renderArtworkPadChrome(
        LazyOffsetChrome as ComponentType<ArtworkPadChromeProps<OffsetDraft>>,
        {
          runtime,
          doc,
          camera,
          viewport,
          showToast,
          showKeypadButton,
          pad,
          s,
        },
      ),
  };
}
