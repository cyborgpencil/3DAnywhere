import {
  downloadFile,
  formatShareExportToast,
  isChromiumWebSharePermittedFile,
  isFileShareSupported,
  shareExportFile,
  wrapFileAsTextPlain,
} from '@3da/io';
import { openGoogleDriveTab } from './googleDriveUrl';
import type { ShowToast } from './projectFileActions';

export const SHARE_SHEET_UNAVAILABLE_MSG =
  'Could not open the device share sheet — use Google Drive or Download';

export type PreparedCustomShareFile = {
  readonly file: File;
  readonly txtFile: File | null;
  readonly projectName: string;
  readonly itemLabel: string;
  readonly laidFlat?: boolean | undefined;
  readonly onAfterExport?: (() => void) | undefined;
};

type CustomShareListener = () => void;

let currentCustomShare: PreparedCustomShareFile | null = null;
const customShareListeners = new Set<CustomShareListener>();

function emitCustomShareChange(): void {
  for (const listener of customShareListeners) listener();
}

/** Subscribes to custom file requests for the root unified Share choices sheet. */
export function subscribeCustomShareSheet(listener: CustomShareListener): () => void {
  customShareListeners.add(listener);
  return () => {
    customShareListeners.delete(listener);
  };
}

/** Returns the active custom file open in the unified Share choices sheet, or null. */
export function getCustomShareSheet(): PreparedCustomShareFile | null {
  return currentCustomShare;
}

/** Opens the unified Share choices sheet for a pre-built custom export file. */
export function openCustomShareSheet(entry: PreparedCustomShareFile): void {
  currentCustomShare = entry;
  emitCustomShareChange();
}

/** Closes any custom export file currently shown in the unified Share choices sheet. */
export function closeCustomShareSheet(): void {
  if (currentCustomShare === null) return;
  currentCustomShare = null;
  emitCustomShareChange();
}

/**
 * Synchronously prepares a custom export file for the unified Share sheet.
 * Non-allowlisted formats are pre-wrapped as `ORIGINAL_FILENAME.txt` (`text/plain`)
 * so Google Drive and More call `navigator.share` once with zero `await` before it.
 */
export function prepareCustomShareFile(args: {
  readonly file: File;
  readonly projectName: string;
  readonly itemLabel?: string | undefined;
  readonly laidFlat?: boolean | undefined;
  readonly onAfterExport?: (() => void) | undefined;
}): PreparedCustomShareFile {
  const txtFile = isChromiumWebSharePermittedFile(args.file)
    ? null
    : wrapFileAsTextPlain(args.file);
  return {
    file: args.file,
    txtFile,
    projectName: args.projectName.trim() || 'Untitled',
    itemLabel: args.itemLabel?.trim() || args.file.name,
    laidFlat: args.laidFlat,
    onAfterExport: args.onAfterExport,
  };
}

/** Saves the file locally, opens Google Drive in a new tab, and shows the upload toast. */
export function saveCustomFileToDrive(
  entry: Pick<PreparedCustomShareFile, 'file' | 'laidFlat' | 'onAfterExport'>,
  showToast: ShowToast,
): void {
  downloadFile(entry.file);
  openGoogleDriveTab();
  const suffix = entry.laidFlat ? ' (laid flat)' : '';
  showToast(`Saved ${entry.file.name}${suffix} — upload it in Google Drive`);
  entry.onAfterExport?.();
}

/** Runs the unified Google Drive choice: native share once first, save + Drive tab fallback. */
export function runUnifiedShareDrive(
  entry: Pick<PreparedCustomShareFile, 'file' | 'txtFile' | 'laidFlat' | 'onAfterExport'>,
  showToast: ShowToast,
  onClose: () => void,
): void {
  if (!isFileShareSupported()) {
    saveCustomFileToDrive(entry, showToast);
    onClose();
    return;
  }
  void shareExportFile(entry.file, {
    prewrappedTxtFile: entry.txtFile ?? undefined,
  }).then((result) => {
    if (result === 'shared' || result === 'shared-txt') {
      entry.onAfterExport?.();
      const msg = formatShareExportToast(entry.file.name, result, entry.laidFlat);
      if (msg) showToast(msg);
      onClose();
      return;
    }
    if (result === 'aborted') return;
    saveCustomFileToDrive(entry, showToast);
    onClose();
  });
}

/** Runs the unified More choice: native share once, quiet on cancel, no silent download. */
export function runUnifiedShareMore(
  entry: Pick<PreparedCustomShareFile, 'file' | 'txtFile' | 'laidFlat' | 'onAfterExport'>,
  showToast: ShowToast,
  onClose: () => void,
): void {
  void shareExportFile(entry.file, {
    prewrappedTxtFile: entry.txtFile ?? undefined,
  }).then((result) => {
    if (result === 'shared' || result === 'shared-txt') {
      entry.onAfterExport?.();
      const msg = formatShareExportToast(entry.file.name, result, entry.laidFlat);
      if (msg) showToast(msg);
      onClose();
      return;
    }
    if (result === 'unavailable') {
      showToast(SHARE_SHEET_UNAVAILABLE_MSG, 'warn');
    }
  });
}

/** Runs the unified explicit Download choice for a custom export file. */
export function runUnifiedShareDownload(
  entry: Pick<PreparedCustomShareFile, 'file' | 'laidFlat' | 'onAfterExport'>,
  showToast: ShowToast,
  onClose: () => void,
): void {
  onClose();
  downloadFile(entry.file);
  entry.onAfterExport?.();
  const suffix = entry.laidFlat ? ' (laid flat)' : '';
  showToast(`Exported ${entry.file.name}${suffix}`);
}
