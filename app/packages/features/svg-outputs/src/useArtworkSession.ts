import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeatureHostContext, NodeId, ToolEvent } from '@3da/core';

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

export type ArtworkSessionArgs<TDraft extends { readonly sketchId: string }, TMod> = {
  readonly host: FeatureHostContext;
  readonly activeSketchId: string | null;
  readonly onBeforeOpen: () => void;
  readonly onClearSelection: () => void;
  readonly missingSketchMessage: string;
  readonly loadErrorMessage: string;
  readonly getLoadedMod: () => TMod | null;
  readonly loadMod: () => Promise<unknown>;
  readonly commitLoadMod?: (() => Promise<TMod>) | undefined;
  readonly createInitialDraft: (sketchId: NodeId) => TDraft;
  readonly canCommit: (draft: TDraft) => boolean;
  readonly commitWithMod: (mod: TMod, draft: TDraft, clear: () => void) => void;
  readonly onTapDraft: (
    draft: TDraft,
    event: ToolEvent,
    updateDraft: (patch: Partial<TDraft>) => void,
  ) => boolean;
};

function useArtworkApplyAction<TDraft extends { readonly sketchId: string }, TMod>(args: {
  readonly host: FeatureHostContext;
  readonly draftRef: { readonly current: TDraft | null };
  readonly clear: () => void;
  readonly getLoadedMod: () => TMod | null;
  readonly loadMod: () => Promise<unknown>;
  readonly commitLoadMod?: (() => Promise<TMod>) | undefined;
  readonly canCommit: (draft: TDraft) => boolean;
  readonly commitWithMod: (mod: TMod, draft: TDraft, clear: () => void) => void;
  readonly loadErrorMessage: string;
}): () => void {
  const {
    host,
    draftRef,
    clear,
    getLoadedMod,
    loadMod,
    commitLoadMod,
    canCommit,
    commitWithMod,
    loadErrorMessage,
  } = args;
  const applyingRef = useRef(false);
  return useCallback(() => {
    const current = draftRef.current;
    if (!current || !canCommit(current)) return;
    const loaded = getLoadedMod();
    if (loaded) {
      commitWithMod(loaded, current, clear);
      return;
    }
    if (applyingRef.current) return;
    applyingRef.current = true;
    const loader = commitLoadMod ?? (loadMod as () => Promise<TMod>);
    void loader().then(
      (mod) => {
        applyingRef.current = false;
        if (draftRef.current !== null) commitWithMod(mod, draftRef.current, clear);
      },
      () => {
        applyingRef.current = false;
        host.toast.show(loadErrorMessage, 'warn');
      },
    );
  }, [
    canCommit,
    clear,
    commitLoadMod,
    commitWithMod,
    draftRef,
    getLoadedMod,
    host.toast,
    loadErrorMessage,
    loadMod,
  ]);
}

/** Feature-owned lifecycle controller shared across all `svg-outputs` sketch artwork tools. */
export function useArtworkSession<TDraft extends { readonly sketchId: string }, TMod>(
  args: ArtworkSessionArgs<TDraft, TMod>,
) {
  const {
    host,
    activeSketchId,
    onBeforeOpen,
    onClearSelection,
    missingSketchMessage,
    loadMod,
    createInitialDraft,
    onTapDraft,
  } = args;
  const st = useArtworkDraftState<TDraft>(activeSketchId);
  const { draftRef, setDraft, clear, updateDraft } = st;

  const open = useCallback(() => {
    const sketchId = host.document.getDocument().activeSketchId;
    if (!sketchId) {
      host.toast.show(missingSketchMessage, 'warn');
      return;
    }
    void loadMod().catch(() => undefined);
    onBeforeOpen();
    host.document.toolManager.deactivate({ force: 'discard' });
    onClearSelection();
    const next = createInitialDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [
    createInitialDraft,
    draftRef,
    host,
    loadMod,
    missingSketchMessage,
    onBeforeOpen,
    onClearSelection,
    setDraft,
  ]);

  const apply = useArtworkApplyAction({ ...args, draftRef, clear });
  const cancel = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);
  const onTap = useCallback(
    (event: ToolEvent): boolean =>
      draftRef.current ? onTapDraft(draftRef.current, event, updateDraft) : false,
    [draftRef, onTapDraft, updateDraft],
  );

  return { ...st, open, apply, cancel, onTap };
}
