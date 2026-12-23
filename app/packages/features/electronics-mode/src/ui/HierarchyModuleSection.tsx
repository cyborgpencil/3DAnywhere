import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, SchematicPortDirection } from '@3da/core';
import { addSheetPort, deleteSheetPort, instantiateModuleOnSheet } from '../model/hierarchyOps';
import { getActiveSheet } from '../model/schematicOps';
import { setActiveSheet } from '../model/sheetOps';

function PortAddRow(props: {
  readonly portName: string;
  readonly portDir: SchematicPortDirection;
  readonly onNameChange: (v: string) => void;
  readonly onDirChange: (v: SchematicPortDirection) => void;
  readonly onAdd: () => void;
}): ReactElement {
  return (
    <div className="elec-inline-row">
      <input
        type="text"
        className="elec-input"
        data-testid="hier-port-name"
        value={props.portName}
        onChange={(e) => {
          props.onNameChange(e.target.value);
        }}
      />
      <select
        className="elec-select"
        data-testid="hier-port-dir"
        value={props.portDir}
        onChange={(e) => {
          props.onDirChange(e.target.value as SchematicPortDirection);
        }}
      >
        <option value="input">IN</option>
        <option value="output">OUT</option>
        <option value="bidirectional">BI</option>
        <option value="power">PWR</option>
      </select>
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="hier-port-add"
        onClick={props.onAdd}
      >
        +Port
      </button>
    </div>
  );
}

function ModulePlaceRow(props: {
  readonly otherSheets: ElectronicsProjectData['sheets'];
  readonly resolvedTarget: string;
  readonly onTargetChange: (id: string) => void;
  readonly onPlace: () => void;
}): ReactElement {
  if (props.otherSheets.length === 0) {
    return <div className="elec-hint">Add a second sheet to place a module block.</div>;
  }
  return (
    <div className="elec-inline-row">
      <select
        className="elec-select"
        data-testid="hier-module-target"
        value={props.resolvedTarget}
        onChange={(e) => {
          props.onTargetChange(e.target.value);
        }}
      >
        {props.otherSheets.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="elec-btn elec-btn--sm elec-btn--primary"
        data-testid="hier-module-place"
        onClick={props.onPlace}
      >
        +Mod
      </button>
    </div>
  );
}

/** Hierarchical sub-sheet ports & module block controls mounted inside `SheetManagerPanel`. */
export function HierarchyModuleSection(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  const sheet = getActiveSheet(data);
  const [portName, setPortName] = useState('SIG_IN');
  const [portDir, setPortDir] = useState<SchematicPortDirection>('input');
  const otherSheets = data.sheets.filter((s) => s.id !== sheet.id);
  const [targetSheetId, setTargetSheetId] = useState(otherSheets[0]?.id ?? '');
  const resolvedTarget = otherSheets.some((s) => s.id === targetSheetId)
    ? targetSheetId
    : (otherSheets[0]?.id ?? '');

  return (
    <div className="elec-fields" data-testid="elec-hierarchy-section">
      <h3 className="elec-subhead">Hierarchical Ports &amp; Modules</h3>
      <PortAddRow
        portName={portName}
        portDir={portDir}
        onNameChange={setPortName}
        onDirChange={setPortDir}
        onAdd={() => {
          const count = sheet.ports?.length ?? 0;
          props.onCommit(
            addSheetPort(data, sheet.id, portName, portDir, 30, 30 + count * 10),
            `Add port ${portName}`,
          );
        }}
      />
      {(sheet.ports ?? []).map((p) => (
        <div key={p.id} className="lib-map-row">
          <span>
            {p.name} ({p.direction})
          </span>
          <button
            type="button"
            className="elec-btn elec-btn--sm elec-btn--danger"
            onClick={() => {
              props.onCommit(deleteSheetPort(data, sheet.id, p.id), `Delete port ${p.name}`);
            }}
          >
            ×
          </button>
        </div>
      ))}
      <ModulePlaceRow
        otherSheets={otherSheets}
        resolvedTarget={resolvedTarget}
        onTargetChange={setTargetSheetId}
        onPlace={() => {
          if (!resolvedTarget) return;
          const count = sheet.modules?.length ?? 0;
          const res = instantiateModuleOnSheet(data, sheet.id, resolvedTarget, 60 + count * 12, 32);
          props.onCommit(res.data, 'Place hierarchical module');
        }}
      />
      {(sheet.modules ?? []).map((mod) => (
        <div key={mod.id} className="lib-map-row">
          <span>{mod.name}</span>
          <button
            type="button"
            className="elec-btn elec-btn--sm"
            data-testid={`hier-module-open-${mod.id}`}
            onClick={() => {
              props.onCommit(setActiveSheet(data, mod.targetSheetId), `Open ${mod.name}`);
            }}
          >
            Open
          </button>
        </div>
      ))}
    </div>
  );
}
