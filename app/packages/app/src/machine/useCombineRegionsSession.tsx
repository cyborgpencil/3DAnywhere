import { useCallback, useRef, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import {
  prepareArtworkToolOpen,
  togglePickedSketchRegionAtTap,
  useArtworkDraftState,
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
  return {
    sketchId,
    pickedRegionIds: [],
    operation: 'union',
    original: 'keep',
    putOn: 'same',
  };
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
  const loopWord = result.loopCount === 1 ? 'loop' : 'loops';
  showToast(`Combine regions · ${String(result.loopCount)} ${loopWord} added`);
}

function useCombineRegionsActions(deps: {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly draftRef: { current: CombineRegionsDraft | null };
  readonly setDraft: (next: CombineRegionsDraft | null) => void;
  readonly clear: () => void;
}) {
  const { runtime, showToast, onBeforeOpen, draftRef, setDraft, clear } = deps;
  const applyingRef = useRef(false);

  const openCombineRegions = useCallback(() => {
    const sketchId = prepareArtworkToolOpen({
      runtime,
      preload: loadCombineRegionsFeature,
      missingSketchMessage: 'Open a sketch before using Combine regions.',
      showToast,
      onBeforeOpen,
    });
    if (!sketchId) return;
    const next = createInitialCombineRegionsDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [draftRef, onBeforeOpen, runtime, setDraft, showToast]);

  const applyCombineRegions = useCallback(() => {
    const current = draftRef.current;
    if (!current || current.pickedRegionIds.length < 2) return;
    const loaded = getLoadedCombineRegionsFeature();
    if (loaded) {
      commitCombineRegionsWithModule(loaded, runtime, current, showToast, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    void loadCombineRegionsFeature().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null) {
          commitCombineRegionsWithModule(mod, runtime, draftRef.current, showToast, clear);
        }
      },
      () => {
        applyingRef.current = false;
        showToast('Combine regions tool could not be loaded.', 'warn');
      },
    );
  }, [clear, draftRef, runtime, showToast]);

  return { openCombineRegions, applyCombineRegions };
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
  const { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft } =
    useArtworkDraftState<CombineRegionsDraft>(doc.activeSketchId);
  const { openCombineRegions, applyCombineRegions } = useCombineRegionsActions({
    runtime,
    showToast,
    onBeforeOpen,
    draftRef,
    setDraft,
    clear,
  });
  const cancelCombineRegions = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);
  const onTap = useCallback(
    (event: ToolEvent): boolean =>
      draftRef.current
        ? togglePickedSketchRegionAtTap(runtime, draftRef.current, event, updateDraft)
        : false,
    [draftRef, runtime, updateDraft],
  );
  const renderChrome: CombineRegionsSession['renderChrome'] = (isDesktopInput) => {
    const sketch = draft ? getSketchNode(doc, draft.sketchId) : null;
    if (!draft || !sketch) return null;
    return (
      <LazyCombineRegionsChrome
        runtime={runtime}
        doc={doc}
        sketch={sketch}
        camera={camera}
        viewport={viewport}
        draft={draft}
        isDesktopInput={isDesktopInput}
        showToast={showToast}
        onUpdateDraft={updateDraft}
        onApply={applyCombineRegions}
        onCancel={cancelCombineRegions}
        onCanApplyChange={setCanApply}
      />
    );
  };
  return {
    open: draft !== null,
    draft,
    canApply,
    openCombineRegions,
    updateDraft,
    applyCombineRegions,
    cancelCombineRegions,
    onTap,
    renderChrome,
  };
}
