import type { ReactElement } from 'react';
import type {
  CamFixturePresetId,
  CamOperation,
  CamStockBox,
  CamStockSetup,
  CamTool,
} from '@3da/core';
import { computeFixtureKeepOuts, type CamKeepOutBox } from './fixtures';
import { getMachineProfile } from './machineProfiles';
import { generateSetupSheetHtml } from './setupSheet';
import './camMode.css';

function downloadSetupSheetHtml(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 500);
}

function SetupSheetSummaryGrid(props: {
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly keepOuts: readonly CamKeepOutBox[];
  readonly flipAxis: 'off' | 'x' | 'y';
}): ReactElement {
  const dx = (props.stock.max.x - props.stock.min.x).toFixed(1);
  const dy = (props.stock.max.y - props.stock.min.y).toFixed(1);
  const dz = (props.stock.max.z - props.stock.min.z).toFixed(1);
  return (
    <div className="cam-sheet-grid">
      <div className="cam-sheet-box">
        <h4>Stock &amp; WCS</h4>
        <div>
          Stock: {dx} × {dy} × {dz} mm
        </div>
        <div>
          Setup: {props.setup.wcsCode} · {props.setup.wcsOrigin}
        </div>
        <div>
          Fixtures:{' '}
          {props.keepOuts.length > 0 ? props.keepOuts.map((k) => k.name).join(', ') : 'None'}
        </div>
      </div>
      <div className="cam-sheet-box">
        <h4>Probing &amp; Zeroing Checklist</h4>
        <div>1. Home machine (G28.2) &amp; mount fixtures.</div>
        <div>2. Probe Z / Margin scan (M495) at {props.setup.wcsCode} datum.</div>
        <div>
          3. Check TLO (M491)
          {props.flipAxis !== 'off' ? ` · Flip 180° (${props.flipAxis.toUpperCase()})` : ''}.
        </div>
      </div>
    </div>
  );
}

function SetupSheetOpsTable(props: {
  readonly operations: readonly CamOperation[];
  readonly tools: readonly CamTool[];
  readonly wcsCode: string;
}): ReactElement {
  const toolMap = new Map(props.tools.map((t) => [t.id, t]));
  return (
    <table className="cam-sheet-tbl">
      <thead>
        <tr>
          <th>#</th>
          <th>Operation</th>
          <th>Tool</th>
          <th>WCS</th>
        </tr>
      </thead>
      <tbody>
        {props.operations.length > 0 ? (
          props.operations.map((op, i) => {
            const t = toolMap.get(op.toolId);
            return (
              <tr key={op.id}>
                <td>{i + 1}</td>
                <td>{op.name}</td>
                <td>{t ? `T${String(t.toolNumber)} ${t.name}` : op.toolId}</td>
                <td>{props.wcsCode}</td>
              </tr>
            );
          })
        ) : (
          <tr>
            <td colSpan={4}>No operations queued yet.</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** Printable Setup Sheet preview modal (`cam-mode-07-setup-sheet`). */
export function CamSetupSheetModal(props: {
  readonly projectName: string;
  readonly setup: CamStockSetup;
  readonly stock: CamStockBox;
  readonly fixturePreset: CamFixturePresetId;
  readonly flipAxis: 'off' | 'x' | 'y';
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly onClose: () => void;
}): ReactElement {
  const profile = getMachineProfile(props.setup.machine);
  const keepOuts = computeFixtureKeepOuts(props.fixturePreset, props.stock);
  const onSaveHtml = () => {
    const html = generateSetupSheetHtml({
      projectName: props.projectName,
      setup: props.setup,
      stock: props.stock,
      fixturePreset: props.fixturePreset,
      keepOuts,
      flipped: props.flipAxis !== 'off',
      flipAxis: props.flipAxis === 'off' ? undefined : props.flipAxis,
      tools: props.tools,
      operations: props.operations,
    });
    const base = (props.projectName || 'project').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
    downloadSetupSheetHtml(`${base}-setup-sheet.html`, html);
  };
  return (
    <div
      role="dialog"
      aria-label="Printable Setup Sheet"
      className="cam-sheet-modal"
      data-testid="cam-setup-sheet-modal"
    >
      <div className="cam-sec-hdr">
        <span>Printable Setup Sheet — {props.projectName}</span>
        <span className="cam-tag">{profile.name}</span>
      </div>
      <SetupSheetSummaryGrid
        setup={props.setup}
        stock={props.stock}
        keepOuts={keepOuts}
        flipAxis={props.flipAxis}
      />
      <SetupSheetOpsTable
        operations={props.operations}
        tools={props.tools}
        wcsCode={props.setup.wcsCode}
      />
      <div className="cam-warn-bar">
        Safety: Dry-run with spindle off first; verify rapid Z clearance above fixtures.
      </div>
      <div className="dlg-btns" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-testid="cam-setup-sheet-close"
          onClick={props.onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="dlg-btn dlg-btn--ok"
          data-testid="cam-setup-sheet-save"
          onClick={onSaveHtml}
        >
          Save HTML
        </button>
      </div>
    </div>
  );
}
