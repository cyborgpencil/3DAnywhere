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

function useHatchActions(deps: {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly draftRef: { current: HatchDraft | null };
  readonly setDraft: (next: HatchDraft | null) => void;
  readonly clear: () => void;
}) {
  const { runtime, showToast, onBeforeOpen, draftRef, setDraft, clear } = deps;
  const applyingRef = useRef(false);

  const openHatch = useCallback(() => {
    const sketchId = prepareArtworkToolOpen({
      runtime,
      preload: loadHatchFeature,
      missingSketchMessage: 'Open a sketch before using Hatch fill.',
      showToast,
      onBeforeOpen,
    });
    if (!sketchId) return;
    const next = createInitialHatchDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [draftRef, onBeforeOpen, runtime, setDraft, showToast]);

  const applyHatch = useCallback(() => {
    const current = draftRef.current;
    if (!current || current.pickedRegionIds.length === 0) return;
    const loaded = getLoadedHatchFeature();
    if (loaded) {
      commitHatchWithModule(loaded, runtime, current, showToast, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    void loadHatchFeature().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null)
          commitHatchWithModule(mod, runtime, draftRef.current, showToast, clear);
      },
      () => {
        applyingRef.current = false;
        showToast('Hatch fill tool could not be loaded.', 'warn');
      },
    );
  }, [clear, draftRef, runtime, showToast]);

  return { openHatch, applyHatch };
}

function buildHatchChromeElement(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: HatchDraft | null;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean | undefined;
  readonly showToast: ShowToast;
  readonly updateDraft: (patch: Partial<HatchDraft>) => void;
  readonly applyHatch: () => void;
  readonly cancelHatch: () => boolean;
  readonly setCanApply: (canApply: boolean) => void;
}): ReactElement | null {
  const { draft, doc, pad } = deps;
  const sketch = draft ? getSketchNode(doc, draft.sketchId) : null;
  if (!draft || !sketch) return null;
  return (
    <LazyHatchChrome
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
        deps.applyHatch();
      }}
      onCancel={() => {
        pad.clearPad();
        deps.cancelHatch();
      }}
      onCanApplyChange={deps.setCanApply}
    />
  );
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
  const { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft } =
    useArtworkDraftState<HatchDraft>(doc.activeSketchId);
  const { openHatch, applyHatch } = useHatchActions({
    runtime,
    showToast,
    onBeforeOpen,
    draftRef,
    setDraft,
    clear,
  });
  const cancelHatch = useCallback((): boolean => {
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
      createHatchNumberPadBridge({
        isOpen: () => draftRef.current !== null,
        getDraft: () => draftRef.current,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft,
      }),
    [draftRef, runtime, updateDraft],
  );
  const renderChrome: HatchSession['renderChrome'] = (pad, showKeypadButton) =>
    buildHatchChromeElement({
      runtime,
      doc,
      camera,
      viewport,
      draft,
      pad,
      showKeypadButton,
      showToast,
      updateDraft,
      applyHatch,
      cancelHatch,
      setCanApply,
    });
  return {
    open: draft !== null,
    draft,
    canApply,
    bridge,
    openHatch,
    updateDraft,
    applyHatch,
    cancelHatch,
    onTap,
    renderChrome,
  };
}
