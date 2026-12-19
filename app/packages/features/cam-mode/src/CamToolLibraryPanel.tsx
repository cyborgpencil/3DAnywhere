import { useRef, useState, type ReactElement, type RefObject } from 'react';
import { type CamOperation, type CamTool } from '@3da/core';
import { DialogActionButtons, handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import { CamToolEditorFields } from './CamToolEditorFields';
import { createNewCamTool, duplicateCamTool } from './camToolLibraryStore';
import {
  CARVERA_COMMUNITY_CATEGORIES,
  CARVERA_COMMUNITY_GROUP,
  getCommunityToolCategory,
  type CarveraCommunityCategory,
} from './carveraCommunityTools';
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

function groupSlug(group: string): string {
  return group.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function ToolGroupBar(props: {
  readonly groupFilter: string;
  readonly onSelectGroup: (g: string) => void;
}): ReactElement {
  return (
    <div className="cam-seg cam-seg--wrap" role="group" aria-label="Tool group filter">
      {CAM_TOOL_GROUPS.map((g) => (
        <button
          key={g}
          type="button"
          className={`cam-seg__btn${props.groupFilter === g ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-tool-group-${groupSlug(g)}`}
          onClick={() => {
            props.onSelectGroup(g);
          }}
        >
          {g === CARVERA_COMMUNITY_GROUP ? 'Community' : g}
        </button>
      ))}
    </div>
  );
}

function CommunityCategoryBar(props: {
  readonly category: CarveraCommunityCategory;
  readonly onSelectCategory: (c: CarveraCommunityCategory) => void;
}): ReactElement {
  return (
    <div className="cam-seg cam-seg--wrap" role="group" aria-label="Community tool categories">
      {CARVERA_COMMUNITY_CATEGORIES.map((c) => (
        <button
          key={c}
          type="button"
          className={`cam-seg__btn${props.category === c ? ' cam-seg__btn--on' : ''}`}
          data-testid={`cam-tool-community-cat-${groupSlug(c)}`}
          onClick={() => {
            props.onSelectCategory(c);
          }}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

function ToolCrudBar(props: {
  readonly canDelete: boolean;
  readonly hasEditing: boolean;
  readonly onNew: () => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}): ReactElement {
  return (
    <div className="cam-csv-row">
      <button
        type="button"
        className="btn-secondary cam-btn--sec"
        data-testid="cam-tool-new"
        onClick={props.onNew}
      >
        + New tool
      </button>
      <button
        type="button"
        className="btn-secondary cam-btn--sec"
        data-testid="cam-tool-duplicate"
        disabled={!props.hasEditing}
        onClick={props.onDuplicate}
      >
        Duplicate
      </button>
      <button
        type="button"
        className="btn-secondary cam-btn--sec"
        data-testid="cam-tool-delete"
        disabled={!props.canDelete || !props.hasEditing}
        onClick={props.onDelete}
      >
        Delete
      </button>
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

function DeleteConfirmRow(props: {
  readonly toolName: string;
  readonly refCount: number;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  return (
    <div className="cam-warn-bar" data-testid="cam-tool-delete-confirm">
      <div>
        Delete &quot;{props.toolName}&quot;? Used by {props.refCount} operation
        {props.refCount === 1 ? '' : 's'}.
      </div>
      <div className="cam-csv-row">
        <button
          type="button"
          className="btn-secondary cam-btn--sec"
          data-testid="cam-tool-delete-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn-secondary cam-btn--sec"
          data-testid="cam-tool-delete-ok"
          onClick={props.onConfirm}
        >
          Confirm Delete
        </button>
      </div>
    </div>
  );
}

function filterToolsByGroupAndCategory(
  tools: readonly CamTool[],
  groupFilter: string,
  communityCat: CarveraCommunityCategory,
): readonly CamTool[] {
  if (groupFilter === 'All') return tools;
  if (groupFilter === CARVERA_COMMUNITY_GROUP) {
    return tools.filter((t) => {
      if ((t.group ?? '') !== CARVERA_COMMUNITY_GROUP) return false;
      if (communityCat === 'All') return true;
      return getCommunityToolCategory(t) === communityCat;
    });
  }
  return tools.filter((t) => (t.group ?? 'Roughing') === groupFilter);
}

function useToolLibraryState(props: {
  readonly tools: readonly CamTool[];
  readonly operations?: readonly CamOperation[] | undefined;
  readonly selectedToolId: string;
  readonly onSelectTool: (toolId: string) => void;
  readonly onDeleteTool?: ((toolId: string) => void) | undefined;
  readonly onImportTools?: ((tools: readonly CamTool[]) => void) | undefined;
}) {
  const initial = props.tools.find((t) => t.id === props.selectedToolId) ?? props.tools[0];
  const [editing, setEditing] = useState<CamTool | null>(initial ?? null);
  const [groupFilter, setGroupFilter] = useState('All');
  const [communityCat, setCommunityCat] = useState<CarveraCommunityCategory>('All');
  const [materialId, setMaterialId] = useState('wood-soft');
  const [csvStatus, setCsvStatus] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const visibleTools = filterToolsByGroupAndCategory(props.tools, groupFilter, communityCat);
  const refOpsCount = editing
    ? (props.operations ?? []).filter((o) => o.toolId === editing.id).length
    : 0;
  const commitDelete = (toolId: string): void => {
    const nextTool = props.tools.filter((t) => t.id !== toolId)[0] ?? null;
    props.onDeleteTool?.(toolId);
    setConfirmDeleteId(null);
    setEditing(nextTool);
    if (nextTool) props.onSelectTool(nextTool.id);
    setCsvStatus('Deleted tool from library.');
  };
  const handleNewTool = (): void => {
    const created = createNewCamTool(props.tools);
    props.onImportTools?.([created]);
    props.onSelectTool(created.id);
    setEditing(created);
    setGroupFilter('All');
    setCsvStatus(`Created T${String(created.toolNumber)} ${created.name}.`);
  };
  const handleDuplicateTool = (): void => {
    if (!editing) return;
    const dup = duplicateCamTool(editing, props.tools);
    props.onImportTools?.([dup]);
    props.onSelectTool(dup.id);
    setEditing(dup);
    setCsvStatus(`Duplicated as T${String(dup.toolNumber)} ${dup.name}.`);
  };
  const handleCsvText = (text: string): void => {
    const res = importToolsFromCsv(text, props.tools);
    if (res.added > 0 || res.updated > 0) {
      props.onImportTools?.(res.tools);
      setEditing(res.tools.find((t) => t.id === editing?.id) ?? res.tools[0] ?? null);
    }
    const summary = `Imported ${String(res.added)} added, ${String(res.updated)} updated.`;
    setCsvStatus(res.errors[0] ? `${summary} ${res.errors[0]}` : summary);
  };
  return {
    editing,
    setEditing,
    groupFilter,
    setGroupFilter,
    communityCat,
    setCommunityCat,
    materialId,
    setMaterialId,
    csvStatus,
    setCsvStatus,
    confirmDeleteId,
    setConfirmDeleteId,
    visibleTools,
    refOpsCount,
    commitDelete,
    handleNewTool,
    handleDuplicateTool,
    handleCsvText,
  };
}

function ToolLibraryHeaderControls(props: {
  readonly st: ReturnType<typeof useToolLibraryState>;
  readonly toolCount: number;
  readonly hasDeleteHandler: boolean;
}): ReactElement {
  const { st } = props;
  const confirmId = st.confirmDeleteId;
  return (
    <>
      <ToolGroupBar groupFilter={st.groupFilter} onSelectGroup={st.setGroupFilter} />
      {st.groupFilter === CARVERA_COMMUNITY_GROUP ? (
        <CommunityCategoryBar category={st.communityCat} onSelectCategory={st.setCommunityCat} />
      ) : null}
      <ToolCrudBar
        canDelete={props.toolCount > 1 && props.hasDeleteHandler}
        hasEditing={Boolean(st.editing)}
        onNew={st.handleNewTool}
        onDuplicate={st.handleDuplicateTool}
        onDelete={() => {
          if (!st.editing) return;
          if (st.refOpsCount > 0) st.setConfirmDeleteId(st.editing.id);
          else st.commitDelete(st.editing.id);
        }}
      />
      {confirmId && st.editing?.id === confirmId ? (
        <DeleteConfirmRow
          toolName={st.editing.name}
          refCount={st.refOpsCount}
          onCancel={() => {
            st.setConfirmDeleteId(null);
          }}
          onConfirm={() => {
            st.commitDelete(confirmId);
          }}
        />
      ) : null}
    </>
  );
}

/** Carvera Air / Metric CAM Tool Library v2 (`CAM-TOOLS`, Community group, CRUD, CSV import/export). */
export function CamToolLibraryPanel(props: {
  readonly tools: readonly CamTool[];
  readonly operations?: readonly CamOperation[] | undefined;
  readonly selectedToolId: string;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onDeleteTool?: ((toolId: string) => void) | undefined;
  readonly onImportTools?: ((tools: readonly CamTool[]) => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(ref, { onEscape: props.onClose });
  const st = useToolLibraryState(props);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label="CAM Tool Library"
      className="dlg-card cam-card cam-card--v1"
      data-testid="cam-tools-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, !st.editing, () => {
          if (st.editing) props.onSaveTool(st.editing);
        });
      }}
    >
      <ToolLibraryHeaderControls
        st={st}
        toolCount={props.tools.length}
        hasDeleteHandler={Boolean(props.onDeleteTool)}
      />
      <ToolListBox
        visibleTools={st.visibleTools}
        editingId={st.editing?.id}
        onPick={(t) => {
          st.setConfirmDeleteId(null);
          props.onSelectTool(t.id);
          st.setEditing(t);
        }}
      />
      {st.editing ? (
        <CamToolEditorFields
          tool={st.editing}
          materialId={st.materialId}
          onMaterialChange={st.setMaterialId}
          onChange={st.setEditing}
        />
      ) : null}
      <ToolCsvBar
        fileRef={fileRef}
        tools={props.tools}
        csvStatus={st.csvStatus}
        onImportText={st.handleCsvText}
        onExported={st.setCsvStatus}
      />
      <DialogActionButtons
        cancelTestId="cam-tools-cancel"
        applyTestId="cam-tools-apply"
        applyLabel="Use tool"
        cancelLabel="Close"
        applyDisabled={!st.editing}
        onCancel={props.onClose}
        onApply={() => {
          if (st.editing) props.onSaveTool(st.editing);
        }}
      />
    </div>
  );
}
