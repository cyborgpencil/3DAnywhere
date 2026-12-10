import { useRef, useState, type ReactElement, type RefObject } from 'react';
import { isFeatureEnabled, type CamTool } from '@3da/core';
import { DialogActionButtons, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import { CamToolEditorFields } from './CamToolEditorFields';
import { exportToolsToCsv, importToolsFromCsv } from './toolLibraryCsv';
import { CAM_TOOL_GROUPS } from './toolLibraryPresets';
import './camMode.css';

function downloadCsvFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 500);
}

function ToolGroupBar(props: {
  readonly groupFilter: string;
  readonly onSelectGroup: (g: string) => void;
}): ReactElement {
  return (
    <div className="cam-seg" role="group" aria-label="Tool group filter">
      {CAM_TOOL_GROUPS.map((g) => (
        <button
          key={g}
          type="button"
          className={`cam-seg__btn${props.groupFilter === g ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-tool-group-${g.toLowerCase()}`}
          onClick={() => {
            props.onSelectGroup(g);
          }}
        >
          {g}
        </button>
      ))}
    </div>
  );
}

function ToolCsvBar(props: {
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly tools: readonly CamTool[];
  readonly csvStatus: string | null;
  readonly onImportText: (text: string) => void;
  readonly onExported: (status: string) => void;
}): ReactElement {
  return (
    <>
      <div className="cam-csv-row">
        <input
          ref={props.fileRef}
          type="file"
          accept=".csv,text/csv"
          className="cam-hidden-file"
          data-testid="cam-tools-csv-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void file.text().then(props.onImportText);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn-secondary cam-btn--sec"
          data-testid="cam-tools-import-csv"
          onClick={() => {
            props.fileRef.current?.click();
          }}
        >
          Import CSV
        </button>
        <button
          type="button"
          className="btn-secondary cam-btn--sec"
          data-testid="cam-tools-export-csv"
          onClick={() => {
            downloadCsvFile('cam-tool-library.csv', exportToolsToCsv(props.tools));
            props.onExported(`Exported ${String(props.tools.length)} tools to CSV.`);
          }}
        >
          Export CSV
        </button>
      </div>
      {props.csvStatus ? (
        <div className="cam-summary" data-testid="cam-tools-csv-status">
          {props.csvStatus}
        </div>
      ) : null}
    </>
  );
}

function ToolListBox(props: {
  readonly visibleTools: readonly CamTool[];
  readonly editingId: string | undefined;
  readonly onPick: (tool: CamTool) => void;
}): ReactElement {
  return (
    <div className="cam-tool-list" role="listbox" aria-label="Cutter list">
      {props.visibleTools.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`cam-tool-item${props.editingId === t.id ? ' cam-tool-item--active' : ''}`}
          data-testid={`cam-tool-item-${t.id}`}
          onClick={() => {
            props.onPick(t);
          }}
        >
          <span>
            T{t.toolNumber} {t.name}
            {t.enabled === false ? ' (off)' : ''}
          </span>
          <span>
            {t.diameterMm}mm {t.kind}
          </span>
        </button>
      ))}
    </div>
  );
}

function ToolLibraryFooter(props: {
  readonly v1: boolean;
  readonly fileRef: RefObject<HTMLInputElement | null>;
  readonly tools: readonly CamTool[];
  readonly csvStatus: string | null;
  readonly editing: CamTool | null;
  readonly onImportText: (text: string) => void;
  readonly onExported: (status: string) => void;
  readonly onClose: () => void;
  readonly onSaveTool: (tool: CamTool) => void;
}): ReactElement {
  return (
    <>
      {props.v1 ? (
        <ToolCsvBar
          fileRef={props.fileRef}
          tools={props.tools}
          csvStatus={props.csvStatus}
          onImportText={props.onImportText}
          onExported={props.onExported}
        />
      ) : null}
      <DialogActionButtons
        cancelTestId="cam-tools-cancel"
        applyTestId="cam-tools-apply"
        applyLabel="Use tool"
        cancelLabel="Close"
        applyDisabled={!props.editing}
        onCancel={props.onClose}
        onApply={() => {
          if (props.editing) props.onSaveTool(props.editing);
        }}
      />
    </>
  );
}

/** Carvera Air / Metric CAM Tool Library v2 (`CAM-TOOLS`, CSV import/export, `cam-v1-01`). */
export function CamToolLibraryPanel(props: {
  readonly tools: readonly CamTool[];
  readonly selectedToolId: string;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onImportTools?: ((tools: readonly CamTool[]) => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const v1 = isFeatureEnabled('camV1');
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const initial = props.tools.find((t) => t.id === props.selectedToolId) ?? props.tools[0];
  const [editing, setEditing] = useState<CamTool | null>(initial ?? null);
  const [groupFilter, setGroupFilter] = useState('All');
  const [materialId, setMaterialId] = useState('wood-soft');
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  const visibleTools =
    v1 && groupFilter !== 'All'
      ? props.tools.filter((t) => (t.group ?? 'Roughing') === groupFilter)
      : props.tools;

  const handleCsvText = (text: string): void => {
    const res = importToolsFromCsv(text, props.tools);
    if (res.added > 0 || res.updated > 0) {
      props.onImportTools?.(res.tools);
      setEditing(res.tools.find((t) => t.id === editing?.id) ?? res.tools[0] ?? null);
    }
    const summary = `Imported ${String(res.added)} added, ${String(res.updated)} updated.`;
    const errText = res.errors[0];
    setCsvStatus(errText ? `${summary} ${errText}` : summary);
  };

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="CAM Tool Library"
      className={`dlg-card cam-card${v1 ? ' cam-card--v1' : ''}`}
      data-testid="cam-tools-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, !editing, () => {
          if (editing) props.onSaveTool(editing);
        });
      }}
    >
      {v1 ? <ToolGroupBar groupFilter={groupFilter} onSelectGroup={setGroupFilter} /> : null}
      <ToolListBox
        visibleTools={visibleTools}
        editingId={editing?.id}
        onPick={(t) => {
          props.onSelectTool(t.id);
          setEditing(t);
        }}
      />
      {editing ? (
        <CamToolEditorFields
          tool={editing}
          v1={v1}
          materialId={materialId}
          onMaterialChange={setMaterialId}
          onChange={setEditing}
        />
      ) : null}
      <ToolLibraryFooter
        v1={v1}
        fileRef={fileRef}
        tools={props.tools}
        csvStatus={csvStatus}
        editing={editing}
        onImportText={handleCsvText}
        onExported={setCsvStatus}
        onClose={props.onClose}
        onSaveTool={props.onSaveTool}
      />
    </div>
  );
}
