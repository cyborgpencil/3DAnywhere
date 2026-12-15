import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FeatureHostContext, MoveFeature, NodeId, ProjectDocument } from '@3da/core';
import { isEmptyMoveSelection } from './selection';
import type { MoveSelection } from './types';

export type MoveSessionBridge<TMod, TDraft> = {
  readonly zeroDraft: TDraft;
  readonly getLoadedFeature: () => TMod | null;
  readonly loadFeature: () => Promise<TMod>;
  readonly seedSketchEntityIds: (doc: ProjectDocument) => readonly NodeId[];
  readonly readSelection: (doc: ProjectDocument, entityIds: readonly NodeId[]) => MoveSelection;
  readonly draftFromFeature: (feature: MoveFeature) => TDraft;
  readonly executeApply: (close: () => void) => void;
};

export type MoveSessionCoreState<TDraft> = {
  readonly open: boolean;
  readonly editingFeature: MoveFeature | null;
  readonly planeUnlocked: boolean;
  readonly blocked: string | null;
  readonly openRef: { current: boolean };
  readonly applyingRef: { current: boolean };
  readonly editingFeatureRef: { current: MoveFeature | null };
  readonly planeUnlockedRef: { current: boolean };
  readonly setOpen: (v: boolean) => void;
  readonly setEditingFeature: (f: MoveFeature | null) => void;
  readonly setPlaneUnlocked: (v: boolean | ((p: boolean) => boolean)) => void;
  readonly setBlocked: (v: string | null) => void;
  readonly setEntityIds: (ids: readonly NodeId[]) => void;
  readonly setDraft: (d: TDraft) => void;
};

export function useMoveLoadedModule<TMod>(
  open: boolean,
  getLoadedFeature: () => TMod | null,
  loadFeature: () => Promise<TMod>,
): TMod | null {
  const [loadedMod, setLoadedMod] = useState<TMod | null>(() => getLoadedFeature());
  useEffect(() => {
    if (!open || loadedMod !== null) return;
    void loadFeature().then(
      (mod) => {
        setLoadedMod(mod);
      },
      () => undefined,
    );
  }, [loadFeature, loadedMod, open]);
  return loadedMod ?? getLoadedFeature();
}

function useMoveClose<TDraft>(st: MoveSessionCoreState<TDraft>, zeroDraft: TDraft) {
  return useCallback(() => {
    st.openRef.current = false;
    st.applyingRef.current = false;
    st.editingFeatureRef.current = null;
    st.setEditingFeature(null);
    st.setOpen(false);
    st.setBlocked(null);
    st.setEntityIds([]);
    st.setDraft(zeroDraft);
    st.setPlaneUnlocked(false);
  }, [st, zeroDraft]);
}

function useMoveStartAndEdit<TMod, TDraft>(
  host: FeatureHostContext,
  st: MoveSessionCoreState<TDraft>,
  bridge: MoveSessionBridge<TMod, TDraft>,
) {
  const start = useCallback(() => {
    if (st.openRef.current) return;
    if (host.document.toolManager.deactivate().status === 'needs-apply-or-discard') {
      host.toast.show('Finish or cancel the tool first', 'warn');
      return;
    }
    const doc = host.document.getDocument();
    const seed = bridge.seedSketchEntityIds(doc);
    if (isEmptyMoveSelection(bridge.readSelection(doc, seed))) {
      host.toast.show('Select something to move', 'warn');
      return;
    }
    void bridge.loadFeature().catch(() => undefined);
    st.editingFeatureRef.current = null;
    st.setEditingFeature(null);
    st.setEntityIds(seed);
    st.setDraft(bridge.zeroDraft);
    st.setPlaneUnlocked(false);
    st.setBlocked(null);
    st.openRef.current = true;
    st.setOpen(true);
  }, [bridge, host.document, host.toast, st]);

  const openEdit = useCallback(
    (feature: MoveFeature) => {
      if (host.document.toolManager.deactivate().status === 'needs-apply-or-discard') {
        host.toast.show('Finish or cancel the tool first', 'warn');
        return;
      }
      void bridge.loadFeature().catch(() => undefined);
      st.editingFeatureRef.current = feature;
      st.setEditingFeature(feature);
      st.setEntityIds(feature.targetKind === 'entity' ? [...feature.targetIds] : []);
      st.setDraft(bridge.draftFromFeature(feature));
      st.setPlaneUnlocked(feature.targetKind === 'sketch');
      st.setBlocked(null);
      st.openRef.current = true;
      st.setOpen(true);
    },
    [bridge, host.document.toolManager, host.toast, st],
  );

  return { start, openEdit };
}

/** Feature-owned Move state, lifecycle, and module loader using `FeatureHostContext`. */
export function useMoveSessionCore<TMod>(deps: {
  readonly host: FeatureHostContext;
  readonly getLoadedFeature: () => TMod | null;
  readonly loadFeature: () => Promise<TMod>;
}) {
  const { host, getLoadedFeature, loadFeature } = deps;
  const doc = useSyncExternalStore(host.document.store.subscribe, host.document.store.getDocument);
  const [open, setOpen] = useState(false);
  const [editingFeature, setEditingFeature] = useState<MoveFeature | null>(null);
  const [planeUnlocked, setPlaneUnlocked] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const openRef = useRef(false);
  const applyingRef = useRef(false);
  const editingFeatureRef = useRef<MoveFeature | null>(null);
  const planeUnlockedRef = useRef(false);
  planeUnlockedRef.current = planeUnlocked;
  const modForPreview = useMoveLoadedModule(open, getLoadedFeature, loadFeature);
  return {
    doc,
    open,
    setOpen,
    editingFeature,
    setEditingFeature,
    planeUnlocked,
    setPlaneUnlocked,
    blocked,
    setBlocked,
    openRef,
    applyingRef,
    editingFeatureRef,
    planeUnlockedRef,
    modForPreview,
    togglePlaneUnlock: useCallback(() => {
      setPlaneUnlocked((v) => !v);
    }, []),
    clearBlocked: useCallback(() => {
      setBlocked(null);
    }, []),
  };
}

/** Binds feature-owned Move start/openEdit/apply/cancel lifecycle once draft & picks exist. */
export function useMoveSessionLifecycle<TMod, TDraft>(deps: {
  readonly host: FeatureHostContext;
  readonly state: MoveSessionCoreState<TDraft>;
  readonly bridge: MoveSessionBridge<TMod, TDraft>;
}) {
  const { host, state, bridge } = deps;
  const close = useMoveClose(state, bridge.zeroDraft);
  const { start, openEdit } = useMoveStartAndEdit(host, state, bridge);
  const apply = useCallback(() => {
    bridge.executeApply(close);
  }, [bridge, close]);
  const cancel = useCallback((): boolean => {
    if (!state.openRef.current) return false;
    close();
    return true;
  }, [close, state.openRef]);
  return { start, openEdit, apply, cancel };
}
