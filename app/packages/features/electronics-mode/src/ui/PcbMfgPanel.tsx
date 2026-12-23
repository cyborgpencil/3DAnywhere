import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import { toggleFlipDowelHoles } from '../model/designBlocksAndDowels';
import {
  generateGerberAndExcellonFiles,
  type ManufacturingLayerFile,
} from '../model/gerberExcellonExport';

export type PcbMfgPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly activeVariantId: string | undefined;
  readonly onVariantChange: (variantId: string | undefined) => void;
  readonly onExportGerberZip: () => void;
  readonly onExportOdbZip: () => void;
  readonly onExportBomCsv: (variantId?: string) => void;
  readonly onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => void;
  readonly onExportDrawingsSvg: (variantId?: string) => void;
  readonly onExportDrawingsPdf: (variantId?: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

function GerberListSection(props: {
  readonly files: readonly ManufacturingLayerFile[];
  readonly onExportGerberZip: () => void;
  readonly onExportOdbZip: () => void;
}): ReactElement {
  return (
    <section className="elec-section">
      <div className="elec-label">Gerber RS-274X + Excellon / ODB++</div>
      <div className="mfg-layer-list" aria-label="Included manufacturing files">
        {props.files.map((f) => (
          <div key={f.fileName} className="mfg-layer-row">
            <span className="mfg-layer-ext">{f.fileName.replace(/^board/, '')}</span>
            <span className="mfg-layer-lbl">{f.label}</span>
          </div>
        ))}
      </div>
      <button
        type="button"
        data-testid="mfg-export-gerber-zip"
        className="elec-btn elec-btn--on"
        onClick={props.onExportGerberZip}
      >
        Export Gerber ZIP (fflate)
      </button>
      <button
        type="button"
        data-testid="mfg-export-odb"
        className="elec-btn elec-btn--sm"
        onClick={props.onExportOdbZip}
      >
        Export ODB++ ZIP
      </button>
    </section>
  );
}

function BomCplButtonsSection(props: {
  readonly activeVariantId: string | undefined;
  readonly onExportBomCsv: (variantId?: string) => void;
  readonly onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => void;
  readonly onExportDrawingsSvg: (variantId?: string) => void;
  readonly onExportDrawingsPdf: (variantId?: string) => void;
}): ReactElement {
  const { activeVariantId } = props;
  return (
    <section className="elec-section">
      <div className="elec-label">BOM &amp; Pick-and-Place CPL</div>
      <div className="mfg-btn-grid">
        <button
          type="button"
          data-testid="mfg-export-bom"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            props.onExportBomCsv(activeVariantId);
          }}
        >
          BOM CSV
        </button>
        <button
          type="button"
          data-testid="mfg-export-cpl-top"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            props.onExportCplCsv('top', activeVariantId);
          }}
        >
          CPL Top
        </button>
        <button
          type="button"
          data-testid="mfg-export-cpl-bot"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            props.onExportCplCsv('bottom', activeVariantId);
          }}
        >
          CPL Bottom
        </button>
        <button
          type="button"
          data-testid="mfg-export-svg"
          className="elec-btn elec-btn--sm"
          onClick={() => {
            props.onExportDrawingsSvg(activeVariantId);
          }}
        >
          SVG Drawings
        </button>
      </div>
      <button
        type="button"
        data-testid="mfg-export-pdf"
        className="elec-btn elec-btn--sm"
        onClick={() => {
          props.onExportDrawingsPdf(activeVariantId);
        }}
      >
        Export PDF Drawings (3 Pages)
      </button>
    </section>
  );
}

function FlipDowelsSection(props: {
  readonly enabled: boolean;
  readonly dowelDia: string;
  readonly onDiaChange: (val: string) => void;
  readonly onApply: (enabled: boolean, rawDia: string) => void;
}): ReactElement {
  return (
    <section className="elec-section">
      <div className="elec-label">2-Sided CNC Flip Dowels (NPTH)</div>
      <label className="elec-check-row">
        <input
          type="checkbox"
          data-testid="mfg-flip-dowels-toggle"
          checked={props.enabled}
          onChange={(ev) => {
            props.onApply(ev.target.checked, props.dowelDia);
          }}
        />
        <span>Add centerline FD1/FD2 dowels</span>
      </label>
      <div className="mfg-inline-row">
        <label className="elec-label" htmlFor="mfg-dowel-dia">
          Drill mm
        </label>
        <input
          id="mfg-dowel-dia"
          data-testid="mfg-dowel-dia"
          className="elec-input elec-input--narrow"
          type="number"
          min="1"
          max="6"
          step="0.5"
          value={props.dowelDia}
          onChange={(ev) => {
            props.onDiaChange(ev.target.value);
          }}
          onBlur={() => {
            if (props.enabled) props.onApply(true, props.dowelDia);
          }}
        />
      </div>
    </section>
  );
}

/** Left Manufacturing panel: Gerber/Excellon ZIP, BOM/CPL, SVG/PDF drawings, and flip dowels. */
export function PcbMfgPanel(props: PcbMfgPanelProps): ReactElement {
  const { data, activeVariantId } = props;
  const [dowelDia, setDowelDia] = useState(String(data.pcb2d.flipDowels?.[0]?.drillMm ?? 3.0));
  const dowelsEnabled = (data.pcb2d.flipDowels?.length ?? 0) > 0;
  const files = generateGerberAndExcellonFiles(data, 'board');
  const applyDowels = (enabled: boolean, rawDia: string): void => {
    const parsed = Number.parseFloat(rawDia);
    const dia = Number.isFinite(parsed) && parsed >= 1 ? parsed : 3.0;
    props.onCommit(
      toggleFlipDowelHoles(data, enabled, dia),
      enabled ? 'Enable CNC flip dowels' : 'Disable CNC flip dowels',
    );
    props.onToast(
      enabled
        ? `Added 2 NPTH flip dowels (${dia.toFixed(1)} mm)`
        : 'Removed CNC flip alignment dowels',
    );
  };
  return (
    <div className="elec-panel-scroll" data-testid="pcb-mfg-panel">
      <div className="elec-panel-head">
        <span>CAM Processor &amp; Exports</span>
        <span className="elec-badge">{String(files.length)} files</span>
      </div>
      <section className="elec-section">
        <label className="elec-label" htmlFor="mfg-variant-select">
          Assembly Variant
        </label>
        <select
          id="mfg-variant-select"
          data-testid="mfg-variant-select"
          className="elec-input"
          value={activeVariantId ?? ''}
          onChange={(ev) => {
            props.onVariantChange(ev.target.value || undefined);
          }}
        >
          <option value="">Default (All Parts)</option>
          {(data.variants ?? []).map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </section>
      <GerberListSection
        files={files}
        onExportGerberZip={props.onExportGerberZip}
        onExportOdbZip={props.onExportOdbZip}
      />
      <BomCplButtonsSection
        activeVariantId={activeVariantId}
        onExportBomCsv={props.onExportBomCsv}
        onExportCplCsv={props.onExportCplCsv}
        onExportDrawingsSvg={props.onExportDrawingsSvg}
        onExportDrawingsPdf={props.onExportDrawingsPdf}
      />
      <FlipDowelsSection
        enabled={dowelsEnabled}
        dowelDia={dowelDia}
        onDiaChange={setDowelDia}
        onApply={applyDowels}
      />
    </div>
  );
}
