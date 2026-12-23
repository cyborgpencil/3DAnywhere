import { useState, type ReactElement } from 'react';
import type { ElectronicsProjectData, SchematicPaperSize } from '@3da/core';
import { parseBusMembers } from '../model/busOps';
import { getActiveSheet } from '../model/schematicOps';
import { HierarchyModuleSection } from './HierarchyModuleSection';
import {
  addSchematicSheet,
  defaultTitleBlock,
  deleteSchematicSheet,
  renameSchematicSheet,
  reorderSchematicSheet,
  setActiveSheet,
  updateSheetTitleBlock,
} from '../model/sheetOps';

export type SheetManagerPanelProps = {
  readonly data: ElectronicsProjectData;
  readonly pendingBusName: string;
  readonly onPendingBusNameChange: (name: string) => void;
  readonly onPickBusMemberLabel: (memberName: string) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
};

function SheetRow(props: {
  readonly name: string;
  readonly sheetId: string;
  readonly index: number;
  readonly total: number;
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onDelete: () => void;
}): ReactElement {
  return (
    <li className="elec-sheet-row">
      <button
        type="button"
        data-testid={`elec-sheet-row-${String(props.index + 1)}`}
        className={`elec-part-row${props.active ? ' elec-part-row--on' : ''}`}
        onClick={props.onSelect}
      >
        <span className="elec-part-row__name">{props.name}</span>
        <span className="elec-part-row__meta">#{props.index + 1}</span>
      </button>
      <div className="elec-sheet-row__acts">
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          aria-label="Move sheet up"
          disabled={props.index === 0}
          onClick={() => {
            props.onMove(-1);
          }}
        >
          ↑
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm"
          aria-label="Move sheet down"
          disabled={props.index >= props.total - 1}
          onClick={() => {
            props.onMove(1);
          }}
        >
          ↓
        </button>
        <button
          type="button"
          className="elec-btn elec-btn--sm elec-btn--danger"
          aria-label="Delete sheet"
          disabled={props.total <= 1}
          onClick={props.onDelete}
        >
          ×
        </button>
      </div>
    </li>
  );
}

function TitleBlockMetaFields(props: {
  readonly tb: ReturnType<typeof defaultTitleBlock>;
  readonly onPatch: (patch: Partial<ReturnType<typeof defaultTitleBlock>>) => void;
}): ReactElement {
  const { tb, onPatch } = props;
  return (
    <>
      <div className="elec-two-col">
        <label className="elec-field">
          <span>Rev</span>
          <input
            type="text"
            className="elec-input"
            data-testid="elec-tb-rev"
            value={tb.revision}
            onChange={(e) => {
              onPatch({ revision: e.target.value });
            }}
          />
        </label>
        <label className="elec-field">
          <span>Paper</span>
          <select
            className="elec-select"
            data-testid="elec-tb-paper"
            value={tb.paperSize}
            onChange={(e) => {
              onPatch({ paperSize: e.target.value as SchematicPaperSize });
            }}
          >
            <option value="A4">A4</option>
            <option value="A3">A3</option>
            <option value="Letter">Letter</option>
          </select>
        </label>
      </div>
      <label className="elec-field">
        <span>Author</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-tb-author"
          value={tb.author}
          onChange={(e) => {
            onPatch({ author: e.target.value });
          }}
        />
      </label>
      <label className="elec-check-row">
        <input
          type="checkbox"
          data-testid="elec-tb-frame-toggle"
          checked={tb.frameVisible}
          onChange={(e) => {
            onPatch({ frameVisible: e.target.checked });
          }}
        />
        <span>Show frame & title block</span>
      </label>
    </>
  );
}

function TitleBlockForm(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  const sheet = getActiveSheet(props.data);
  const tb = sheet.titleBlock ?? defaultTitleBlock(sheet.name);
  const [nameDraft, setNameDraft] = useState(sheet.name);
  const patchTb = (patch: Partial<typeof tb>): void => {
    props.onCommit(updateSheetTitleBlock(props.data, sheet.id, patch), 'Update title block');
  };
  return (
    <div className="elec-fields" data-testid="elec-titleblock-form">
      <label className="elec-field">
        <span>Active sheet name</span>
        <div className="elec-inline-row">
          <input
            type="text"
            className="elec-input"
            data-testid="elec-sheet-rename-input"
            value={nameDraft}
            onChange={(e) => {
              setNameDraft(e.target.value);
            }}
          />
          <button
            type="button"
            className="elec-btn elec-btn--sm"
            data-testid="elec-sheet-rename-btn"
            onClick={() => {
              props.onCommit(renameSchematicSheet(props.data, sheet.id, nameDraft), 'Rename sheet');
            }}
          >
            Set
          </button>
        </div>
      </label>
      <label className="elec-field">
        <span>Title</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-tb-title"
          value={tb.title}
          onChange={(e) => {
            patchTb({ title: e.target.value });
          }}
        />
      </label>
      <TitleBlockMetaFields tb={tb} onPatch={patchTb} />
    </div>
  );
}

/** Manages multi-sheet list, title block metadata, and ranged bus members. */
export function SheetManagerPanel(props: SheetManagerPanelProps): ReactElement {
  const { data } = props;
  const members = parseBusMembers(props.pendingBusName);
  return (
    <div className="elec-panel__body" data-testid="elec-sheets-panel">
      <div className="elec-panel__hd">
        <h2 className="elec-panel__title">Sheets & Buses</h2>
        <button
          type="button"
          className="elec-btn elec-btn--sm elec-btn--primary"
          data-testid="elec-sheet-add"
          onClick={() => {
            props.onCommit(addSchematicSheet(data).data, 'Add sheet');
          }}
        >
          + Sheet
        </button>
      </div>
      <ul className="elec-part-list" data-testid="elec-sheet-list">
        {data.sheets.map((s, idx) => (
          <SheetRow
            key={s.id}
            name={s.name}
            sheetId={s.id}
            index={idx}
            total={data.sheets.length}
            active={s.id === data.activeSheetId}
            onSelect={() => {
              props.onCommit(setActiveSheet(data, s.id), `Switch to ${s.name}`);
            }}
            onMove={(delta) => {
              props.onCommit(reorderSchematicSheet(data, s.id, delta), 'Reorder sheet');
            }}
            onDelete={() => {
              props.onCommit(deleteSchematicSheet(data, s.id), 'Delete sheet');
            }}
          />
        ))}
      </ul>
      <h3 className="elec-subhead">Title Block</h3>
      <TitleBlockForm data={data} onCommit={props.onCommit} />
      <h3 className="elec-subhead">Ranged Bus</h3>
      <label className="elec-field">
        <span>Active bus spec</span>
        <input
          type="text"
          className="elec-input"
          data-testid="elec-bus-input"
          placeholder="DATA[0..7]"
          value={props.pendingBusName}
          onChange={(e) => {
            props.onPendingBusNameChange(e.target.value);
          }}
        />
      </label>
      <div className="elec-chip-row" data-testid="elec-bus-members">
        {members.slice(0, 12).map((member) => (
          <button
            key={member}
            type="button"
            data-testid={`elec-bus-member-${member}`}
            className="elec-chip"
            onClick={() => {
              props.onPickBusMemberLabel(member);
            }}
          >
            {member}
          </button>
        ))}
      </div>
      <HierarchyModuleSection data={data} onCommit={props.onCommit} />
    </div>
  );
}
