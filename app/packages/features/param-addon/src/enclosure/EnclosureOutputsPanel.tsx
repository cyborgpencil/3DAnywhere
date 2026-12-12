import { useState, type ReactElement } from 'react';
import { isFeatureEnabled, type DisplayUnit } from '@3da/core';
import { EnclosureDoorPreview } from './EnclosureDoorPreview';
import { MM_PER_INCH } from './enclosureData';
import type { EnclosureEvaluation, ValidationIssue } from './enclosureTypes';
import { formatParamAreaM2, formatParamWeight } from '../paramUnits';

type SubTab = 'rules' | 'cutlist' | 'bom';

const r2 = (n: number): number => Math.round(n * 100) / 100;

function formatCellDim(mm: number, units: 'mm' | 'in'): string {
  const inch = (mm / MM_PER_INCH).toFixed(2);
  return units === 'in' ? `${inch}" (${String(r2(mm))})` : `${String(r2(mm))} (${inch}")`;
}

function downloadCsvDefault(fileName: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function RulesView(props: { readonly issues: readonly ValidationIssue[] }): ReactElement {
  if (props.issues.length === 0) {
    return (
      <div className="paddon-encl-ok" data-testid="enclosure-validation-panel">
        All Section 9.4 structural and manufacturing checks passed.
      </div>
    );
  }
  return (
    <div className="paddon-encl-rules" data-testid="enclosure-validation-panel">
      {props.issues.map((issue, i) => (
        <div key={`${issue.rule}-${String(i)}`} className="paddon-encl-rule-row">
          <span className={`paddon-encl-tag paddon-encl-tag--${issue.level}`}>
            {issue.level === 'error' ? 'ERR' : issue.level === 'warning' ? 'WARN' : 'INFO'}
          </span>
          <span>
            <strong>{issue.rule}:</strong> {issue.message}
          </span>
        </div>
      ))}
    </div>
  );
}

function CutListView(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit: DisplayUnit;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
}): ReactElement {
  const { cutList, csvText } = props.evaluation;
  const unit = props.displayUnit;
  return (
    <div className="paddon-encl-cutlist" data-testid="enclosure-cutlist-table">
      <div className="paddon-encl-table-head">
        <span>
          {String(cutList.length)} panel groups ({unit === 'in' ? 'in / mm' : 'mm / in'})
        </span>
        <button
          type="button"
          className="paddon-mini-btn"
          data-testid="enclosure-export-csv"
          onClick={() => {
            if (props.onExportCsv) props.onExportCsv('enclosure-cut-list.csv', csvText);
            else downloadCsvDefault('enclosure-cut-list.csv', csvText);
          }}
        >
          Download CSV
        </button>
      </div>
      <div className="paddon-encl-scroll">
        <table className="paddon-encl-table">
          <thead>
            <tr>
              <th>Part</th>
              <th>Qty</th>
              <th>L × W</th>
              <th>t</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {cutList.map((row) => (
              <tr key={row.id}>
                <td>
                  <strong>{row.name}</strong>
                  <div className="paddon-encl-sub">{row.grain}</div>
                </td>
                <td>{row.qty}</td>
                <td className="paddon-encl-num">
                  {formatCellDim(row.lengthMm, unit)} × {formatCellDim(row.widthMm, unit)}
                </td>
                <td className="paddon-encl-num">{formatCellDim(row.thicknessMm, unit)}</td>
                <td>{row.joineryNotes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BomView(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit: DisplayUnit;
}): ReactElement {
  const { bom } = props.evaluation;
  const unit = props.displayUnit;
  const advanced = isFeatureEnabled('enclosureAdvancedOutputs');
  return (
    <div className="paddon-encl-bom" data-testid="enclosure-bom-panel">
      <div className="paddon-encl-bom-stats">
        <div>
          <span>Sheets</span>
          <strong>
            {String(bom.sheetCount)} ({String(bom.wastePct)}% waste)
          </strong>
        </div>
        <div>
          <span>Total weight</span>
          <strong>{formatParamWeight(bom.totalWeightKg, unit)}</strong>
        </div>
        <div>
          <span>Glazing</span>
          <strong>
            {String(bom.glazingCount)} pane(s) · {formatParamAreaM2(bom.glazingAreaM2, unit)}
          </strong>
        </div>
        <div>
          <span>Caster req.</span>
          <strong>≥ {formatParamWeight(bom.requiredCasterLoadKg, unit)} ea</strong>
        </div>
      </div>
      <div className="paddon-encl-hw">
        {bom.hardware.map((item) => (
          <div key={item.item} className="paddon-encl-hw-row">
            <strong>{item.item}</strong>
            <span>
              {item.qtyLabel} · {item.note}
            </span>
          </div>
        ))}
      </div>
      <div className="paddon-encl-phase2">
        {advanced
          ? 'Advanced DXF / 2D Nesting / Assembly view / 3-panel sliding enabled.'
          : 'STL/3MF/STEP & Cut List CSV active. DXF per panel, 2D nesting, hardware editor, 3-panel bypass & soft-close sliding are Phase 2 (flag: enclosureAdvancedOutputs).'}
      </div>
    </div>
  );
}

/** Live Validation, Cut List (table + CSV), and BOM panel for Parametric Enclosure. */
export function EnclosureOutputsPanel(props: {
  readonly evaluation: EnclosureEvaluation;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
}): ReactElement {
  const [tab, setTab] = useState<SubTab>('rules');
  const { issues, cutList } = props.evaluation;
  const unit = props.displayUnit ?? props.evaluation.params.units;
  const errCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.filter((i) => i.level === 'warning').length;

  return (
    <div className="paddon-encl-wrap" data-testid="enclosure-outputs-panel">
      <div className="paddon-encl-summary">
        {props.evaluation.summaryLines.slice(0, 2).map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
      <EnclosureDoorPreview evaluation={props.evaluation} displayUnit={unit} />
      <div className="paddon-encl-tabs" role="tablist" aria-label="Enclosure outputs">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'rules'}
          className={`paddon-encl-tab${tab === 'rules' ? ' paddon-encl-tab--active' : ''}`}
          data-testid="enclosure-tab-rules"
          onClick={() => {
            setTab('rules');
          }}
        >
          Rules ({String(errCount)}E/{String(warnCount)}W)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cutlist'}
          className={`paddon-encl-tab${tab === 'cutlist' ? ' paddon-encl-tab--active' : ''}`}
          data-testid="enclosure-tab-cutlist"
          onClick={() => {
            setTab('cutlist');
          }}
        >
          Cut List ({String(cutList.length)})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bom'}
          className={`paddon-encl-tab${tab === 'bom' ? ' paddon-encl-tab--active' : ''}`}
          data-testid="enclosure-tab-bom"
          onClick={() => {
            setTab('bom');
          }}
        >
          BOM
        </button>
      </div>
      {tab === 'rules' ? <RulesView issues={issues} /> : null}
      {tab === 'cutlist' ? (
        <CutListView
          evaluation={props.evaluation}
          displayUnit={unit}
          onExportCsv={props.onExportCsv}
        />
      ) : null}
      {tab === 'bom' ? <BomView evaluation={props.evaluation} displayUnit={unit} /> : null}
    </div>
  );
}
