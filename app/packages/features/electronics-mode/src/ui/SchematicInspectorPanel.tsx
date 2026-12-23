import { useEffect, useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, ElectronicsUnits, SchematicPartInstance } from '@3da/core';
import {
  getActiveSheet,
  setUnitsAndGrid,
  updatePartFields,
  type SchematicSelection,
} from '../model/schematicOps';
import { GRID_PRESETS_MM } from '../model/units';
import { PartDepthSection } from './PartDepthSection';

export type SchematicInspectorPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly selection: SchematicSelection;
  readonly highlightedNetId: string | null;
  readonly pendingLabelName: string;
  readonly hasClipboard: boolean;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onPendingLabelChange: (name: string) => void;
  readonly onRotateSelection: () => void;
  readonly onMirrorSelection: () => void;
  readonly onCopySelection: () => void;
  readonly onPasteClipboard: () => void;
  readonly onDeleteSelection: () => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
};

function PartFieldsEditor(props: {
  readonly part: SchematicPartInstance;
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { part, data, onCommit } = props;
  const [refDraft, setRefDraft] = useState(part.refDes);
  const [valDraft, setValDraft] = useState(part.value);
  const [mpnDraft, setMpnDraft] = useState(part.mpn);
  useEffect(() => {
    setRefDraft(part.refDes);
    setValDraft(part.value);
    setMpnDraft(part.mpn);
  }, [part.id, part.refDes, part.value, part.mpn]);
  const commitFields = (): void => {
    const nextRef = refDraft.trim() || part.refDes;
    const nextVal = valDraft.trim() || part.value;
    const nextMpn = mpnDraft.trim();
    if (nextRef === part.refDes && nextVal === part.value && nextMpn === part.mpn) return;
    onCommit(
      updatePartFields(data, part.id, { refDes: nextRef, value: nextVal, mpn: nextMpn }),
      `Edit ${nextRef}`,
    );
  };
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') commitFields();
  };
  return (
    <div className="elec-fields" data-testid="elec-part-fields">
      <label className="elec-field">
        <span>RefDes</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-field-refdes"
          value={refDraft}
          onChange={(e) => {
            setRefDraft(e.target.value);
          }}
          onBlur={commitFields}
          onKeyDown={onEnter}
        />
      </label>
      <label className="elec-field">
        <span>Value</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-field-value"
          value={valDraft}
          onChange={(e) => {
            setValDraft(e.target.value);
          }}
          onBlur={commitFields}
          onKeyDown={onEnter}
        />
      </label>
      <label className="elec-field">
        <span>MPN</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-field-mpn"
          placeholder="Optional MPN"
          value={mpnDraft}
          onChange={(e) => {
            setMpnDraft(e.target.value);
          }}
          onBlur={commitFields}
          onKeyDown={onEnter}
        />
      </label>
    </div>
  );
}

function ActionButtons(props: {
  readonly hasPart: boolean;
  readonly hasAny: boolean;
  readonly hasClipboard: boolean;
  readonly onRotate: () => void;
  readonly onMirror: () => void;
  readonly onCopy: () => void;
  readonly onPaste: () => void;
  readonly onDelete: () => void;
}): ReactElement {
  return (
    <div className="elec-action-grid">
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-act-rotate"
        disabled={!props.hasPart}
        onClick={props.onRotate}
      >
        Rotate
      </button>
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-act-mirror"
        disabled={!props.hasPart}
        onClick={props.onMirror}
      >
        Mirror
      </button>
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-act-copy"
        disabled={!props.hasAny}
        onClick={props.onCopy}
      >
        Copy
      </button>
      <button
        type="button"
        className="elec-btn elec-btn--sm"
        data-testid="elec-act-paste"
        disabled={!props.hasClipboard}
        onClick={props.onPaste}
      >
        Paste
      </button>
      <button
        type="button"
        className="elec-btn elec-btn--sm elec-btn--danger"
        data-testid="elec-act-delete"
        disabled={!props.hasAny}
        onClick={props.onDelete}
      >
        Delete
      </button>
    </div>
  );
}

