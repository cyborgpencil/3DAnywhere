import { useMemo, useRef } from 'react';
import {
  useMeshModeSession as useFeatureMeshModeSession,
  type MeshModeSessionBridge,
} from '../../../features/mesh-mode/src/useMeshModeSession';
import { requireLoadedFeature } from '../featureHost/createAppFeatureHost';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import {
  getImportedBodies,
  subscribeImportedBodies,
  type ImportedBodyRecord,
} from '../files/importRegistry';
import {
  useMeshChromeRenderer,
  useMeshKeyboardShortcuts,
  useMeshRailActions,
  type MeshModeSessionDeps,
} from './meshChromeHandlers';
import {
  getLoadedMeshModeFeature,
  loadMeshModeFeature,
  type MeshModeFeatureModule,
} from './meshModeLoader';
import { getMeshRegistryRevision, getMeshStore, subscribeMeshes } from './meshRegistry';
import { parseMeshBodyId } from './meshHandleIds';

export type { MeshModeSessionDeps } from './meshChromeHandlers';

function useMeshBridge(deps: MeshModeSessionDeps) {
  const { runtime, modelUi, showToast } = deps;
  return useMemo<MeshModeSessionBridge<ImportedBodyRecord, MeshModeFeatureModule>>(
    () => ({
      loadFeature: loadMeshModeFeature,
      getLoadedFeature: getLoadedMeshModeFeature,
      subscribeMeshes,
      getMeshRegistryRevision,
      getMeshFromStore: (rev, meshRef) => getMeshStore(rev).get(meshRef),
      subscribeImportedBodies,
      getImportedBodies,
      parseMeshBodyId,
      ensureMeshBooleanWorkerRegistered: (mod) => {
        mod.ensureMeshBooleanWorkerRegistered(runtime, mod.MESH_BOOLEAN_JOB_KIND);
      },
      commitBooleanMeshResult: (mod, args) => {
        mod.commitBooleanMeshResult({ runtime, showToast, ...args });
      },
      applyMeshDeleteAction: (mod, args) => {
        mod.applyMeshDeleteAction({
          runtime,
          setSelectedSolids: modelUi.setSelectedSolids,
          showToast,
          ...args,
        });
      },
      switchMeshSelectMode: (mod, args) => {
        mod.switchMeshSelectMode({ modelUi, ...args });
      },
      handleMeshTapHits: (mod, args) => {
        mod.handleMeshTapHits({
          ...(args as Omit<
            Parameters<MeshModeFeatureModule['handleMeshTapHits']>[0],
            'setSelectedSolids'
          >),
          setSelectedSolids: modelUi.setSelectedSolids,
        });
      },
      runBooleanWorker: (key, input, onProgress) => {
        const mod = requireLoadedFeature(getLoadedMeshModeFeature(), 'Mesh Mode');
        return mod.createMeshBooleanRunner(runtime.compute).run(key, input, (p) => {
          onProgress(p.done, p.total);
        });
      },
      getSelectMode: () => modelUi.selectMode,
      setSelectMode: (mode) => {
        modelUi.onSelectMode(mode);
      },
      getBuiltMeshes: () => modelUi.builtMeshes ?? [],
    }),
    [modelUi, runtime, showToast],
  );
}

/** App wrapper hosting the lazily loaded feature-owned Mesh Mode (`Alt+3`) session. */
export function useMeshModeSession(deps: MeshModeSessionDeps) {
  const { runtime, doc, modelUi, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const altKeyRef = useRef(false);
  const bridge = useMeshBridge(deps);

  const core = useFeatureMeshModeSession({
    host,
    doc,
    selectedSolids: modelUi.selectedSolids,
    altKeyRef,
    bridge,
  });

  useMeshKeyboardShortcuts({
    active: core.s.active,
    feature: core.s.feature,
    activeTool: core.s.activeTool,
    activeBody: core.d.activeBody,
    activeMesh: core.d.activeMesh,
    selectedFacesCount: core.d.selectedIds.faces.length,
    modelUi,
    altKeyRef,
    onOpenAdd: () => {
      core.s.setActiveTool('add');
    },
    onOpenExtrude: () => {
      core.s.setActiveTool('extrude');
    },
    onOpenMerge: () => {
      core.s.setActiveTool('merge');
    },
    onDelete: core.deleteSelected,
    onCloseTool: () => {
      core.s.setActiveTool(null);
    },
    onToggleTab: core.toggleTab,
  });

  const railActions = useMeshRailActions(core.s, core.d, core.deleteSelected, () => {
    core.boolRunner.setError(null);
    core.s.setActiveTool('boolean');
  });

  const renderChrome = useMeshChromeRenderer(
    deps,
    core.s,
    core.d,
    core.boolRunner,
    core.relief,
    core.exit,
    core.effectiveTargetId,
    core.effectiveToolId,
  );

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'mesh-mode-session',
    featureId: 'mesh-mode',
    modeId: 'mesh',
    lazy: true,
    isActive: () => core.s.active,
  });

  return {
    active: core.s.active,
    activeTool: core.s.activeTool,
    activeBody: core.d.activeBody,
    toolPreview: core.toolPreview,
    railActions,
    enter: core.enter,
    exit: core.exit,
    viewportSolids: core.viewportSolids,
    onSelectModeConvert: core.onSelectModeConvert,
    onSelectHits: core.onSelectHits,
    renderChrome,
  };
}

export type MeshModeSession = ReturnType<typeof useMeshModeSession>;
