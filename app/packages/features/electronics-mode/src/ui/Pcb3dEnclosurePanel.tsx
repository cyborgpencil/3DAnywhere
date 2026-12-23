import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, NodeId } from '@3da/core';
import type { Pcb3dClearanceFinding, Pcb3dClearanceReport } from '../model/pcb3dClearance';
import { toggleLinkedEnclosureBody, updatePcb3dSettings } from '../model/pcb3dSync';

export type EnclosureBodySummary = {
  readonly id: NodeId;
  readonly name: string;
};

function Pcb3dShellCard(props: {
  readonly data: ElectronicsProjectData;
  readonly lidHeight: number;
  readonly onLidHeightChange: (next: number) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onCreateShell: (lidHeightAboveBoardMm: number) => void;
}): ReactElement {
  return (
    <section className="elec-selected-card">
      <div className="elec-selected-card__title">Quick Enclosure Shell</div>
      <div className="elec-two-col">
        <label className="elec-field">
          Lid Z (mm)
          <input
            type="number"
            step="1"
            min="1"
            max="80"
            data-testid="pcb3d-lid-height"
            className="elec-input"
            value={props.lidHeight}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 1) props.onLidHeightChange(v);
            }}
          />
        </label>
        <label className="elec-field">
          Min Clr (mm)
          <input
            type="number"
            step="0.2"
            min="0.1"
            data-testid="pcb3d-min-clearance"
            className="elec-input"
            value={props.data.pcb3d.minClearanceMm ?? 1}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v > 0) {
                props.onCommit(
                  updatePcb3dSettings(props.data, { minClearanceMm: v }),
                  'Update min enclosure clearance',
                );
              }
            }}
          />
        </label>
      </div>
      <button
        type="button"
        data-testid="pcb3d-add-shell"
        className="elec-btn"
        onClick={() => {
          props.onCreateShell(props.lidHeight);
        }}
      >
        + Enclosure Shell
      </button>
    </section>
  );
}

function Pcb3dFindingsCard(props: {
  readonly report: Pcb3dClearanceReport;
  readonly onFocusFinding: (finding: Pcb3dClearanceFinding) => void;
}): ReactElement {
  const findings = props.report.findings;
  return (
    <section className="elec-selected-card" data-testid="pcb3d-clearance-results">
      <div className="elec-selected-card__title">
        {props.report.clashCount} clash · {props.report.warningCount} warn
      </div>
      {findings.length === 0 ? (
        <div className="elec-hint">All checked components clear the linked enclosure.</div>
      ) : (
        <ul className="elec-part-list" data-testid="pcb3d-clash-list">
          {findings.map((f, idx) => (
            <li key={f.id}>
              <button
                type="button"
                data-testid={`pcb3d-clash-item-${String(idx)}`}
                className={`elec-erc-row${f.severity === 'clash' ? ' elec-erc-row--error' : ' elec-erc-row--warning'}`}
                onClick={() => {
                  props.onFocusFinding(f);
                }}
              >
                <span className="elec-erc-row__badge">
                  {f.code} · {f.refDes}
                </span>
                <span className="elec-erc-row__msg">{f.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Right sidebar for `3D PCB`: linked enclosure bodies, shell helper, clearance & clash report. */
export function Pcb3dEnclosurePanel(props: {
  readonly data: ElectronicsProjectData;
  readonly bodies: readonly EnclosureBodySummary[];
  readonly report: Pcb3dClearanceReport | null;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onCreateShell: (lidHeightAboveBoardMm: number) => void;
  readonly onRunClearance: () => void;
  readonly onFocusFinding: (finding: Pcb3dClearanceFinding) => void;
}): ReactElement {
  const [lidHeight, setLidHeight] = useState(8);
  const linked = new Set(props.data.pcb3d.linkedEnclosureBodyIds);
  return (
    <div className="elec-panel__body" data-testid="pcb3d-enclosure-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Enclosure Clearance</h2>
      </div>
      <Pcb3dShellCard
        data={props.data}
        lidHeight={lidHeight}
        onLidHeightChange={setLidHeight}
        onCommit={props.onCommit}
        onCreateShell={props.onCreateShell}
      />
      <section className="elec-selected-card">
        <div className="elec-selected-card__title">Linked Project Bodies</div>
        {props.bodies.length === 0 ? (
          <div className="elec-hint">No 3D enclosure bodies yet. Add a shell above.</div>
        ) : (
          props.bodies.map((b) => (
            <label key={b.id} className="elec-check-row">
              <input
                type="checkbox"
                checked={linked.has(b.id)}
                onChange={() => {
                  props.onCommit(
                    toggleLinkedEnclosureBody(props.data, b.id),
                    `Toggle enclosure link ${b.name}`,
                  );
                }}
              />
              {b.name}
            </label>
          ))
        )}
        <button
          type="button"
          data-testid="pcb3d-check-clearance"
          className="elec-btn elec-btn--primary"
          onClick={props.onRunClearance}
        >
          Check Clearance
        </button>
      </section>
      {props.report && (
        <Pcb3dFindingsCard report={props.report} onFocusFinding={props.onFocusFinding} />
      )}
    </div>
  );
}
