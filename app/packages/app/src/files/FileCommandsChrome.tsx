import type { ChangeEvent, ReactElement, RefObject } from 'react';
import { AboutDialog, ConfirmFileDialog, RenameProjectDialog } from '@3da/ui';

export type FileCommandsChromeProps = {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly renameOpen: boolean;
  readonly renameValue: string;
  readonly onRenameValue: (value: string) => void;
  readonly onApplyRename: () => void;
  readonly onCancelRename: () => void;
  readonly deleteOpen: boolean;
  readonly onConfirmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly restoreOpen: boolean;
  readonly onConfirmRestore: () => void;
  readonly onCancelRestore: () => void;
  readonly aboutOpen: boolean;
  readonly onCloseAbout: () => void;
  readonly appVersion: string;
};

/** Hidden file input and confirm dialogs for project file commands. */
export function FileCommandsChrome(props: FileCommandsChromeProps): ReactElement {
  return (
    <>
      <input
        ref={props.inputRef}
        type="file"
        hidden
        accept=".3da,.stl,.3mf,.step,.stp"
        data-testid="file-open-input"
        onChange={props.onFileChange}
      />
      <RenameProjectDialog
        visible={props.renameOpen}
        value={props.renameValue}
        onChange={props.onRenameValue}
        onApply={props.onApplyRename}
        onCancel={props.onCancelRename}
      />
      <ConfirmFileDialog
        visible={props.deleteOpen}
        testId="file-delete-dialog"
        title="Delete this project?"
        body="The project is removed from this device. An exported .3da file is the durable backup."
        confirmLabel="Delete"
        confirmTestId="file-delete-confirm"
        onConfirm={props.onConfirmDelete}
        onCancel={props.onCancelDelete}
      />
      <ConfirmFileDialog
        visible={props.restoreOpen}
        testId="file-restore-dialog"
        title="Restore this snapshot?"
        body="The current document is replaced by the selected snapshot. Autosave still keeps recent work."
        confirmLabel="Restore"
        confirmTestId="file-restore-confirm"
        onConfirm={props.onConfirmRestore}
        onCancel={props.onCancelRestore}
      />
      <AboutDialog
        visible={props.aboutOpen}
        appVersion={props.appVersion}
        onClose={props.onCloseAbout}
      />
    </>
  );
}
