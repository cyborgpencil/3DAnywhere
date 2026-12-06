import { useCallback, useMemo, useRef, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  prepareArtworkToolOpen,
  togglePickedSketchRegionAtTap,
  useArtworkDraftState,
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
  const loopWord = result.loopCount === 1 ? 'loop' : 'loops';
  showToast(`Offset · ${String(result.loopCount)} ${loopWord} added`);
}

function useOffsetActions(deps: {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly draftRef: { current: OffsetDraft | null };
  readonly setDraft: (next: OffsetDraft | null) => void;
  readonly clear: () => void;
}) {
  const { runtime, showToast, onBeforeOpen, draftRef, setDraft, clear } = deps;
  const applyingRef = useRef(false);

  const openOffset = useCallback(() => {
    const sketchId = prepareArtworkToolOpen({
      runtime,
      preload: loadOffsetFeature,
      missingSketchMessage: 'Open a sketch before using Offset.',
      showToast,
      onBeforeOpen,
    });
    if (!sketchId) return;
    const next = createInitialOffsetDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [draftRef, onBeforeOpen, runtime, setDraft, showToast]);

  const applyOffset = useCallback(() => {
    const current = draftRef.current;
    if (!current || current.pickedRegionIds.length === 0) return;
    const loaded = getLoadedOffsetFeature();
    if (loaded) {
      commitOffsetWithModule(loaded, runtime, current, showToast, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    void loadOffsetFeature().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null) {
          commitOffsetWithModule(mod, runtime, draftRef.current, showToast, clear);
        }
      },
      () => {
        applyingRef.current = false;
        showToast('Offset tool could not be loaded.', 'warn');
      },
    );
  }, [clear, draftRef, runtime, showToast]);

  return { openOffset, applyOffset };
}

function buildOffsetChromeElement(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: OffsetDraft | null;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean | undefined;
  readonly showToast: ShowToast;
  readonly updateDraft: (patch: Partial<OffsetDraft>) => void;
  readonly applyOffset: () => void;
  readonly cancelOffset: () => boolean;
  readonly setCanApply: (canApply: boolean) => void;
}): ReactElement | null {
  const { draft, doc, pad } = deps;
  const sketch = draft ? getSketchNode(doc, draft.sketchId) : null;
  if (!draft || !sketch) return null;
  return (
    <LazyOffsetChrome
      runtime={deps.runtime}
      doc={doc}
      sketch={sketch}
      camera={deps.camera}
      viewport={deps.viewport}
      draft={draft}
      padState={pad.padState}
      padVisible={pad.padVisible}
      showKeypadButton={deps.showKeypadButton}
      showToast={deps.showToast}
      onUpdateDraft={deps.updateDraft}
      onOpenField={(key) => {
        pad.openField(key);
      }}
      onTogglePad={pad.togglePadVisible}
      onPadKey={pad.handlePadKey}
      onPadNext={pad.handlePadNext}
      onPadDone={pad.handlePadDone}
      onApply={() => {
        pad.flushPad();
        deps.applyOffset();
      }}
      onCancel={() => {
        pad.clearPad();
        deps.cancelOffset();
      }}
      onCanApplyChange={deps.setCanApply}
    />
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
  const { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft } =
    useArtworkDraftState<OffsetDraft>(doc.activeSketchId);
  const { openOffset, applyOffset } = useOffsetActions({
    runtime,
    showToast,
    onBeforeOpen,
    draftRef,
    setDraft,
    clear,
  });
  const cancelOffset = useCallback((): boolean => {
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
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createOffsetNumberPadBridge({
        isOpen: () => draftRef.current !== null,
        getDraft: () => draftRef.current,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft,
      }),
    [draftRef, runtime, updateDraft],
  );
  const renderChrome: OffsetSession['renderChrome'] = (pad, showKeypadButton) =>
    buildOffsetChromeElement({
      runtime,
      doc,
      camera,
      viewport,
      draft,
      pad,
      showKeypadButton,
      showToast,
      updateDraft,
      applyOffset,
      cancelOffset,
      setCanApply,
    });
  return {
    open: draft !== null,
    draft,
    canApply,
    bridge,
    openOffset,
    updateDraft,
    applyOffset,
    cancelOffset,
    onTap,
    renderChrome,
  };
}
