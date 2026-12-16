import { useState } from 'react';
import {
  assertInputSize,
  getAppDiagnosticsLogger,
  type Import3dInspection,
  type ImportUnit,
} from '@3da/io';
import type { Import3dStagedInfo } from '@3da/ui';
import { loadLazyPanels } from '../../panels/panelsLoader';
import type { AppRuntime } from '../../runtime';
import { loadFileTransfer, requireFileTransfer } from '../fileTransferLoader';
import type { ShowToast } from '../projectFileActions';

type StagedPayload = {
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly info: Import3dInspection;
};

function toErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.trim()
    ? error.message
    : 'Could not read the selected 3D file.';
}

async function readStagedFile(file: File): Promise<StagedPayload> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertInputSize(bytes, 'file');
  const { inspectImport3dHeader } = await requireFileTransfer();
  const info = inspectImport3dHeader(file.name, bytes);
  return { fileName: file.name, bytes, info };
}

function toStagedInfo(staged: StagedPayload | null): Import3dStagedInfo | null {
  if (!staged) return null;
  return {
    fileName: staged.fileName,
    formatLabel: staged.info.formatLabel,
    targetKind: staged.info.targetKind,
    detectedUnit: staged.info.detectedUnit,
    byteLength: staged.info.byteLength,
  };
}

async function runStagedImport3d(
  staged: StagedPayload,
  runtime: AppRuntime,
  showToast: ShowToast,
  units: ImportUnit,
  unitsOverridden: boolean,
  onDone: () => void,
  onError: (message: string) => void,
  onFinally: () => void,
): Promise<void> {
  try {
    const mod = await requireFileTransfer();
    await mod.import3dModelBytes(runtime, staged.fileName, staged.bytes, showToast, {
      units,
      unitsOverridden,
      frameCamera: true,
    });
    onDone();
  } catch (err: unknown) {
    const msg = toErrorMessage(err);
    getAppDiagnosticsLogger().log('error', 'import-3d', `${staged.fileName}: ${msg}`);
    onError(msg);
  } finally {
    onFinally();
  }
}

/** Owns modal state, file staging, unit pick, and inline errors for Files > Import 3D…. */
export function useImport3dDialog(
  runtime: AppRuntime,
  showToast: ShowToast,
  onEnterPartMode?: () => void,
) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedPayload | null>(null);
  const [units, setUnits] = useState<ImportUnit>('mm');
  const [unitsOverridden, setUnitsOverridden] = useState(false);

  const openDialog = (): void => {
    void loadLazyPanels().catch(() => undefined);
    void loadFileTransfer().catch(() => undefined);
    setError(null);
    setStaged(null);
    setUnits('mm');
    setUnitsOverridden(false);
    setOpen(true);
  };

  const closeDialog = (): void => {
    if (busy) return;
    setOpen(false);
    setError(null);
  };

  const pickFile = (file: File): void => {
    setError(null);
    void readStagedFile(file).then(
      (next) => {
        setStaged(next);
        setUnits('mm');
        setUnitsOverridden(false);
      },
      (err: unknown) => {
        setStaged(null);
        setError(toErrorMessage(err));
      },
    );
  };

  const changeUnits = (next: ImportUnit): void => {
    setUnits(next);
    setUnitsOverridden(true);
  };

  const confirmImport = (): void => {
    if (!staged || busy) return;
    setBusy(true);
    setError(null);
    void runStagedImport3d(
      staged,
      runtime,
      showToast,
      units,
      unitsOverridden,
      () => {
        onEnterPartMode?.();
        setOpen(false);
        setStaged(null);
      },
      (msg) => {
        setError(msg);
      },
      () => {
        setBusy(false);
      },
    );
  };

  return {
    open,
    busy,
    error,
    units,
    stagedInfo: toStagedInfo(staged),
    openDialog,
    closeDialog,
    pickFile,
    changeUnits,
    confirmImport,
  };
}
