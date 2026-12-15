import { useCallback, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import {
  togglePickedSketchRegionAtTap,
  useRegisteredArtworkSession,
} from './artworkSessionHelpers';
import {
  getLoadedCombineRegionsFeature,
  loadCombineRegionsFeature,
  type CombineRegionsFeatureModule,
} from './combineRegionsLoader';
import { LazyCombineRegionsChrome, type CombineRegionsDraft } from './LazyCombineRegionsChrome';

export type CombineRegionsSession = {
  readonly open: boolean;
  readonly draft: CombineRegionsDraft | null;
  readonly canApply: boolean;
  readonly openCombineRegions: () => void;
  readonly updateDraft: (patch: Partial<CombineRegionsDraft>) => void;
  readonly applyCombineRegions: () => void;
  readonly cancelCombineRegions: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderChrome: (isDesktopInput: boolean | undefined) => ReactElement | null;
};

function createInitialCombineRegionsDraft(sketchId: string): CombineRegionsDraft {
  return { sketchId, pickedRegionIds: [], operation: 'union', original: 'keep', putOn: 'same' };
}

function commitCombineRegionsWithModule(
  mod: CombineRegionsFeatureModule,
  runtime: AppRuntime,
  current: CombineRegionsDraft,
  showToast: ShowToast,
  clear: () => void,
): void {
  const result = mod.applyCombineRegions(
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
    showToast('Click at least two closed regions before applying Combine regions.', 'warn');
    return;
  }
  clear();
  showToast(
    `Combine regions · ${String(result.loopCount)} ${result.loopCount === 1 ? 'loop' : 'loops'} added`,
  );
}

/** Eager session controller for Modify > Combine regions; UI and math load lazily. */
export function useCombineRegionsSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): CombineRegionsSession {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const s = useRegisteredArtworkSession<CombineRegionsDraft, CombineRegionsFeatureModule>({
    sessionId: 'combine-regions-session',
    runtime,
    doc,
    showToast,
    onBeforeOpen,
    missingSketchMessage: 'Open a sketch before using Combine regions.',
    loadErrorMessage: 'Combine regions tool could not be loaded.',
    getLoadedMod: getLoadedCombineRegionsFeature,
    loadMod: loadCombineRegionsFeature,
    createInitialDraft: createInitialCombineRegionsDraft,
    canCommit: useCallback((d) => d.pickedRegionIds.length >= 2, []),
    commitWithMod: useCallback(
      (mod, cur, clear) => {
        commitCombineRegionsWithModule(mod, runtime, cur, showToast, clear);
      },
      [runtime, showToast],
    ),
    onTapDraft: useCallback(
      (cur, ev, upd) => togglePickedSketchRegionAtTap(runtime, cur, ev, upd),
      [runtime],
    ),
  });
  return {
    open: s.draft !== null,
    draft: s.draft,
    canApply: s.canApply,
    openCombineRegions: s.open,
    updateDraft: s.updateDraft,
    applyCombineRegions: s.apply,
    cancelCombineRegions: s.cancel,
    onTap: s.onTap,
    renderChrome: (isDesktopInput) => {
      const sketch = s.draft ? getSketchNode(doc, s.draft.sketchId) : null;
      return s.draft && sketch ? (
        <LazyCombineRegionsChrome
          runtime={runtime}
          doc={doc}
          sketch={sketch}
          camera={camera}
          viewport={viewport}
          draft={s.draft}
          isDesktopInput={isDesktopInput}
          showToast={showToast}
          onUpdateDraft={s.updateDraft}
          onApply={s.apply}
          onCancel={s.cancel}
          onCanApplyChange={s.setCanApply}
        />
      ) : null;
    },
  };
}
