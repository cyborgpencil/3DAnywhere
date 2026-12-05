import { useCallback, useEffect, useRef, useState } from 'react';
import { getSketchNode, type NodeId, type ToolEvent } from '@3da/core';
import {
  buildProfileRegions,
  detectSketchProfiles,
  findProfileRegionAtPoint,
  type ProfileRegion,
} from '@3da/sketch';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';

export type LazyFeatureLoader<T> = {
  readonly load: () => Promise<T>;
  readonly getLoaded: () => T | null;
};

/** Caches the dynamic import of a lazy feature chunk and retries on failure. */
export function createLazyFeatureLoader<T>(importer: () => Promise<T>): LazyFeatureLoader<T> {
  let pending: Promise<T> | null = null;
  let loaded: T | null = null;

  const load = (): Promise<T> => {
    if (pending) return pending;
    pending = importer().then(
      (mod) => {
        loaded = mod;
        return mod;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };

  return {
    load,
    getLoaded: () => loaded,
  };
}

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

/** Shared draft state + ref + sketch-switch auto-clear for Modify artwork sessions. */
export function useArtworkDraftState<TDraft extends { readonly sketchId: string }>(
  activeSketchId: string | null,
) {
  const [draft, setDraft] = useState<TDraft | null>(null);
  const draftRef = useRef<TDraft | null>(null);
  const [canApply, setCanApply] = useState(false);

  const clear = useCallback(() => {
    draftRef.current = null;
    setDraft(null);
    setCanApply(false);
  }, []);

  useEffect(() => {
    if (draft && activeSketchId !== draft.sketchId) clear();
  }, [activeSketchId, clear, draft]);

  const updateDraft = useCallback((patch: Partial<TDraft>) => {
    const curr = draftRef.current;
    if (!curr) return;
    const next: TDraft = { ...curr, ...patch };
    draftRef.current = next;
    setDraft(next);
  }, []);

  return { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft };
}

/** Validates an active sketch, preloads the chunk, and clears active sketch tools/selections. */
export function prepareArtworkToolOpen(deps: {
  readonly runtime: AppRuntime;
  readonly preload: () => Promise<unknown>;
  readonly missingSketchMessage: string;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}): NodeId | null {
  const sketchId = deps.runtime.store.getDocument().activeSketchId;
  if (!sketchId) {
    deps.showToast(deps.missingSketchMessage, 'warn');
    return null;
  }
  void deps.preload().catch(() => undefined);
  deps.onBeforeOpen();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  deps.runtime.sketchSelection.clear();
  deps.runtime.idleNodeController.clearSelection();
  return sketchId;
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
