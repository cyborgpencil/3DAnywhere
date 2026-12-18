import { useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { CamSetupRecord } from '@3da/core';
import './camMode.css';

function setupBadgeLabel(rec: CamSetupRecord | undefined): string {
  if (!rec) return '';
  if (rec.builtIn) return 'Built-in';
  if (rec.autoPreserved) return 'Auto-preserved';
  return 'Saved';
}

function setupOptionLabel(rec: CamSetupRecord): string {
  if (rec.builtIn) return `${rec.name} (Built-in)`;
  if (rec.autoPreserved) return `${rec.name} (Preserved)`;
  return rec.name;
}

function SavedSetupActionsRow(props: {
  readonly activeRec: CamSetupRecord | undefined;
  readonly isBuiltIn: boolean;
  readonly canDelete: boolean;
  readonly setupCount: number;
  readonly onSave: () => void;
  readonly onStartSaveAs: () => void;
  readonly onDuplicate: () => void;
  readonly onStartRename: () => void;
  readonly onStartDelete: () => void;
}): ReactElement {
  return (
    <div className="cam-saved-actions">
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-save"
        disabled={props.isBuiltIn}
        title={
          props.isBuiltIn
            ? 'Built-in preset cannot be overwritten; use Save As or Duplicate.'
            : 'Save changes to the active setup'
        }
        onClick={props.onSave}
      >
        Save
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-save-as"
        onClick={props.onStartSaveAs}
      >
        Save As…
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-duplicate"
        disabled={!props.activeRec}
        onClick={props.onDuplicate}
      >
        Duplicate
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-rename"
        disabled={props.isBuiltIn || !props.activeRec}
        title={props.isBuiltIn ? 'Built-in presets cannot be renamed.' : 'Rename active setup'}
        onClick={props.onStartRename}
      >
        Rename
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-delete"
        disabled={!props.canDelete}
        title={
          props.isBuiltIn
            ? 'Built-in presets cannot be deleted.'
            : props.setupCount <= 1
              ? 'Keep at least one setup.'
              : 'Delete the active setup'
        }
        onClick={props.onStartDelete}
      >
        Delete
      </button>
    </div>
  );
}

function SavedSetupNameForm(props: {
  readonly mode: 'save-as' | 'rename';
  readonly draft: string;
  readonly onChange: (val: string) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div className="cam-saved-inline-form" data-testid="cam-setup-name-form">
      <input
        type="text"
        className="cam-inp cam-saved-name-inp"
        data-testid="cam-setup-name-input"
        aria-label={props.mode === 'save-as' ? 'New setup name' : 'Rename setup'}
        placeholder="Setup name"
        value={props.draft}
        autoFocus
        onChange={(e) => {
          props.onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            props.onSubmit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            props.onCancel();
          }
        }}
      />
      <button
        type="button"
        className="dlg-btn cam-btn--mini cam-btn--attn"
        data-testid="cam-setup-name-confirm"
        disabled={!props.draft.trim()}
        onClick={props.onSubmit}
      >
        {props.mode === 'save-as' ? 'Create' : 'Apply'}
      </button>
      <button
        type="button"
        className="dlg-btn cam-btn--mini"
        data-testid="cam-setup-name-cancel"
        onClick={props.onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

function SavedSetupDeleteModal(props: {
  readonly target: CamSetupRecord;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const content = (
    <div className="cam-delete-backdrop" role="presentation">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="Delete saved setup"
        className="dlg-card cam-delete-modal"
        data-testid="cam-setup-delete-modal"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            props.onCancel();
          }
        }}
      >
        <div className="cam-delete-modal__title">Delete Saved Setup?</div>
        <p className="cam-delete-modal__body">
          Delete &ldquo;{props.target.name}&rdquo; from this project&apos;s saved setups? This
          cannot be undone. Built-in presets stay available.
        </p>
        <div className="cam-delete-modal__actions">
          <button
            type="button"
            className="dlg-btn"
            data-testid="cam-setup-delete-cancel"
            onClick={props.onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dlg-btn cam-btn--attn"
            data-testid="cam-setup-delete-confirm"
            onClick={props.onConfirm}
          >
            Delete Setup
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

export type CamSavedSetupsBarProps = {
  readonly setups: readonly CamSetupRecord[];
  readonly activeSetupId: string;
  readonly onSelect: (setupId: string) => void;
  readonly onSave: () => void;
  readonly onSaveAs: (name: string) => void;
  readonly onDuplicate: (setupId: string) => void;
  readonly onRename: (setupId: string, name: string) => void;
  readonly onDelete: (setupId: string) => void;
};

function SavedSetupSelectHeader(props: {
  readonly setups: readonly CamSetupRecord[];
  readonly activeSetupId: string;
  readonly badgeText: string;
  readonly isBuiltIn: boolean;
  readonly isPreserved: boolean;
  readonly onSelect: (id: string) => void;
}): ReactElement {
  return (
    <>
      <div className="cam-saved-header">
        <span className="dlg-row__label">Saved Setup</span>
        {props.badgeText ? (
          <span
            className={`cam-saved-badge${props.isBuiltIn ? ' cam-saved-badge--builtin' : ''}${props.isPreserved ? ' cam-saved-badge--preserved' : ''}`}
            data-testid="cam-saved-setup-badge"
          >
            {props.badgeText}
          </span>
        ) : null}
      </div>
      <select
        className="cam-sel cam-saved-select"
        aria-label="Saved CAM setup"
        data-testid="cam-saved-setup-select"
        value={props.activeSetupId}
        onChange={(e) => {
          props.onSelect(e.target.value);
        }}
      >
        {props.setups.map((rec) => (
          <option key={rec.id} value={rec.id}>
            {setupOptionLabel(rec)}
          </option>
        ))}
      </select>
    </>
  );
}

/** Saved setup selector dropdown, manager buttons, inline Save As/Rename form, and delete confirm modal. */
export function CamSavedSetupsBar(props: CamSavedSetupsBarProps): ReactElement {
  const [nameMode, setNameMode] = useState<'none' | 'save-as' | 'rename'>('none');
  const [nameDraft, setNameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CamSetupRecord | null>(null);
  const activeRec = props.setups.find((s) => s.id === props.activeSetupId);
  const isBuiltIn = activeRec?.builtIn === true;
  const canDelete = Boolean(activeRec) && !isBuiltIn && props.setups.length > 1;
  const submitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    if (nameMode === 'save-as') props.onSaveAs(trimmed);
    else if (nameMode === 'rename' && activeRec) props.onRename(activeRec.id, trimmed);
    setNameMode('none');
    setNameDraft('');
  };
  return (
    <div className="cam-saved-bar" data-testid="cam-saved-setups-bar">
      <SavedSetupSelectHeader
        setups={props.setups}
        activeSetupId={props.activeSetupId}
        badgeText={setupBadgeLabel(activeRec)}
        isBuiltIn={isBuiltIn}
        isPreserved={Boolean(activeRec?.autoPreserved)}
        onSelect={(id) => {
          props.onSelect(id);
          setNameMode('none');
        }}
      />
      <SavedSetupActionsRow
        activeRec={activeRec}
        isBuiltIn={isBuiltIn}
        canDelete={canDelete}
        setupCount={props.setups.length}
        onSave={props.onSave}
        onStartSaveAs={() => {
          setNameDraft(activeRec ? `${activeRec.name} Custom` : 'New Setup');
          setNameMode('save-as');
        }}
        onDuplicate={() => {
          if (activeRec) props.onDuplicate(activeRec.id);
        }}
        onStartRename={() => {
          setNameDraft(activeRec?.name ?? '');
          setNameMode('rename');
        }}
        onStartDelete={() => {
          if (activeRec && canDelete) setDeleteTarget(activeRec);
        }}
      />
      {nameMode !== 'none' ? (
        <SavedSetupNameForm
          mode={nameMode}
          draft={nameDraft}
          onChange={setNameDraft}
          onSubmit={submitName}
          onCancel={() => {
            setNameMode('none');
          }}
        />
      ) : null}
      {deleteTarget ? (
        <SavedSetupDeleteModal
          target={deleteTarget}
          onCancel={() => {
            setDeleteTarget(null);
          }}
          onConfirm={() => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            props.onDelete(id);
          }}
        />
      ) : null}
    </div>
  );
}
