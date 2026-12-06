import type { ChangeEvent, RefObject } from 'react';
import type { FileCommandsChromeProps } from './FileCommandsChrome';
import type { AppRuntime } from '../runtime';
import {
  deleteOpenProject,
  renameOpenProject,
  restoreSnapshot,
  type ShowToast,
} from './projectFileActions';

export type FileChromeState = {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly imageInputRef: RefObject<HTMLInputElement | null>;
  readonly onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly renameOpen: boolean;
  readonly renameValue: string;
  readonly setRenameOpen: (value: boolean) => void;
  readonly setRenameValue: (value: string) => void;
  readonly deleteOpen: boolean;
  readonly setDeleteOpen: (value: boolean) => void;
  readonly restoreId: string | null;
  readonly setRestoreId: (value: string | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
  readonly aboutOpen: boolean;
  readonly setAboutOpen: (value: boolean) => void;
};

/** Maps hook state to FileCommandsChrome props, including confirm handlers. */
export function buildFileChromeProps(state: FileChromeState): FileCommandsChromeProps {
  return {
    inputRef: state.inputRef,
    onFileChange: state.onFileChange,
    imageInputRef: state.imageInputRef,
    onImageFileChange: state.onImageFileChange,
    renameOpen: state.renameOpen,
    renameValue: state.renameValue,
    onRenameValue: state.setRenameValue,
    onApplyRename: () => {
      state.setRenameOpen(false);
      state.run(async () => {
        await renameOpenProject(state.runtime, state.renameValue);
        state.showToast(`Renamed to ${state.renameValue}`);
      }, 'Rename failed.');
    },
    onCancelRename: () => {
      state.setRenameOpen(false);
    },
    deleteOpen: state.deleteOpen,
    onConfirmDelete: () => {
      state.setDeleteOpen(false);
      state.run(async () => {
        await deleteOpenProject(state.runtime);
        state.showToast('Project deleted');
      }, 'Delete failed.');
    },
    onCancelDelete: () => {
      state.setDeleteOpen(false);
    },
    restoreOpen: state.restoreId !== null,
    onConfirmRestore: () => {
      const id = state.restoreId;
      state.setRestoreId(null);
      if (id) {
        state.run(async () => {
          await restoreSnapshot(state.runtime, id);
          state.showToast('Snapshot restored');
        }, 'Restore failed.');
      }
    },
    onCancelRestore: () => {
      state.setRestoreId(null);
    },
    aboutOpen: state.aboutOpen,
    onCloseAbout: () => {
      state.setAboutOpen(false);
    },
    appVersion: '0.0.0',
  };
}
