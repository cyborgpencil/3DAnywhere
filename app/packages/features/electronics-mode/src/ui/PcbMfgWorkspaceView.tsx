import { useState, type ReactElement } from 'react';
import type { ElectronicsChromeRenderProps } from '../useElectronicsSessionTypes';
import { PcbCamHandoffPanel } from './PcbCamHandoffPanel';
import { PcbMfgPanel } from './PcbMfgPanel';
import { PcbMfgPreviewCanvas } from './PcbMfgPreviewCanvas';

export type PcbMfgInnerTabId = 'exports' | 'cam';

/** Phase 6 Manufacturing & CAM workspace view (Gerber/Excellon, BOM/CPL, Drawings, CAM). */
export function PcbMfgWorkspaceView(props: {
  readonly chromeProps: ElectronicsChromeRenderProps;
  readonly tab: PcbMfgInnerTabId;
  readonly setTab: (tab: PcbMfgInnerTabId) => void;
}): ReactElement {
  const { chromeProps: p, tab, setTab } = props;
  const [activeVariantId, setActiveVariantId] = useState<string | undefined>(
    p.data.activeVariantId,
  );
  return (
    <>
      <div
        className="elec-inner-tabs elec-inner-tabs--pcb3d"
        role="tablist"
        aria-label="Manufacturing panel tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'exports'}
          data-testid="mfg-tab-exports"
          className={`elec-inner-tab${tab === 'exports' ? ' elec-inner-tab--on' : ''}`}
          onClick={() => {
            setTab('exports');
          }}
        >
          Exports
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cam'}
          data-testid="mfg-tab-cam"
          className={`elec-inner-tab${tab === 'cam' ? ' elec-inner-tab--on' : ''}`}
          onClick={() => {
            setTab('cam');
          }}
        >
          CAM
        </button>
      </div>
      <aside
        className={`elec-panel elec-panel--left${tab === 'exports' ? ' elec-panel--tab-active' : ''}`}
        aria-label="CAM Processor and Exports"
      >
        <PcbMfgPanel
          data={p.data}
          activeVariantId={activeVariantId}
          onVariantChange={setActiveVariantId}
          onExportGerberZip={p.onExportGerberZip}
          onExportOdbZip={p.onExportOdbZip}
          onExportBomCsv={p.onExportBomCsv}
          onExportCplCsv={p.onExportCplCsv}
          onExportDrawingsSvg={p.onExportDrawingsSvg}
          onExportDrawingsPdf={p.onExportDrawingsPdf}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      </aside>
      <PcbMfgPreviewCanvas data={p.data} />
      <aside
        className={`elec-panel elec-panel--right${tab === 'cam' ? ' elec-panel--tab-active' : ''}`}
        aria-label="Design Blocks and Send to CAM"
      >
        <PcbCamHandoffPanel
          data={p.data}
          selectedPartIds={p.selection.partIds}
          onSendPcbToCam={p.onSendPcbToCam}
          onCommit={p.onCommit}
          onToast={p.onToast}
        />
      </aside>
    </>
  );
}
