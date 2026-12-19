import type { ReactElement } from 'react';
import type {
  CamFixturePresetId,
  CamOperation,
  CamPlateGridKind,
  CamPostFlavor,
  CamProbeMacroKind,
  CamSetupRecord,
  CamStockBox,
  CamStockSetup,
  CamTool,
} from '@3da/core';
import type { CamSetupMetaPatch } from '../../../features/cam-mode/src/CamSetupPanel';
import type {
  Cam25dDraft,
  Cam4AxisDraft,
  CamDrillHole,
  CamLaserDraft,
  CamMeshIntakeAnalysis,
  CamRotaryToolpathResult,
  CamToolpathResult,
  CylinderSimulationResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  FlowlineFaceOption,
  FlowlineGuideOption,
  FlowlinePickTarget,
  LaserSimulationResult,
  LaserToolpathOutput,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import { getLoadedCamFeature, type CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './camPanelTypes';

export type { CamPanelKind };

export type CamPanelsChromeProps = {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly camV2Enabled?: boolean | undefined;
  readonly camThreadMillEnabled?: boolean | undefined;
  readonly meshIntake?: CamMeshIntakeAnalysis | null | undefined;
  readonly projectName?: string | undefined;
  readonly setupDraft: CamStockSetup | null;
  readonly stockPreview: CamStockBox | null;
  readonly tools: readonly CamTool[];
  readonly sketches?: readonly { readonly id: string; readonly name: string }[] | undefined;
  readonly operations?: readonly CamOperation[] | undefined;
  readonly currentGeometryHash: string;
  readonly selectedToolId: string;
  readonly finishingDraft: FinishingDraft | null;
  readonly flowlineFaces?: readonly FlowlineFaceOption[] | undefined;
  readonly flowlineGuides?: readonly FlowlineGuideOption[] | undefined;
  readonly flowlinePickTarget?: FlowlinePickTarget | undefined;
  readonly onFlowlinePickTarget?: ((target: FlowlinePickTarget) => void) | undefined;
  readonly roughingDraft: RoughingDraft | null;
  readonly drillingDraft: DrillingDraft | null;
  readonly draft25d: Cam25dDraft | null;
  readonly draft4Axis?: Cam4AxisDraft | null | undefined;
  readonly laserDraft?: CamLaserDraft | null | undefined;
  readonly laserResult?: LaserToolpathOutput | null | undefined;
  readonly laserSimResult?: LaserSimulationResult | null | undefined;
  readonly lastLaserExportLabel?: string | null | undefined;
  readonly detectedHoles: readonly CamDrillHole[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly rotaryResult?: CamRotaryToolpathResult | null | undefined;
  readonly cylSimResult?: CylinderSimulationResult | null | undefined;
  readonly drillResult: DrillingToolpathResult | null;
  readonly ncText: string | null;
  readonly simProgress01: number;
  readonly simPlaying: boolean;
  readonly simSpeed?: number | undefined;
  readonly onChangeSimSpeed?: ((speed: number) => void) | undefined;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly onToggleShowMillHead?: ((show: boolean) => void) | undefined;
  readonly cylProgress01?: number | undefined;
  readonly cylPlaying?: boolean | undefined;
  readonly onScrubCylSim?: ((p01: number) => void) | undefined;
  readonly onTogglePlayCylSim?: (() => void) | undefined;
  readonly simResult: StockSimulationResult | null;
  readonly onChangeSetup: (patch: Partial<CamStockSetup>) => void;
  readonly onApplySetup: () => void;
  readonly savedSetups?: readonly CamSetupRecord[] | undefined;
  readonly activeSetupId?: string | undefined;
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipAxis?: 'off' | 'x' | 'y' | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
  readonly onSelectSavedSetup?: ((id: string) => void) | undefined;
  readonly onSaveSetup?: (() => void) | undefined;
  readonly onSaveSetupAs?: ((name: string) => void) | undefined;
  readonly onDuplicateSetup?: ((id: string) => void) | undefined;
  readonly onRenameSetup?: ((id: string, name: string) => void) | undefined;
  readonly onDeleteSetup?: ((id: string) => void) | undefined;
  readonly onChangeSetupMeta?: ((patch: CamSetupMetaPatch) => void) | undefined;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onDeleteTool?: ((toolId: string) => void) | undefined;
  readonly onImportTools: (tools: readonly CamTool[]) => void;
  readonly onChange25d: (patch: Partial<Cam25dDraft>) => void;
  readonly onGenerate25d: () => void;
  readonly onChange4Axis?: ((patch: Partial<Cam4AxisDraft>) => void) | undefined;
  readonly onGenerate4Axis?: (() => void) | undefined;
  readonly onRunCylinderSim?: (() => void) | undefined;
  readonly onChangeLaser?: ((patch: Partial<CamLaserDraft>) => void) | undefined;
  readonly onGenerateLaser?: (() => void) | undefined;
  readonly onSimulateLaser?: ((progress01?: number) => void) | undefined;
  readonly onDownloadTmpGcode?: (() => void) | undefined;
  readonly onDownloadFrameGcode?: (() => void) | undefined;
  readonly onChangeFinishing: (patch: Partial<FinishingDraft>) => void;
  readonly onGenerateFinishing: () => void;
  readonly onChangeRoughing: (patch: Partial<RoughingDraft>) => void;
  readonly onGenerateRoughing: () => void;
  readonly onChangeDrilling: (patch: Partial<DrillingDraft>) => void;
  readonly onGenerateDrilling: () => void;
  readonly onToggleOpSuppressed: (opId: string) => void;
  readonly onRecalcOp: (op: CamOperation) => void;
  readonly onDeleteOp: (opId: string) => void;
  readonly onChangePostDialect: (dialect: CamPostFlavor) => void;
  readonly onEmitProbeNc?: ((nc: string, macroKind: CamProbeMacroKind) => void) | undefined;
  readonly onScrubSim: (p01: number) => void;
  readonly onTogglePlaySim: () => void;
  readonly onRunSim: () => void;
  readonly onRunSimNc?: (() => void) | undefined;
  readonly onCleanStockView?: (() => void) | undefined;
  readonly onExportNc: () => void;
  readonly onShareNc?: (() => void) | undefined;
  readonly onOpenPost: () => void;
  readonly onOpen25d: () => void;
  readonly onOpenController?: (() => void) | undefined;
  readonly onClosePanel: () => void;
};

function renderOpsPanel(mod: CamFeatureModule, p: CamPanelsChromeProps): ReactElement | null {
  if (p.panel === 'ops25d' && p.draft25d) {
    const { Cam25dPanel } = mod;
    return (
      <Cam25dPanel
        draft={p.draft25d}
        tools={p.tools}
        sketches={p.sketches}
        busy={p.busy}
        progressText={p.progressText}
        result={p.result}
        ncText={p.ncText}
        camV2Enabled={p.camV2Enabled}
        camThreadMillEnabled={p.camThreadMillEnabled}
        onChange={p.onChange25d}
        onGenerate={p.onGenerate25d}
        onOpenPost={p.onOpenPost}
        onClose={p.onClosePanel}
      />
    );
  }
  if (p.panel === 'roughing' && p.roughingDraft) {
    const { CamRoughingPanel } = mod;
    return (
      <CamRoughingPanel
        draft={p.roughingDraft}
        tools={p.tools}
        busy={p.busy}
        result={p.result}
        ncText={p.ncText}
        camV2Enabled={p.camV2Enabled}
        meshIntake={p.meshIntake}
        onChange={p.onChangeRoughing}
        onGenerate={p.onGenerateRoughing}
        onExportNc={p.onExportNc}
        onClose={p.onClosePanel}
      />
    );
  }
  if (p.panel === 'drilling' && p.drillingDraft) {
    const { CamDrillingPanel } = mod;
    return (
      <CamDrillingPanel
        draft={p.drillingDraft}
        tools={p.tools}
        detectedHoles={p.detectedHoles}
        busy={p.busy}
        result={p.drillResult}
        ncText={p.ncText}
        onChange={p.onChangeDrilling}
        onGenerate={p.onGenerateDrilling}
        onClose={p.onClosePanel}
      />
    );
  }
  return renderSimOpsAndPostPanels(mod, p);
}

function renderPostPanel(mod: CamFeatureModule, p: CamPanelsChromeProps): ReactElement | null {
  if (p.panel !== 'post' || !p.setupDraft || !p.stockPreview) return null;
  const { CamPostExportPanel } = mod;
  return (
    <CamPostExportPanel
      setup={p.setupDraft}
      stock={p.stockPreview}
      projectName={p.projectName}
      tools={p.tools}
      operations={p.operations ?? []}
      ncText={p.ncText}
      estimatedMinutes={p.result?.estMinutes}
      simWarnings={p.camV2Enabled ? p.simResult?.warnings : undefined}
      onChangeDialect={p.onChangePostDialect}
      onToggleOperation={p.onToggleOpSuppressed}
      onEmitProbeNc={p.onEmitProbeNc}
      onSendToCarvera={p.onOpenController}
      onShareNc={p.onShareNc}
      onDownloadNc={p.onExportNc}
      onClose={p.onClosePanel}
    />
  );
}

function renderRotaryAndPostPanels(
  mod: CamFeatureModule,
  p: CamPanelsChromeProps,
): ReactElement | null {
  if (
    p.panel === 'laser' &&
    p.laserDraft &&
    p.onChangeLaser &&
    p.onGenerateLaser &&
    p.onSimulateLaser &&
    p.onDownloadTmpGcode &&
    p.onDownloadFrameGcode
  ) {
    const { CamLaserPanel } = mod;
    return (
      <CamLaserPanel
        draft={p.laserDraft}
        busy={p.busy}
        result={p.laserResult ?? null}
        simResult={p.laserSimResult ?? null}
        lastExportLabel={p.lastLaserExportLabel ?? null}
        onChange={p.onChangeLaser}
        onGenerate={p.onGenerateLaser}
        onSimulate={p.onSimulateLaser}
        onDownloadTmpGcode={p.onDownloadTmpGcode}
        onDownloadFrameGcode={p.onDownloadFrameGcode}
        onClose={p.onClosePanel}
      />
    );
  }
  if (
    p.panel === 'rotary' &&
    p.draft4Axis &&
    p.onChange4Axis &&
    p.onGenerate4Axis &&
    p.onRunCylinderSim
  ) {
    const { Cam4AxisPanel } = mod;
    return (
      <Cam4AxisPanel
        draft={p.draft4Axis}
        tools={p.tools}
        busy={p.busy}
        result={p.rotaryResult ?? null}
        cylSimResult={p.cylSimResult ?? null}
        onChange={p.onChange4Axis}
        onGenerate={p.onGenerate4Axis}
        onRunCylinderSim={p.onRunCylinderSim}
        progress01={p.cylProgress01}
        playing={p.cylPlaying}
        speed={p.simSpeed}
        onScrub={p.onScrubCylSim}
        onTogglePlay={p.onTogglePlayCylSim}
        onChangeSpeed={p.onChangeSimSpeed}
        onClose={p.onClosePanel}
      />
    );
  }
  return renderPostPanel(mod, p);
}

function renderSimOpsAndPostPanels(
  mod: CamFeatureModule,
  p: CamPanelsChromeProps,
): ReactElement | null {
  if (p.panel === 'simulate') {
    const { CamSimulationPanel } = mod;
    return (
      <CamSimulationPanel
        progress01={p.simProgress01}
        playing={p.simPlaying}
        hasToolpath={(p.result?.segments.length ?? 0) > 0}
        hasNc={Boolean(p.ncText)}
        busy={p.busy}
        simResult={p.simResult}
        onScrub={p.onScrubSim}
        onTogglePlay={p.onTogglePlaySim}
        speed={p.simSpeed}
        onChangeSpeed={p.onChangeSimSpeed}
        showMillHeadAndHolder={p.showMillHeadAndHolder}
        onToggleShowMillHead={p.onToggleShowMillHead}
        onRunSim={p.onRunSim}
        onRunSimNc={p.camV2Enabled ? p.onRunSimNc : undefined}
        onCleanView={p.onCleanStockView}
        onClose={p.onClosePanel}
      />
    );
  }
  if (p.panel === 'ops' && p.setupDraft && p.stockPreview) {
    const { CamOpsPanel } = mod;
    return (
      <CamOpsPanel
        setup={p.setupDraft}
        stock={p.stockPreview}
        tools={p.tools}
        operations={p.operations ?? []}
        currentGeometryHash={p.currentGeometryHash}
        busy={p.busy}
        onToggleSuppressed={p.onToggleOpSuppressed}
        onRecalcOp={p.onRecalcOp}
        onDeleteOp={p.onDeleteOp}
        onAdd25dOp={p.onOpen25d}
        onOpenPost={p.onOpenPost}
        onClose={p.onClosePanel}
      />
    );
  }
  return renderRotaryAndPostPanels(mod, p);
}

function renderSetupPanel(mod: CamFeatureModule, p: CamPanelsChromeProps): ReactElement | null {
  if (!p.setupDraft || !p.stockPreview) return null;
  const { CamSetupPanel } = mod;
  return (
    <CamSetupPanel
      setup={p.setupDraft}
      stockPreview={p.stockPreview}
      projectName={p.projectName}
      tools={p.tools}
      operations={p.operations}
      savedSetups={p.savedSetups}
      activeSetupId={p.activeSetupId}
      materialId={p.materialId}
      fixturePreset={p.fixturePreset}
      flipAxis={p.flipAxis}
      showPlateGrid={p.showPlateGrid}
      plateGridKind={p.plateGridKind}
      clamps={p.clamps}
      notes={p.notes}
      onSelectSavedSetup={p.onSelectSavedSetup}
      onSaveSetup={p.onSaveSetup}
      onSaveSetupAs={p.onSaveSetupAs}
      onDuplicateSetup={p.onDuplicateSetup}
      onRenameSetup={p.onRenameSetup}
      onDeleteSetup={p.onDeleteSetup}
      onChangeMeta={p.onChangeSetupMeta}
      onChange={p.onChangeSetup}
      onApply={p.onApplySetup}
      onCancel={p.onClosePanel}
    />
  );
}

/** Renders whichever CAM Mode dialog is open using the already-loaded lazy chunk. */
export function CamPanelsChrome(props: CamPanelsChromeProps): ReactElement | null {
  const mod = getLoadedCamFeature();
  if (!props.active || !mod || props.panel === 'none') return null;
  if (props.panel === 'setup') return renderSetupPanel(mod, props);
  if (props.panel === 'tools') {
    const { CamToolLibraryPanel } = mod;
    return (
      <CamToolLibraryPanel
        tools={props.tools}
        operations={props.operations}
        selectedToolId={props.selectedToolId}
        onSelectTool={props.onSelectTool}
        onSaveTool={props.onSaveTool}
        onDeleteTool={props.onDeleteTool}
        onImportTools={props.onImportTools}
        onClose={props.onClosePanel}
      />
    );
  }
  if (props.panel === 'finishing' && props.finishingDraft) {
    const { CamFinishingPanel } = mod;
    return (
      <CamFinishingPanel
        draft={props.finishingDraft}
        tools={props.tools}
        busy={props.busy}
        progressText={props.progressText}
        result={props.result}
        ncText={props.ncText}
        flowlineFaces={props.flowlineFaces}
        flowlineGuides={props.flowlineGuides}
        flowlinePickTarget={props.flowlinePickTarget}
        onFlowlinePickTarget={props.onFlowlinePickTarget}
        onChange={props.onChangeFinishing}
        onGenerate={props.onGenerateFinishing}
        onExportNc={props.onExportNc}
        onClose={props.onClosePanel}
      />
    );
  }
  if (props.panel === 'controller') {
    const { CamCarveraControllerPanel } = mod;
    return (
      <CamCarveraControllerPanel
        hasNc={Boolean(props.ncText)}
        ncText={props.ncText}
        projectName={props.projectName}
        onDownloadNc={props.onExportNc}
        onClose={props.onClosePanel}
      />
    );
  }
  return renderOpsPanel(mod, props);
}
