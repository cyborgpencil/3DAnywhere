import { useCallback, useMemo, type ComponentType, type ReactElement } from 'react';
import { getSketchNode, type CameraState, type ProjectDocument, type ToolEvent } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM } from '../sketchProjection';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  renderArtworkPadChrome,
  useRegisteredArtworkSession,
  type ArtworkPadChromeProps,
} from './artworkSessionHelpers';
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
  readonly draft: StrokeOutlineDraft | null;
  readonly canApply: boolean;
  readonly bridge: CustomNumberPadBridge;
  readonly openStrokeOutline: () => void;
  readonly updateDraft: (patch: Partial<StrokeOutlineDraft>) => void;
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
  showToast(
    `Stroke to outline · ${String(result.loopCount)} ${result.loopCount === 1 ? 'loop' : 'loops'} added`,
  );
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
  const s = useRegisteredArtworkSession<StrokeOutlineDraft, StrokeOutlineFeatureModule>({
    sessionId: 'stroke-outline-session',
    runtime,
    doc,
    showToast,
    onBeforeOpen,
    missingSketchMessage: 'Open a sketch before using Stroke to outline.',
    loadErrorMessage: 'Stroke to outline tool could not be loaded.',
    getLoadedMod: getLoadedStrokeOutlineFeature,
    loadMod: loadStrokeOutlineFeature,
    createInitialDraft: createInitialStrokeOutlineDraft,
    canCommit: useCallback((d) => d.pickedChainIds.length > 0, []),
    commitWithMod: useCallback(
      (mod, cur, clear) => {
        commitStrokeOutlineWithModule(mod, runtime, cur, showToast, clear);
      },
      [runtime, showToast],
    ),
    onTapDraft: useCallback(
      (cur, ev, upd) => togglePickedChainAtTap(runtime, cur, ev, upd),
      [runtime],
    ),
  });
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createStrokeOutlineNumberPadBridge({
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
    openStrokeOutline: s.open,
    updateDraft: s.updateDraft,
    applyStrokeOutline: s.apply,
    cancelStrokeOutline: s.cancel,
    onTap: s.onTap,
    renderChrome: (pad, showKeypadButton) =>
      renderArtworkPadChrome(
        LazyStrokeOutlineChrome as ComponentType<ArtworkPadChromeProps<StrokeOutlineDraft>>,
        { runtime, doc, camera, viewport, showToast, showKeypadButton, pad, s },
      ),
  };
}
