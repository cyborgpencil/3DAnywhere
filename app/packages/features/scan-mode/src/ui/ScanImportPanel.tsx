import './scanPanels.css';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ScanNode, ScanUnit } from '@3da/core';

export type ScanImportFileEntry = {
  readonly name: string;
  readonly bytes: Uint8Array;
};

export type ScanImportPanelProps = {
  readonly activeScan: ScanNode | null;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly onImportBytes: (
    fileName: string,
    bytes: Uint8Array,
    units: ScanUnit,
    scaleFactor?: number,
  ) => void;
  readonly onImportFiles?:
    | ((files: readonly ScanImportFileEntry[], units: ScanUnit, scaleFactor: number) => void)
    | undefined;
  readonly onConfirmUnitsAndScale?: ((units: ScanUnit, scaleFactor: number) => void) | undefined;
  readonly onImportSample: (units: ScanUnit) => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function ScanImportFields(props: {
  readonly activeScan: ScanNode | null;
  readonly units: ScanUnit;
  readonly scaleText: string;
  readonly onChangeUnits: (u: ScanUnit) => void;
  readonly onChangeScaleText: (s: string) => void;
}): ReactElement {
  const b = props.activeScan?.boundsMm;
  const boundsText = b
    ? `${String(Math.round(b.maxX - b.minX))} × ${String(Math.round(b.maxY - b.minY))} × ${String(Math.round(b.maxZ - b.minZ))} mm`
    : '—';
  return (
    <>
      <div className="scan-panel__row">
        <span>Units</span>
        <select
          className="scan-panel__select"
          data-testid="scan-units-select"
          value={props.units}
          onChange={(e) => {
            props.onChangeUnits(e.target.value as ScanUnit);
          }}
        >
          <option value="mm">Millimeters (mm)</option>
          <option value="cm">Centimeters (cm)</option>
          <option value="m">Meters (m)</option>
          <option value="in">Inches (in)</option>
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Scale</span>
        <input
          type="number"
          step="any"
          min="0.0001"
          className="scan-panel__input"
          data-testid="scan-scale-input"
          aria-label="Scale multiplier"
          value={props.scaleText}
          onChange={(e) => {
            props.onChangeScaleText(e.target.value);
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Points</span>
        <div className="scan-panel__value" data-testid="scan-import-points">
          {props.activeScan ? `${props.activeScan.pointCount.toLocaleString('en-US')} pts` : 'None'}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Bounds</span>
        <div className="scan-panel__value" data-testid="scan-import-bounds">
          {boundsText}
        </div>
      </div>
      {props.activeScan?.workingAutoSimplified ? (
        <div className="scan-panel__badge" data-testid="scan-auto-simplified-badge">
          Auto-simplified working copy (original kept locally)
        </div>
      ) : null}
    </>
  );
}

function ScanImportActions(props: {
  readonly busy: boolean;
  readonly hasStaged: boolean;
  readonly hasActiveScan: boolean;
  readonly canConfirmScale: boolean;
  readonly onBrowse: () => void;
  readonly onConfirmUnits: () => void;
  readonly onCancelJob: () => void;
  readonly onApply: () => void;
}): ReactElement {
  return (
    <>
      {props.hasActiveScan && props.canConfirmScale && !props.busy ? (
        <div className="scan-panel__actions">
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-confirm-units"
            title="Apply selected units and scale multiplier to the active scan"
            onClick={props.onConfirmUnits}
          >
            Apply Units / Scale
          </button>
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-import-browse"
          title="Choose one or more STL, OBJ, PLY, or XYZ scan files"
          onClick={props.onBrowse}
        >
          Choose Files
        </button>
        {props.busy ? (
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-job-cancel"
            onClick={props.onCancelJob}
          >
            Cancel Job
          </button>
        ) : (
          <button
            type="button"
            className="scan-panel__btn scan-panel__btn--primary"
            data-testid="scan-import-sample"
            title="Load deterministic sample PLY scan"
            onClick={props.onApply}
          >
            {props.hasStaged ? 'Load Scan' : 'Load Sample'}
          </button>
        )}
      </div>
    </>
  );
}

function parseScaleFactor(raw: string): number {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function dispatchImportEntries(
  props: ScanImportPanelProps,
  entries: readonly ScanImportFileEntry[],
  units: ScanUnit,
  scaleFactor: number,
): void {
  if (props.onImportFiles) {
    props.onImportFiles(entries, units, scaleFactor);
    return;
  }
  for (const entry of entries) {
    props.onImportBytes(entry.name, entry.bytes, units, scaleFactor);
  }
}

function ScanImportProgress(props: {
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
}): ReactElement {
  return (
    <>
      {props.busy ? (
        <div className="scan-panel__progress">
          <div className="scan-panel__progress-meta">
            <span>@3da/compute worker</span>
            <span>{props.progressPct}%</span>
          </div>
          <div className="scan-panel__bar">
            <i
              className="scan-panel__bar-fill"
              style={{ width: `${String(props.progressPct)}%` }}
            />
          </div>
        </div>
      ) : null}
      {props.error ? <div className="scan-panel__error">{props.error}</div> : null}
    </>
  );
}

function useScanImportForm(props: ScanImportPanelProps) {
  const [units, setUnits] = useState<ScanUnit>(props.activeScan?.sourceUnits ?? 'mm');
  const [scaleText, setScaleText] = useState<string>(String(props.activeScan?.scaleFactor ?? 1));
  const [dragOver, setDragOver] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<readonly ScanImportFileEntry[]>([]);

  useEffect(() => {
    if (props.activeScan) {
      setUnits(props.activeScan.sourceUnits);
      setScaleText(String(props.activeScan.scaleFactor ?? 1));
    }
  }, [props.activeScan]);

  const dispatchFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const scaleFactor = parseScaleFactor(scaleText);
    void Promise.all(
      Array.from(fileList).map(async (f) => ({
        name: f.name,
        bytes: new Uint8Array(await f.arrayBuffer()),
      })),
    ).then((entries) => {
      setStagedFiles(entries);
      dispatchImportEntries(props, entries, units, scaleFactor);
    });
  };

  const onApply = () => {
    if (props.busy) return;
    if (stagedFiles.length > 0) {
      dispatchImportEntries(props, stagedFiles, units, parseScaleFactor(scaleText));
      return;
    }
    props.onImportSample(units);
  };

  return {
    units,
    setUnits,
    scaleText,
    setScaleText,
    dragOver,
    setDragOver,
    stagedFiles,
    dispatchFiles,
    onApply,
  };
}

export function ScanImportPanel(props: ScanImportPanelProps): ReactElement {
  const fileRef = useRef<HTMLInputElement>(null);
  const f = useScanImportForm(props);
  return (
    <section
      className={`scan-panel${f.dragOver ? ' scan-panel--drag' : ''}`}
      data-testid="scan-import-panel"
      aria-label="Import Scan"
      onDragOver={(e) => {
        e.preventDefault();
        f.setDragOver(true);
      }}
      onDragLeave={() => {
        f.setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        f.setDragOver(false);
        f.dispatchFiles(e.dataTransfer.files);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          f.onApply();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Import Scan</h3>
        <span className="scan-panel__sub">STL · OBJ · PLY · XYZ</span>
      </div>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".stl,.obj,.ply,.xyz,.csv,.txt"
        data-testid="scan-file-input"
        className="scan-panel__file-hidden"
        onChange={(e) => {
          f.dispatchFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <ScanImportFields
        activeScan={props.activeScan}
        units={f.units}
        scaleText={f.scaleText}
        onChangeUnits={f.setUnits}
        onChangeScaleText={f.setScaleText}
      />
      <ScanImportProgress busy={props.busy} progressPct={props.progressPct} error={props.error} />
      <ScanImportActions
        busy={props.busy}
        hasStaged={f.stagedFiles.length > 0}
        hasActiveScan={Boolean(props.activeScan)}
        canConfirmScale={Boolean(props.onConfirmUnitsAndScale)}
        onBrowse={() => {
          fileRef.current?.click();
        }}
        onConfirmUnits={() => {
          props.onConfirmUnitsAndScale?.(f.units, parseScaleFactor(f.scaleText));
        }}
        onCancelJob={props.onCancelJob}
        onApply={f.onApply}
      />
    </section>
  );
}
