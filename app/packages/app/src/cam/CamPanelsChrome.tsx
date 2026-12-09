import type { ReactElement } from 'react';
import type { CamOperation, CamStockBox, CamStockSetup, CamTool } from '@3da/core';
import type {
  CamDrillHole,
  CamToolpathResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import { getLoadedCamFeature, type CamFeatureModule } from './camLoader';

export type CamPanelKind =
  'none' | 'setup' | 'tools' | 'roughing' | 'finishing' | 'drilling' | 'simulate';

export type CamPanelsChromeProps = {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly projectName?: string | undefined;
  readonly setupDraft: CamStockSetup | null;
  readonly stockPreview: CamStockBox | null;
  readonly tools: readonly CamTool[];
  readonly operations?: readonly CamOperation[] | undefined;
  readonly selectedToolId: string;
  readonly finishingDraft: FinishingDraft | null;
  readonly roughingDraft: RoughingDraft | null;
  readonly drillingDraft: DrillingDraft | null;
  readonly detectedHoles: readonly CamDrillHole[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly drillResult: DrillingToolpathResult | null;
  readonly ncText: string | null;
  readonly simProgress01: number;
  readonly simPlaying: boolean;
  readonly simResult: StockSimulationResult | null;
  readonly onChangeSetup: (patch: Partial<CamStockSetup>) => void;
  readonly onApplySetup: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onChangeFinishing: (patch: Partial<FinishingDraft>) => void;
  readonly onGenerateFinishing: () => void;
  readonly onChangeRoughing: (patch: Partial<RoughingDraft>) => void;
  readonly onGenerateRoughing: () => void;
  readonly onChangeDrilling: (patch: Partial<DrillingDraft>) => void;
  readonly onGenerateDrilling: () => void;
  readonly onScrubSim: (p01: number) => void;
  readonly onTogglePlaySim: () => void;
  readonly onRunSim: () => void;
  readonly onExportNc: () => void;
  readonly onClosePanel: () => void;
};

function renderOpsPanel(mod: CamFeatureModule, p: CamPanelsChromeProps): ReactElement | null {
  if (p.panel === 'roughing' && p.roughingDraft) {
    const { CamRoughingPanel } = mod;
    return (
      <CamRoughingPanel
        draft={p.roughingDraft}
        tools={p.tools}
        busy={p.busy}
        result={p.result}
        ncText={p.ncText}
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
  if (p.panel === 'simulate') {
    const { CamSimulationPanel } = mod;
    return (
      <CamSimulationPanel
        progress01={p.simProgress01}
        playing={p.simPlaying}
        hasToolpath={(p.result?.segments.length ?? 0) > 0}
        busy={p.busy}
        simResult={p.simResult}
        onScrub={p.onScrubSim}
        onTogglePlay={p.onTogglePlaySim}
        onRunSim={p.onRunSim}
        onClose={p.onClosePanel}
      />
    );
  }
  return null;
}

/** Renders whichever CAM Mode dialog is open using the already-loaded lazy chunk. */
export function CamPanelsChrome(props: CamPanelsChromeProps): ReactElement | null {
  const mod = getLoadedCamFeature();
  if (!props.active || !mod || props.panel === 'none') return null;

  if (props.panel === 'setup' && props.setupDraft && props.stockPreview) {
    const { CamSetupPanel } = mod;
    return (
      <CamSetupPanel
        setup={props.setupDraft}
        stockPreview={props.stockPreview}
        projectName={props.projectName}
        tools={props.tools}
        operations={props.operations}
        onChange={props.onChangeSetup}
        onApply={props.onApplySetup}
        onCancel={props.onClosePanel}
      />
    );
  }
  if (props.panel === 'tools') {
    const { CamToolLibraryPanel } = mod;
    return (
      <CamToolLibraryPanel
        tools={props.tools}
        selectedToolId={props.selectedToolId}
        onSelectTool={props.onSelectTool}
        onSaveTool={props.onSaveTool}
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
        onChange={props.onChangeFinishing}
        onGenerate={props.onGenerateFinishing}
        onExportNc={props.onExportNc}
        onClose={props.onClosePanel}
      />
    );
  }
  return renderOpsPanel(mod, props);
}
