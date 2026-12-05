import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM } from '../sketchProjection';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { LazyStrokeOutlineChrome } from './LazyStrokeOutlineChrome';
import {
  getLoadedStrokeOutlineFeature,
  loadStrokeOutlineFeature,
  type StrokeOutlineFeatureModule,
} from './strokeOutlineLoader';
import {
  createStrokeOutlineNumberPadBridge,
  type StrokeOutlineDraft,
} from './strokeOutlineNumberPad';

export type StrokeOutlineSession = {
  readonly open: boolean;
  readonly canApply: boolean;
  readonly bridge: CustomNumberPadBridge;
  readonly openStrokeOutline: () => void;
  readonly applyStrokeOutline: () => void;
  readonly cancelStrokeOutline: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderChrome: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function createInitialStrokeOutlineDraft(sketchId: string): StrokeOutlineDraft {
  return {
    sketchId,
    pickedChainIds: [],
    widthMm: 1.0,
    join: 'round',
    caps: 'butt',
    original: 'keep',
    putOn: 'same',
  };
}

function commitStrokeOutlineWithModule(
  mod: StrokeOutlineFeatureModule,
  runtime: AppRuntime,
  current: StrokeOutlineDraft,
  showToast: ShowToast,
  clear: () => void,
): void {
  const result = mod.applyStrokeToOutline(
    runtime.store,
    current.sketchId,
    current.pickedChainIds,
    current,
    runtime.nextId,
  );
  if (result.exceededCap) {
    showToast('Exceeds 20,000 segments — pick fewer paths or widen tolerance.', 'warn');
    return;
  }
  if (!result.ok) {
    showToast('Click a line or path before applying Stroke to outline.', 'warn');
    return;
  }
  clear();
  const loopWord = result.loopCount === 1 ? 'loop' : 'loops';
  showToast(`Stroke to outline · ${String(result.loopCount)} ${loopWord} added`);
}

function togglePickedChainAtTap(
  runtime: AppRuntime,
  curr: StrokeOutlineDraft,
  event: ToolEvent,
  updateDraft: (patch: Partial<StrokeOutlineDraft>) => void,
): boolean {
  if (event.kind !== 'tap') return false;
  const mod = getLoadedStrokeOutlineFeature();
  const sketch = getSketchNode(runtime.store.getDocument(), curr.sketchId);
  if (!mod || !sketch) return true;
  const chains = mod.extractSketchChains(sketch);
  const scale = CANVAS_PX_PER_MM * runtime.store.getCamera().zoom;
  const hit = mod.findChainAtPoint(chains, runtime.projectToSketch(event.position), scale);
  if (!hit) return true;
  const nextPicked = curr.pickedChainIds.includes(hit.id)
    ? curr.pickedChainIds.filter((id) => id !== hit.id)
    : [...curr.pickedChainIds, hit.id];
  updateDraft({ pickedChainIds: nextPicked });
  return true;
}

function useStrokeOutlineActions(deps: {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly draftRef: { current: StrokeOutlineDraft | null };
  readonly setDraft: (next: StrokeOutlineDraft | null) => void;
  readonly clear: () => void;
}) {
  const { runtime, showToast, onBeforeOpen, draftRef, setDraft, clear } = deps;
  const applyingRef = useRef(false);

  const openStrokeOutline = useCallback(() => {
    const sketchId = runtime.store.getDocument().activeSketchId;
    if (!sketchId) {
      showToast('Open a sketch before using Stroke to outline.', 'warn');
      return;
    }
    void loadStrokeOutlineFeature().catch(() => undefined);
    onBeforeOpen();
    runtime.toolManager.deactivate({ force: 'discard' });
    runtime.sketchSelection.clear();
    runtime.idleNodeController.clearSelection();
    const next = createInitialStrokeOutlineDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [draftRef, onBeforeOpen, runtime, setDraft, showToast]);

  const applyStrokeOutline = useCallback(() => {
    const current = draftRef.current;
    if (!current || current.pickedChainIds.length === 0) return;
    const loaded = getLoadedStrokeOutlineFeature();
    if (loaded) {
      commitStrokeOutlineWithModule(loaded, runtime, current, showToast, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    void loadStrokeOutlineFeature().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null) {
          commitStrokeOutlineWithModule(mod, runtime, draftRef.current, showToast, clear);
        }
      },
      () => {
        applyingRef.current = false;
        showToast('Stroke to outline tool could not be loaded.', 'warn');
      },
    );
  }, [clear, draftRef, runtime, showToast]);

  return { openStrokeOutline, applyStrokeOutline };
}

function buildStrokeOutlineChromeElement(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: StrokeOutlineDraft | null;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean | undefined;
  readonly showToast: ShowToast;
  readonly updateDraft: (patch: Partial<StrokeOutlineDraft>) => void;
  readonly applyStrokeOutline: () => void;
  readonly cancelStrokeOutline: () => boolean;
  readonly setCanApply: (canApply: boolean) => void;
}): ReactElement | null {
  const { draft, doc, pad } = deps;
  const sketch = draft ? getSketchNode(doc, draft.sketchId) : null;
  if (!draft || !sketch) return null;
  return (
    <LazyStrokeOutlineChrome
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
        deps.applyStrokeOutline();
      }}
      onCancel={() => {
        pad.clearPad();
        deps.cancelStrokeOutline();
      }}
      onCanApplyChange={deps.setCanApply}
    />
  );
}

