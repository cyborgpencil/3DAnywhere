import {
  createElement,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';
import {
  getSketchNode,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type ToolEvent,
} from '@3da/core';
import {
  buildProfileRegions,
  detectSketchProfiles,
  findProfileRegionAtPoint,
  type ProfileRegion,
} from '@3da/sketch';
import type { NumberPadKey, NumberPadState, ViewportRect } from '@3da/ui';
import {
  useArtworkDraftState,
  useArtworkSession,
  type ArtworkSessionArgs,
} from '../../../features/svg-outputs/src/useArtworkSession';
import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { useNumberPadControls } from '../useSketchNumberPad';

export { createLazyFeatureLoader, useArtworkDraftState, type LazyFeatureLoader };

/** Loads a lazy artwork module on mount and cancels with a toast if loading fails. */
export function useLazyFeatureModule<T>(
  loader: LazyFeatureLoader<T>,
  errorMessage: string,
  showToast: ShowToast,
  onCancel: () => void,
): T | null {
  const [mod, setMod] = useState<T | null>(() => loader.getLoaded());
  useEffect(() => {
    let alive = true;
    if (!mod) {
      void loader.load().then(
        (loaded) => {
          if (alive) setMod(loaded);
        },
        () => {
          if (alive) {
            showToast(errorMessage, 'warn');
            onCancel();
          }
        },
      );
    }
    return () => {
      alive = false;
    };
  }, [errorMessage, loader, mod, onCancel, showToast]);
  return mod;
}

/** Toggles a closed region in pick order on canvas tap while an artwork region tool is open. */
export function togglePickedSketchRegionAtTap(
  runtime: AppRuntime,
  curr: { readonly sketchId: string; readonly pickedRegionIds: readonly NodeId[] },
  event: ToolEvent,
  updateDraft: (patch: { readonly pickedRegionIds: readonly NodeId[] }) => void,
): boolean {
  if (event.kind !== 'tap') return false;
  const sketch = getSketchNode(runtime.store.getDocument(), curr.sketchId);
  if (!sketch) return true;
  const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
  const hit = findProfileRegionAtPoint(runtime.projectToSketch(event.position), regions);
  if (!hit) return true;
  const hitId = hit.outer.id;
  const nextPicked = curr.pickedRegionIds.includes(hitId)
    ? curr.pickedRegionIds.filter((id) => id !== hitId)
    : [...curr.pickedRegionIds, hitId];
  updateDraft({ pickedRegionIds: nextPicked });
  return true;
}

/** Resolves `pickedRegionIds` into `ProfileRegion[]` preserving exact pick order. */
export function resolveRegionsInPickOrder(
  regions: readonly ProfileRegion[],
  pickedRegionIds: readonly NodeId[],
): readonly ProfileRegion[] {
  const byId = new Map(regions.map((region) => [region.outer.id, region]));
  return pickedRegionIds
    .map((id) => byId.get(id))
    .filter((region): region is ProfileRegion => region !== undefined);
}

/** Registers an `svg-outputs` artwork tool session with shared host + selection-clearing wiring. */
export function useRegisteredArtworkSession<TDraft extends { readonly sketchId: string }, TMod>(
  args: Omit<ArtworkSessionArgs<TDraft, TMod>, 'host' | 'activeSketchId' | 'onClearSelection'> & {
    readonly sessionId: string;
    readonly runtime: AppRuntime;
    readonly doc: ProjectDocument;
    readonly showToast: ShowToast;
  },
) {
  const { sessionId, runtime, doc, showToast, ...rest } = args;
  const host = useAppFeatureHost({ runtime, showToast });
  const onClearSelection = useCallback(() => {
    runtime.sketchSelection.clear();
    runtime.idleNodeController.clearSelection();
  }, [runtime]);
  const s = useArtworkSession<TDraft, TMod>({
    ...rest,
    host,
    activeSketchId: doc.activeSketchId,
    onClearSelection,
  });
  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: sessionId,
    featureId: 'svg-outputs',
    modeId: 'sketch',
    lazy: true,
    isActive: () => s.draft !== null,
  });
  return s;
}

export type ArtworkPadChromeProps<TDraft> = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly draft: TDraft;
  readonly padState: NumberPadState | null;
  readonly padVisible: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly showToast: ShowToast;
  readonly onUpdateDraft: (patch: Partial<TDraft>) => void;
  readonly onOpenField: (key: never) => void;
  readonly onTogglePad: () => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onCanApplyChange: (canApply: boolean) => void;
};

/** Shared NumberPad chrome renderer for Hatch / Offset / StrokeOutline overlays. */
export function renderArtworkPadChrome<TDraft extends { readonly sketchId: string }>(
  ChromeComp: ComponentType<ArtworkPadChromeProps<TDraft>>,
  args: {
    readonly runtime: AppRuntime;
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: ViewportRect;
    readonly showToast: ShowToast;
    readonly showKeypadButton: boolean | undefined;
    readonly pad: ReturnType<typeof useNumberPadControls>;
    readonly s: {
      readonly draft: TDraft | null;
      readonly updateDraft: (patch: Partial<TDraft>) => void;
      readonly setCanApply: (ok: boolean) => void;
      readonly apply: () => void;
      readonly cancel: () => boolean;
    };
  },
): ReactElement | null {
  const { s, doc, pad } = args;
  const sketch = s.draft ? getSketchNode(doc, s.draft.sketchId) : null;
  if (!s.draft || !sketch) return null;
  return createElement(ChromeComp, {
    runtime: args.runtime,
    doc,
    sketch,
    camera: args.camera,
    viewport: args.viewport,
    draft: s.draft,
    padState: pad.padState,
    padVisible: pad.padVisible,
    showKeypadButton: args.showKeypadButton,
    showToast: args.showToast,
    onUpdateDraft: s.updateDraft,
    onOpenField: (key: string) => {
      pad.openField(key);
    },
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    onApply: () => {
      pad.flushPad();
      s.apply();
    },
    onCancel: () => {
      pad.clearPad();
      s.cancel();
    },
    onCanApplyChange: s.setCanApply,
  });
}
