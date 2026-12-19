import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import {
  setCamSavedSetupsCommand,
  type CamFixturePresetId,
  type CamPlateGridKind,
  type CamProjectData,
  type CamSetupRecord,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import type { CamSetupMetaPatch } from '../../../features/cam-mode/src/CamSetupPanel';
import type { CamFeatureModule } from './camLoader';
import type { AppRuntime } from '../runtime';

export type CamSetupMetaState = {
  readonly materialId: string;
  readonly fixturePreset: CamFixturePresetId;
  readonly flipAxis: 'off' | 'x' | 'y';
  readonly showPlateGrid: boolean;
  readonly plateGridKind: CamPlateGridKind;
  readonly clamps: string;
  readonly notes: string;
};

export const DEFAULT_SETUP_META: CamSetupMetaState = {
  materialId: 'plywood',
  fixturePreset: 'smw-and-vise',
  flipAxis: 'off',
  showPlateGrid: false,
  plateGridKind: 'inch-quarter-20',
  clamps: '',
  notes: '',
};

type CommitFn = (
  mod: CamFeatureModule,
  projectId: string,
  next: { readonly setups: readonly CamSetupRecord[]; readonly activeSetupId: string },
  nextSetup: CamStockSetup,
  nextOps?: CamSetupRecord['operations'],
) => void;

type SharedMutCtx = {
  readonly runtime: AppRuntime;
  readonly savedSetups: readonly CamSetupRecord[];
  readonly activeSetupId: string;
  readonly setupDraft: CamStockSetup | null;
  readonly setupMeta: CamSetupMetaState;
  readonly setSetupDraft: Dispatch<SetStateAction<CamStockSetup | null>>;
  readonly setSetupMeta: Dispatch<SetStateAction<CamSetupMetaState>>;
  readonly setSavedSetups: Dispatch<SetStateAction<readonly CamSetupRecord[]>>;
  readonly setActiveSetupId: Dispatch<SetStateAction<string>>;
  readonly ensureLoaded: () => Promise<CamFeatureModule>;
  readonly clearPreviews: () => void;
  readonly commitState: CommitFn;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function metaFromRecord(rec: CamSetupRecord): CamSetupMetaState {
  return {
    materialId: rec.materialId ?? 'plywood',
    fixturePreset: rec.fixturePreset ?? 'smw-and-vise',
    flipAxis: rec.flipAxis ?? 'off',
    showPlateGrid: rec.showPlateGrid ?? false,
    plateGridKind: rec.plateGridKind ?? 'inch-quarter-20',
    clamps: rec.clamps ?? '',
    notes: rec.notes ?? '',
  };
}

function buildSnapshot(setup: CamStockSetup, meta: CamSetupMetaState, doc: ProjectDocument) {
  return {
    setup,
    materialId: meta.materialId,
    fixturePreset: meta.fixturePreset,
    flipped: meta.flipAxis !== 'off',
    ...(meta.flipAxis !== 'off' ? { flipAxis: meta.flipAxis } : {}),
    showPlateGrid: meta.showPlateGrid,
    plateGridKind: meta.plateGridKind,
    clamps: meta.clamps,
    notes: meta.notes,
    operations: doc.cam?.operations ?? [],
  };
}

function useSaveAndSaveAsHandlers(ctx: SharedMutCtx) {
  const {
    runtime,
    savedSetups,
    activeSetupId,
    setupDraft,
    setupMeta,
    ensureLoaded,
    commitState,
    showToast,
  } = ctx;
  const onSaveSetup = useCallback(() => {
    if (!setupDraft) return;
    void ensureLoaded().then((mod) => {
      const curDoc = runtime.store.getDocument();
      const res = mod.saveActiveSetup(
        { setups: savedSetups, activeSetupId },
        buildSnapshot(setupDraft, setupMeta, curDoc),
      );
      if (!res.ok) {
        showToast(res.reason, 'warn');
        return;
      }
      commitState(mod, curDoc.id, res.state, setupDraft);
      showToast(`Saved setup "${res.target.name}"`);
    });
  }, [
    activeSetupId,
    commitState,
    ensureLoaded,
    runtime.store,
    savedSetups,
    setupDraft,
    setupMeta,
    showToast,
  ]);

  const onSaveSetupAs = useCallback(
    (name: string) => {
      if (!setupDraft) return;
      void ensureLoaded().then((mod) => {
        const curDoc = runtime.store.getDocument();
        const res = mod.saveSetupAs(
          { setups: savedSetups, activeSetupId },
          name,
          buildSnapshot(setupDraft, setupMeta, curDoc),
        );
        if (!res.ok) {
          showToast(res.reason, 'warn');
          return;
        }
        commitState(mod, curDoc.id, res.state, setupDraft);
        showToast(`Saved new setup "${res.target.name}"`);
      });
    },
    [
      activeSetupId,
      commitState,
      ensureLoaded,
      runtime.store,
      savedSetups,
      setupDraft,
      setupMeta,
      showToast,
    ],
  );

  return { onSaveSetup, onSaveSetupAs };
}

function useSelectAndDuplicateHandlers(ctx: SharedMutCtx) {
  const {
    runtime,
    savedSetups,
    activeSetupId,
    setSetupDraft,
    setSetupMeta,
    ensureLoaded,
    clearPreviews,
    commitState,
    showToast,
  } = ctx;
  const onSelectSavedSetup = useCallback(
    (targetId: string) => {
      void ensureLoaded().then((mod) => {
        const curDoc = runtime.store.getDocument();
        const res = mod.switchActiveSetup({ setups: savedSetups, activeSetupId }, targetId);
        if (!res.ok) {
          showToast(res.reason, 'warn');
          return;
        }
        setSetupDraft(res.target.setup);
        setSetupMeta(metaFromRecord(res.target));
        clearPreviews();
        commitState(mod, curDoc.id, res.state, res.target.setup, res.target.operations);
        showToast(`Loaded setup "${res.target.name}"`);
      });
    },
    [
      activeSetupId,
      clearPreviews,
      commitState,
      ensureLoaded,
      runtime.store,
      savedSetups,
      setSetupDraft,
      setSetupMeta,
      showToast,
    ],
  );

  const onDuplicateSetup = useCallback(
    (setupId: string) => {
      void ensureLoaded().then((mod) => {
        const curDoc = runtime.store.getDocument();
        const res = mod.duplicateSetup({ setups: savedSetups, activeSetupId }, setupId);
        if (!res.ok) {
          showToast(res.reason, 'warn');
          return;
        }
        setSetupDraft(res.target.setup);
        setSetupMeta(metaFromRecord(res.target));
        commitState(mod, curDoc.id, res.state, res.target.setup, res.target.operations);
        showToast(`Duplicated "${res.target.name}"`);
      });
    },
    [
      activeSetupId,
      commitState,
      ensureLoaded,
      runtime.store,
      savedSetups,
      setSetupDraft,
      setSetupMeta,
      showToast,
    ],
  );

  return { onSelectSavedSetup, onDuplicateSetup };
}

function useRenameAndDeleteHandlers(ctx: SharedMutCtx) {
  const {
    runtime,
    savedSetups,
    activeSetupId,
    setupDraft,
    setSetupDraft,
    setSetupMeta,
    setSavedSetups,
    setActiveSetupId,
    ensureLoaded,
    commitState,
    showToast,
  } = ctx;
  const onRenameSetup = useCallback(
    (setupId: string, name: string) => {
      void ensureLoaded().then((mod) => {
        const curDoc = runtime.store.getDocument();
        const res = mod.renameSetup({ setups: savedSetups, activeSetupId }, setupId, name);
        if (!res.ok) {
          showToast(res.reason, 'warn');
          return;
        }
        commitState(mod, curDoc.id, res.state, setupDraft ?? res.target.setup);
        showToast(`Renamed setup to "${res.target.name}"`);
      });
    },
    [activeSetupId, commitState, ensureLoaded, runtime.store, savedSetups, setupDraft, showToast],
  );

  const onDeleteSetup = useCallback(
    (setupId: string) => {
      void ensureLoaded().then((mod) => {
        const curDoc = runtime.store.getDocument();
        const res = mod.deleteSetup({ setups: savedSetups, activeSetupId }, setupId);
        if (!res.ok) {
          showToast(res.reason, 'warn');
          return;
        }
        const nextActive = res.state.setups.find((s) => s.id === res.state.activeSetupId);
        const nextSetup = nextActive?.setup ?? setupDraft;
        if (nextActive) {
          setSetupDraft(nextActive.setup);
          setSetupMeta(metaFromRecord(nextActive));
        }
        if (nextSetup) {
          commitState(mod, curDoc.id, res.state, nextSetup, nextActive?.operations);
        } else {
          setSavedSetups(res.state.setups);
          setActiveSetupId(res.state.activeSetupId);
          mod.persistSavedSetups(curDoc.id, res.state);
        }
        showToast(`Deleted setup "${res.target.name}"`);
      });
    },
    [
      activeSetupId,
      commitState,
      ensureLoaded,
      runtime.store,
      savedSetups,
      setActiveSetupId,
      setSavedSetups,
      setSetupDraft,
      setSetupMeta,
      setupDraft,
      showToast,
    ],
  );

  return { onRenameSetup, onDeleteSetup };
}

function useHydrateAndSync(deps: {
  readonly runtime: AppRuntime;
  readonly savedSetups: readonly CamSetupRecord[];
  readonly activeSetupId: string;
  readonly setupMeta: CamSetupMetaState;
  readonly setSavedSetups: Dispatch<SetStateAction<readonly CamSetupRecord[]>>;
  readonly setActiveSetupId: Dispatch<SetStateAction<string>>;
  readonly setSetupMeta: Dispatch<SetStateAction<CamSetupMetaState>>;
}) {
  const {
    runtime,
    savedSetups,
    activeSetupId,
    setupMeta,
    setSavedSetups,
    setActiveSetupId,
    setSetupMeta,
  } = deps;
  const commitState = useCallback<CommitFn>(
    (mod, projectId, next, nextSetup, nextOps) => {
      setSavedSetups(next.setups);
      setActiveSetupId(next.activeSetupId);
      mod.persistSavedSetups(projectId, next);
      runtime.store.dispatch(
        setCamSavedSetupsCommand({
          setup: nextSetup,
          setups: next.setups,
          activeSetupId: next.activeSetupId,
          ...(nextOps !== undefined ? { operations: nextOps } : {}),
        }),
      );
    },
    [runtime.store, setActiveSetupId, setSavedSetups],
  );
  const hydrateSavedSetups = useCallback(
    (curDoc: ProjectDocument, camData: CamProjectData, mod: CamFeatureModule): CamStockSetup => {
      const persistedOps = curDoc.cam?.operations ?? [];
      const init = mod.ensureSavedSetupsInitialized({
        projectId: curDoc.id,
        cam: { ...camData, operations: persistedOps },
      });
      setSavedSetups(init.setups);
      setActiveSetupId(init.activeSetupId);
      const activeRec = init.setups.find((s) => s.id === init.activeSetupId) ?? init.setups[0];
      if (!activeRec) return camData.setup;
      setSetupMeta(metaFromRecord(activeRec));
      if (init.migrated) {
        const nextOps = activeRec.operations ?? persistedOps;
        runtime.store.dispatch(
          setCamSavedSetupsCommand({
            setup: activeRec.setup,
            setups: init.setups,
            activeSetupId: init.activeSetupId,
            ...(nextOps.length > 0 ? { operations: nextOps } : {}),
          }),
        );
      }
      return activeRec.setup;
    },
    [runtime.store, setActiveSetupId, setSavedSetups, setSetupMeta],
  );
  const syncActiveOnApply = useCallback(
    (mod: CamFeatureModule, nextSetup: CamStockSetup) => {
      const curDoc = runtime.store.getDocument();
      const res = mod.saveActiveSetup(
        { setups: savedSetups, activeSetupId },
        buildSnapshot(nextSetup, setupMeta, curDoc),
      );
      if (res.ok) commitState(mod, curDoc.id, res.state, nextSetup);
      else mod.persistSavedSetups(curDoc.id, { setups: savedSetups, activeSetupId });
    },
    [activeSetupId, commitState, runtime.store, savedSetups, setupMeta],
  );
  return { commitState, hydrateSavedSetups, syncActiveOnApply };
}

export function useCamSavedSetupsHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly setupDraft: CamStockSetup | null;
  readonly setSetupDraft: Dispatch<SetStateAction<CamStockSetup | null>>;
  readonly ensureLoaded: () => Promise<CamFeatureModule>;
  readonly clearPreviews: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const [savedSetups, setSavedSetups] = useState<readonly CamSetupRecord[]>([]);
  const [activeSetupId, setActiveSetupId] = useState<string>('');
  const [setupMeta, setSetupMeta] = useState<CamSetupMetaState>(DEFAULT_SETUP_META);
  const onChangeSetupMeta = useCallback((patch: CamSetupMetaPatch) => {
    setSetupMeta((cur) => ({
      materialId: patch.materialId ?? cur.materialId,
      fixturePreset: patch.fixturePreset ?? cur.fixturePreset,
      flipAxis: patch.flipAxis ?? cur.flipAxis,
      showPlateGrid: patch.showPlateGrid ?? cur.showPlateGrid,
      plateGridKind: patch.plateGridKind ?? cur.plateGridKind,
      clamps: patch.clamps ?? cur.clamps,
      notes: patch.notes ?? cur.notes,
    }));
  }, []);
  const lifecycle = useHydrateAndSync({
    runtime: deps.runtime,
    savedSetups,
    activeSetupId,
    setupMeta,
    setSavedSetups,
    setActiveSetupId,
    setSetupMeta,
  });
  const ctx: SharedMutCtx = {
    runtime: deps.runtime,
    savedSetups,
    activeSetupId,
    setupDraft: deps.setupDraft,
    setupMeta,
    setSetupDraft: deps.setSetupDraft,
    setSetupMeta,
    setSavedSetups,
    setActiveSetupId,
    ensureLoaded: deps.ensureLoaded,
    clearPreviews: deps.clearPreviews,
    commitState: lifecycle.commitState,
    showToast: deps.showToast,
  };
  return {
    savedSetups,
    activeSetupId,
    setupMeta,
    hydrateSavedSetups: lifecycle.hydrateSavedSetups,
    onChangeSetupMeta,
    syncActiveOnApply: lifecycle.syncActiveOnApply,
    ...useSaveAndSaveAsHandlers(ctx),
    ...useSelectAndDuplicateHandlers(ctx),
    ...useRenameAndDeleteHandlers(ctx),
    projectId: deps.doc.id,
  };
}
