import './scanPanels.css';
import { useRef, useState, type ReactElement } from 'react';
import type { ScanNode, ScanUnit } from '@3da/core';

export type ScanImportPanelProps = {
  readonly activeScan: ScanNode | null;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly onImportBytes: (fileName: string, bytes: Uint8Array, units: ScanUnit) => void;
  readonly onImportSample: (units: ScanUnit) => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function ScanImportFields(props: {
  readonly activeScan: ScanNode | null;
  readonly units: ScanUnit;
  readonly onChangeUnits: (u: ScanUnit) => void;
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
        <span>Points</span>
        <div className="scan-panel__value" data-testid="scan-import-points">
          {props.activeScan ? `${props.activeScan.pointCount.toLocaleString('en-US')} pts` : 'None'}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Bounds</span>
        <div className="scan-panel__value">{boundsText}</div>
      </div>
    </>
  );
}

function ScanImportActions(props: {
  readonly busy: boolean;
  readonly hasStaged: boolean;
  readonly onBrowse: () => void;
  readonly onCancelJob: () => void;
  readonly onApply: () => void;
}): ReactElement {
  return (
    <div className="scan-panel__actions">
      <button
        type="button"
        className="scan-panel__btn"
        data-testid="scan-import-browse"
        title="Choose PLY, OBJ, or XYZ scan file"
        onClick={props.onBrowse}
      >
        Choose File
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
  );
}

export function ScanImportPanel(props: ScanImportPanelProps): ReactElement {
  const fileRef = useRef<HTMLInputElement>(null);
  const [units, setUnits] = useState<ScanUnit>('mm');
  const [stagedFile, setStagedFile] = useState<{
    readonly name: string;
    readonly bytes: Uint8Array;
  } | null>(null);

  const onApply = () => {
    if (props.busy) return;
    if (stagedFile) {
      props.onImportBytes(stagedFile.name, stagedFile.bytes, units);
      return;
    }
    props.onImportSample(units);
  };

  return (
    <section
      className="scan-panel"
      data-testid="scan-import-panel"
      aria-label="Import Scan"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          onApply();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">Import Scan</h3>
        <span className="scan-panel__sub">PLY · OBJ · XYZ</span>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".ply,.obj,.xyz,.csv,.txt"
        data-testid="scan-file-input"
        className="scan-panel__file-hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          void f.arrayBuffer().then((buf) => {
            const bytes = new Uint8Array(buf);
            setStagedFile({ name: f.name, bytes });
            props.onImportBytes(f.name, bytes, units);
          });
        }}
      />
      <ScanImportFields activeScan={props.activeScan} units={units} onChangeUnits={setUnits} />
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
      <ScanImportActions
        busy={props.busy}
        hasStaged={Boolean(stagedFile)}
        onBrowse={() => {
          fileRef.current?.click();
        }}
        onCancelJob={props.onCancelJob}
        onApply={onApply}
      />
    </section>
  );
}