function UnifiedNetList(props: {
  readonly data: ElectronicsProjectData;
  readonly highlightedNetId: string | null;
  readonly onHighlightNet: (netId: string | null) => void;
}): ReactElement {
  if (props.data.nets.length === 0) {
    return <p className="elec-hint">Wire pins or add power symbols to build nets.</p>;
  }
  return (
    <ul className="elec-net-list" data-testid="elec-net-list">
      {props.data.nets.map((net) => {
        const active = props.highlightedNetId === net.id;
        return (
          <li key={net.id}>
            <button
              type="button"
              data-testid={`elec-net-${net.name}`}
              className={`elec-net-row${active ? ' elec-net-row--on' : ''}`}
              onClick={() => {
                props.onHighlightNet(active ? null : net.id);
              }}
            >
              <span>{net.name}</span>
              <span className="elec-net-row__meta">{net.pins.length} pins</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function UnitsAndGridSection(props: {
  readonly data: ElectronicsProjectData;
  readonly pendingLabelName: string;
  readonly onPendingLabelChange: (name: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const { data } = props;
  return (
    <>
      <div className="elec-unit-row" role="group" aria-label="Schematic units">
        {(['mm', 'mil', 'in'] as readonly ElectronicsUnits[]).map((u) => (
          <button
            key={u}
            type="button"
            data-testid={`elec-unit-${u}`}
            className={`elec-btn elec-btn--sm${data.units === u ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onCommit(setUnitsAndGrid(data, { units: u }), `Units: ${u}`);
            }}
          >
            {u}
          </button>
        ))}
      </div>
      <label className="elec-field">
        <span>Grid</span>
        <select
          className="elec-select"
          data-testid="elec-grid-select"
          value={String(data.gridMm)}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next) && next > 0) {
              props.onCommit(setUnitsAndGrid(data, { gridMm: next }), 'Change grid');
            }
          }}
        >
          {GRID_PRESETS_MM.map((g) => (
            <option key={g.mm} value={String(g.mm)}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      <label className="elec-field">
        <span>Net label text</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-label-input"
          value={props.pendingLabelName}
          onChange={(e) => {
            props.onPendingLabelChange(e.target.value);
          }}
        />
      </label>
    </>
  );
}

/** Right-side inspector for selected part fields, edit actions, units/grid, and unified netlist. */
export function SchematicInspectorPanel(props: SchematicInspectorPanelProps): ReactElement {
  const { data, selection } = props;
  const sheet = getActiveSheet(data);
  const selectedPart =
    selection.partIds.length === 1
      ? (sheet.parts.find((p) => p.id === selection.partIds[0]) ?? null)
      : null;
  const hasAny =
    selection.partIds.length > 0 ||
    selection.wireIds.length > 0 ||
    selection.labelIds.length > 0 ||
    selection.noConnectIds.length > 0;

  return (
    <div className="elec-panel__body" data-testid="elec-inspector-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Inspector & Nets</h2>
        <span className="elec-panel__sub">{data.nets.length} nets</span>
      </div>
      <UnitsAndGridSection
        data={data}
        pendingLabelName={props.pendingLabelName}
        onPendingLabelChange={props.onPendingLabelChange}
        onCommit={props.onCommit}
      />
      {selectedPart ? (
        <PartFieldsEditor part={selectedPart} data={data} onCommit={props.onCommit} />
      ) : (
        <p className="elec-hint">Select a part to edit RefDes, Value, and MPN.</p>
      )}
      <ActionButtons
        hasPart={selection.partIds.length > 0}
        hasAny={hasAny}
        hasClipboard={props.hasClipboard}
        onRotate={props.onRotateSelection}
        onMirror={props.onMirrorSelection}
        onCopy={props.onCopySelection}
        onPaste={props.onPasteClipboard}
        onDelete={props.onDeleteSelection}
      />
      <h3 className="elec-subhead">Unified Netlist</h3>
      <UnifiedNetList
        data={data}
        highlightedNetId={props.highlightedNetId}
        onHighlightNet={props.onHighlightNet}
      />
      <PartDepthSection data={data} selectedPart={selectedPart} onCommit={props.onCommit} />
    </div>
  );
}
