import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CamStockSetup, ProjectDocument } from '@3da/core';
import type { CamOverlaySpec, CamStockBoxVisual } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CamToolpathResult, FinishingDraft } from './camFeature';
import type { CamFeatureModule } from './camLoader';
import { CamPanelsChrome, type CamPanelKind } from './CamPanelsChrome';
import {
  buildCamRailActions,
  resolveFinishingDraft,
  toIndexedMeshes,
  useCamRunHandlers,
  useCamSaveHandlers,
} from './camSessionHelpers';

export type CamSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useCamState(deps: CamSessionDeps) {
  const { runtime, doc, meshes, showToast } = deps;
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<CamFeatureModule | null>(null);
  const [panel, setPanel] = useState<CamPanelKind>('none');
  const [setupDraft, setSetupDraft] = useState<CamStockSetup | null>(null);
  const [finishingDraft, setFinishingDraft] = useState<FinishingDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [result, setResult] = useState<CamToolpathResult | null>(null);
  const [ncText, setNcText] = useState<string | null>(null);

  const opsDeps = {
    runtime,
    doc,
    meshes,
    feature,
    setFeature,
    setupDraft,
    setSetupDraft,
    finishingDraft,
    setFinishingDraft,
    setPanel,
    setBusy,
    setProgressText,
    setResult,
    ncText,
    setNcText,
    showToast,
  };
  const saves = useCamSaveHandlers(opsDeps);
  const runs = useCamRunHandlers(opsDeps, saves.ensureLoaded, saves.openPanel);
  return {
    active,
    setActive,
    feature,
    panel,
    setPanel,
    setupDraft,
    setSetupDraft,
    finishingDraft,
    setFinishingDraft,
    busy,
    setBusy,
    progressText,
    result,
    ncText,
    ...saves,
    ...runs,
  };
}

function renderCamChrome(
  s: ReturnType<typeof useCamState>,
  doc: ProjectDocument,
  stockPreview: CamStockBoxVisual | null,
): ReactNode {
  const camProject = s.feature ? s.feature.resolveCamProject(doc) : null;
  const tools = camProject?.tools ?? [];
  return (
    <CamPanelsChrome
      active={s.active}
      panel={s.panel}
      setupDraft={s.setupDraft}
      stockPreview={stockPreview}
      tools={tools}
      selectedToolId={s.finishingDraft?.toolId ?? tools[0]?.id ?? 'tool-ball-3'}
      finishingDraft={s.finishingDraft}
      busy={s.busy}
      progressText={s.progressText}
      result={s.result}
      ncText={s.ncText}
      onChangeSetup={(p) => {
        s.setSetupDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onApplySetup={s.onApplySetup}
      onSelectTool={(id) => {
        s.setFinishingDraft((c) => (c ? { ...c, toolId: id } : c));
      }}
      onSaveTool={s.onSaveTool}
      onChangeFinishing={(p) => {
        s.setFinishingDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onGenerateFinishing={() => {
        void s.onGenerateFinishing();
      }}
      onExportNc={s.onExportNc}
      onClosePanel={() => {
        s.setPanel('none');
      }}
    />
  );
}

/** Lazily loads and coordinates CAM Mode state, worker jobs, viewport overlay, and dialogs. */
export function useCamSession(deps: CamSessionDeps) {
  const s = useCamState(deps);
  const { runtime, doc, meshes } = deps;
  const { active, setActive, feature, panel, setPanel, setupDraft, setSetupDraft } = s;
  const { setFinishingDraft, setBusy, ensureLoaded } = s;

  const enter = useCallback(async () => {
    setActive(true);
    const mod = await ensureLoaded();
    const camData = mod.resolveCamProject(runtime.store.getDocument());
    setSetupDraft(camData.setup);
    setFinishingDraft((cur) => resolveFinishingDraft(mod, camData, cur));
  }, [ensureLoaded, runtime.store, setActive, setFinishingDraft, setSetupDraft]);

  const exit = useCallback(() => {
    setActive(false);
    setPanel('none');
    setBusy(false);
  }, [setActive, setBusy, setPanel]);

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'cam-session',
        modeId: 'cam',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, runtime.modeHost],
  );

  const camProject = useMemo(
    () => (feature ? feature.resolveCamProject(doc) : null),
    [doc, feature],
  );
  const stockPreview: CamStockBoxVisual | null = useMemo(() => {
    if (!active || !feature || !camProject) return null;
    return feature.computeStockBox(
      feature.computeBodiesBoundsMm(toIndexedMeshes(meshes)),
      setupDraft ?? camProject.setup,
    );
  }, [active, camProject, feature, meshes, setupDraft]);

  const overlay: CamOverlaySpec | null = useMemo(
    () =>
      active && stockPreview ? { stock: stockPreview, segments: s.result?.segments ?? [] } : null,
    [active, s.result, stockPreview],
  );

  const railActions = useMemo(
    () =>
      buildCamRailActions({
        panel,
        hasNc: s.ncText !== null,
        onOpenSetup: () => {
          void s.openPanel('setup');
        },
        onOpenTools: () => {
          void s.openPanel('tools');
        },
        onOpenFinishing: () => {
          void s.openPanel('finishing');
        },
        onPost: s.onExportNc,
      }),
    [panel, s],
  );

  const panelChrome = renderCamChrome(s, doc, stockPreview);

  return { active, panel, enter, exit, overlay, railActions, panelChrome, ncText: s.ncText };
}

export type CamSession = ReturnType<typeof useCamSession>;

export function withCamScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, cam: CamSession): T {
  if (!cam.active) return screenProps;
  return {
    ...screenProps,
    uiMode: 'cam',
    modeActions: cam.railActions,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || cam.panel !== 'none',
    viewChrome: (
      <>
        {screenProps.viewChrome}
        {cam.panelChrome}
      </>
    ),
  };
}