function useStrokeOutlineDraftState(activeSketchId: string | null) {
  const [draft, setDraft] = useState<StrokeOutlineDraft | null>(null);
  const draftRef = useRef<StrokeOutlineDraft | null>(null);
  const [canApply, setCanApply] = useState(false);

  const clear = useCallback(() => {
    draftRef.current = null;
    setDraft(null);
    setCanApply(false);
  }, []);
  useEffect(() => {
    if (draft && activeSketchId !== draft.sketchId) clear();
  }, [activeSketchId, clear, draft]);

  const updateDraft = useCallback((patch: Partial<StrokeOutlineDraft>) => {
    const curr = draftRef.current;
    if (!curr) return;
    const next: StrokeOutlineDraft = { ...curr, ...patch };
    draftRef.current = next;
    setDraft(next);
  }, []);

  return { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft };
}

/** Eager session controller for Modify > Stroke to outline; UI and math load lazily. */
export function useStrokeOutlineSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): StrokeOutlineSession {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft } =
    useStrokeOutlineDraftState(doc.activeSketchId);
  const { openStrokeOutline, applyStrokeOutline } = useStrokeOutlineActions({
    runtime,
    showToast,
    onBeforeOpen,
    draftRef,
    setDraft,
    clear,
  });
  const cancelStrokeOutline = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);
  const onTap = useCallback(
    (event: ToolEvent): boolean =>
      draftRef.current
        ? togglePickedChainAtTap(runtime, draftRef.current, event, updateDraft)
        : false,
    [draftRef, runtime, updateDraft],
  );
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createStrokeOutlineNumberPadBridge({
        isOpen: () => draftRef.current !== null,
        getDraft: () => draftRef.current,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft,
      }),
    [draftRef, runtime, updateDraft],
  );
  const renderChrome: StrokeOutlineSession['renderChrome'] = (pad, showKeypadButton) =>
    buildStrokeOutlineChromeElement({
      runtime,
      doc,
      camera,
      viewport,
      draft,
      pad,
      showKeypadButton,
      showToast,
      updateDraft,
      applyStrokeOutline,
      cancelStrokeOutline,
      setCanApply,
    });
  return {
    open: draft !== null,
    canApply,
    bridge,
    openStrokeOutline,
    applyStrokeOutline,
    cancelStrokeOutline,
    onTap,
    renderChrome,
  };
}
