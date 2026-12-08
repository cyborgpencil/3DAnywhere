import type { ReactElement } from 'react';
import type { CamStockSetup, CamTool } from '@3da/core';
import type { CamStockBoxVisual } from '@3da/render';
import type { CamToolpathResult, FinishingDraft } from './camFeature';
import { getLoadedCamFeature } from './camLoader';

export type CamPanelKind = 'none' | 'setup' | 'tools' | 'finishing';

/** Renders whichever CAM Mode dialog is open using the already-loaded lazy chunk. */
export function CamPanelsChrome(props: {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly setupDraft: CamStockSetup | null;
  readonly stockPreview: CamStockBoxVisual | null;
  readonly tools: readonly CamTool[];
  readonly selectedToolId: string;
  readonly finishingDraft: FinishingDraft | null;
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly onChangeSetup: (patch: Partial<CamStockSetup>) => void;
  readonly onApplySetup: () => void;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onChangeFinishing: (patch: Partial<FinishingDraft>) => void;
  readonly onGenerateFinishing: () => void;
  readonly onExportNc: () => void;
  readonly onClosePanel: () => void;
}): ReactElement | null {
  const mod = getLoadedCamFeature();
  if (!props.active || !mod || props.panel === 'none') return null;

  if (props.panel === 'setup' && props.setupDraft && props.stockPreview) {
    const { CamSetupPanel } = mod;
    return (
      <CamSetupPanel
        setup={props.setupDraft}
        stockPreview={props.stockPreview}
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

  return null;
}
