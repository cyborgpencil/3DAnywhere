import type { ChangeEvent, ReactElement, RefObject } from 'react';
import type { NodeId } from '@3da/core';
import type { FileMenuProject, Import3dDialogProps, ShareSheetTarget } from '@3da/ui';
import {
  LazyAboutDialog,
  LazyConfirmFileDialog,
  LazyImport3dDialog,
  LazyRenameProjectDialog,
  LazySaveAsProjectDialog,
  LazyShareSheetDialog,
} from '../panels/LazyPanels';

export type FileCommandsChromeProps = {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly imageInputRef: RefObject<HTMLInputElement | null>;
  readonly onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly renameOpen: boolean;
  readonly renameValue: string;
  readonly onRenameValue: (value: string) => void;
  readonly onApplyRename: () => void;
  readonly onCancelRename: () => void;
  readonly saveAsOpen: boolean;
  readonly saveAsTitle: string;
  readonly saveAsValue: string;
  readonly saveAsProjects: readonly FileMenuProject[];
  readonly currentProjectId: NodeId;
  readonly onSaveAsValue: (value: string) => void;
  readonly onApplySaveAs: () => void;
  readonly onSelectSaveAsExisting: (project: FileMenuProject) => void;
  readonly onCancelSaveAs: () => void;
  readonly overwriteTarget: FileMenuProject | null;
  readonly onConfirmOverwrite: () => void;
  readonly onCancelOverwrite: () => void;
  readonly deleteOpen: boolean;
  readonly onConfirmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly restoreOpen: boolean;
  readonly onConfirmRestore: () => void;
  readonly onCancelRestore: () => void;
  readonly aboutOpen: boolean;
  readonly onCloseAbout: () => void;
  readonly shareSheetTarget: ShareSheetTarget | null;
  readonly shareSheetItemLabel?: string | undefined;
  readonly shareSheetProjectName: string;
  readonly shareSheetLayFlat: boolean;
  readonly shareSheetHasReferenceScans?: boolean | undefined;
  readonly shareSheetIncludeReferenceScans?: boolean | undefined;
  readonly onToggleShareSheetIncludeScans?: (() => void) | undefined;
  readonly onShareLinkCopied: () => void;
  readonly onShareLinkCopyError: () => void;
  readonly onShareSheetGoogleDrive: () => void;
  readonly onShareSheetDownload: () => void;
  readonly onShareSheetMore: () => void;
  readonly onCloseShareSheet: () => void;
  readonly import3d: Omit<Import3dDialogProps, 'visible'> & { readonly open: boolean };
  readonly appVersion: string;
};

function SaveAsDialogsChrome(props: FileCommandsChromeProps): ReactElement {
  return (
    <>
      {props.saveAsOpen && !props.overwriteTarget ? (
        <LazySaveAsProjectDialog
          visible
          title={props.saveAsTitle}
          value={props.saveAsValue}
          existingProjects={props.saveAsProjects}
          currentProjectId={props.currentProjectId}
          onChange={props.onSaveAsValue}
          onSave={props.onApplySaveAs}
          onSelectExisting={props.onSelectSaveAsExisting}
          onCancel={props.onCancelSaveAs}
        />
      ) : null}
      {props.overwriteTarget ? (
        <LazyConfirmFileDialog
          visible
          testId="file-save-overwrite-dialog"
          title={`Overwrite "${props.overwriteTarget.name}"?`}
          body={`Replace the saved project "${props.overwriteTarget.name}" and wipe its previous snapshots in browser storage with your current work? This cannot be undone.`}
          confirmLabel="Overwrite"
          confirmTestId="file-save-overwrite-confirm"
          onConfirm={props.onConfirmOverwrite}
          onCancel={props.onCancelOverwrite}
        />
      ) : null}
    </>
  );
}

function ShareAndAboutDialogsChrome(props: FileCommandsChromeProps): ReactElement {
  return (
    <>
      {props.aboutOpen ? (
        <LazyAboutDialog visible appVersion={props.appVersion} onClose={props.onCloseAbout} />
      ) : null}
      {props.shareSheetTarget !== null || Boolean(props.shareSheetItemLabel) ? (
        <LazyShareSheetDialog
          visible
          projectName={props.shareSheetProjectName}
          target={props.shareSheetTarget ?? undefined}
          itemLabel={props.shareSheetItemLabel}
          layFlat={props.shareSheetLayFlat}
          hasReferenceScans={props.shareSheetHasReferenceScans}
          includeReferenceScans={props.shareSheetIncludeReferenceScans}
          onToggleIncludeReferenceScans={props.onToggleShareSheetIncludeScans}
          onGoogleDrive={props.onShareSheetGoogleDrive}
          onDownload={props.onShareSheetDownload}
          onCopied={props.onShareLinkCopied}
          onCopyError={props.onShareLinkCopyError}
          onMore={props.onShareSheetMore}
          onClose={props.onCloseShareSheet}
        />
      ) : null}
    </>
  );
}

/** Hidden file input and confirm dialogs for project file commands. */
export function FileCommandsChrome(props: FileCommandsChromeProps): ReactElement {
  return (
    <>
      <input
        ref={props.inputRef}
        type="file"
        hidden
        accept=".3da,.stl,.3mf,.step,.stp,.iges,.igs,.obj,.ply,.gltf,.glb,.png,.jpg,.jpeg,.webp"
        data-testid="file-open-input"
        onChange={props.onFileChange}
      />
      <input
        ref={props.imageInputRef}
        type="file"
        hidden
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        data-testid="image-import-input"
        onChange={props.onImageFileChange}
      />
      {props.renameOpen ? (
        <LazyRenameProjectDialog
          visible
          value={props.renameValue}
          onChange={props.onRenameValue}
          onApply={props.onApplyRename}
          onCancel={props.onCancelRename}
        />
      ) : null}
      <SaveAsDialogsChrome {...props} />
      {props.deleteOpen ? (
        <LazyConfirmFileDialog
          visible
          testId="file-delete-dialog"
          title="Delete this project?"
          body="The project is removed from this device. An exported .3da file is the durable backup."
          confirmLabel="Delete"
          confirmTestId="file-delete-confirm"
          onConfirm={props.onConfirmDelete}
          onCancel={props.onCancelDelete}
        />
      ) : null}
      {props.restoreOpen ? (
        <LazyConfirmFileDialog
          visible
          testId="file-restore-dialog"
          title="Restore this snapshot?"
          body="Replaces the open project and screen state with the selected snapshot. Autosave still keeps recent work."
          confirmLabel="Restore"
          confirmTestId="file-restore-confirm"
          onConfirm={props.onConfirmRestore}
          onCancel={props.onCancelRestore}
        />
      ) : null}
      <ShareAndAboutDialogsChrome {...props} />
      {props.import3d.open ? (
        <LazyImport3dDialog
          visible
          busy={props.import3d.busy}
          error={props.import3d.error}
          stagedFile={props.import3d.stagedFile}
          units={props.import3d.units}
          onPickFile={props.import3d.onPickFile}
          onChangeUnits={props.import3d.onChangeUnits}
          onConfirm={props.import3d.onConfirm}
          onCancel={props.import3d.onCancel}
        />
      ) : null}
    </>
  );
}
