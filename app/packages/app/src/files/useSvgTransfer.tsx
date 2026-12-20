import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react';
import type { NodeId } from '@3da/core';
import type { ShareExportResult } from '@3da/io';
import type { AppRuntime } from '../runtime';
import { LazySvgTransferChrome } from './LazySvgTransferChrome';
import type { ShowToast } from './projectFileActions';
import type { ExportDraft, ImportDraft, SvgImportReportData } from './svgFeature';
import { getLoadedSvgFeature, loadSvgFeature } from './svgLoader';
import { getSvgHover, setSvgActions, subscribeSvgHover } from './svgSession';

type OpenHandle = { getFile: () => Promise<File> };

type OpenWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<OpenHandle[]>;
};

async function pickSvgFile(input: HTMLInputElement | null): Promise<File | null> {
  const picker = (window as OpenWindow).showOpenFilePicker;
  if (typeof picker === 'function') {
    try {
      const [handle] = await picker({
        multiple: false,
        types: [{ description: 'SVG', accept: { 'image/svg+xml': ['.svg'] } }],
      });
      return (await handle?.getFile()) ?? null;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
    }
  }
  input?.click();
  return null;
}

type SvgMode = 'sketch' | 'part';

function useSvgDrafts(
  runtime: AppRuntime,
  showToast: ShowToast,
  modeRef: { readonly current: SvgMode },
) {
  const [importDraft, setImportDraft] = useState<ImportDraft | null>(null);
  const [importReport, setImportReport] = useState<SvgImportReportData | null>(null);
  const [exportDraft, setExportDraft] = useState<ExportDraft | null>(null);
  const acceptFile = useCallback(
    (file: File) => {
      const svg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';
      if (!svg) {
        showToast('Drop an .svg file.', 'warn');
        return;
      }
      void file.text().then(
        (text) => {
          void loadSvgFeature().then(
            (mod) => {
              const doc = runtime.store.getDocument();
              setImportReport(null);
              setImportDraft({
                text,
                fileName: file.name,
                unit: mod.detectedImportUnit(text),
                scale: '100',
                place: mod.defaultSvgPlace(modeRef.current === 'part', doc.activeSketchId),
                curves: 'auto',
                ellipses: 'spline',
                useCopies: 'expand',
              });
            },
            () => {
              showToast('SVG tools could not be loaded.', 'warn');
            },
          );
        },
        () => {
          showToast('The SVG file could not be read.', 'warn');
        },
      );
    },
    [modeRef, runtime, showToast],
  );
  return {
    importDraft,
    setImportDraft,
    importReport,
    setImportReport,
    exportDraft,
    setExportDraft,
    acceptFile,
  };
}

function renderSvgChrome(params: {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly acceptFile: (file: File) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly partMode: boolean;
  readonly hoverName: string | null;
  readonly importDraft: ImportDraft | null;
  readonly setImportDraft: (draft: ImportDraft | null) => void;
  readonly importReport: SvgImportReportData | null;
  readonly setImportReport: (report: SvgImportReportData | null) => void;
  readonly exportDraft: ExportDraft | null;
  readonly setExportDraft: (draft: ExportDraft | null) => void;
  readonly onExtrudeSketch?:
    ((target: { readonly sketchId: NodeId; readonly fileName: string }) => void) | undefined;
}): ReactElement {
  const showLazyChrome =
    params.hoverName !== null ||
    params.importDraft !== null ||
    params.importReport !== null ||
    params.exportDraft !== null;
  return (
    <>
      <input
        ref={params.inputRef}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        data-testid="svg-open-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) params.acceptFile(file);
        }}
      />
      {showLazyChrome ? (
        <LazySvgTransferChrome
          runtime={params.runtime}
          showToast={params.showToast}
          partMode={params.partMode}
          hoverName={params.hoverName}
          importDraft={params.importDraft}
          setImportDraft={params.setImportDraft}
          importReport={params.importReport}
          setImportReport={params.setImportReport}
          exportDraft={params.exportDraft}
          setExportDraft={params.setExportDraft}
          onExtrudeSketch={params.onExtrudeSketch}
        />
      ) : null}
    </>
  );
}

function runSvgModuleAction<T>(
  showToast: ShowToast,
  fallback: T,
  work: (mod: NonNullable<ReturnType<typeof getLoadedSvgFeature>>) => T | Promise<T>,
): Promise<T> {
  const loaded = getLoadedSvgFeature();
  if (loaded) return Promise.resolve(work(loaded));
  return loadSvgFeature().then(
    (mod) => work(mod),
    () => {
      showToast('SVG tools could not be loaded.', 'warn');
      return fallback;
    },
  );
}

function useSvgActionTriggers(
  runtime: AppRuntime,
  showToast: ShowToast,
  inputRef: RefObject<HTMLInputElement | null>,
  selectedRef: { readonly current: string | null },
  acceptFile: (file: File) => void,
  setExportDraft: (draft: ExportDraft | null) => void,
) {
  const beginPicker = useCallback(() => {
    void loadSvgFeature().catch(() => undefined);
    void pickSvgFile(inputRef.current).then((file) => {
      if (file) acceptFile(file);
    });
  }, [acceptFile, inputRef]);
  const beginExport = useCallback(
    (forcedDocId?: string) => {
      void runSvgModuleAction(showToast, undefined, (mod) => {
        const draft = mod.exportSketchNow(runtime, selectedRef.current, forcedDocId);
        if (!draft) showToast('Open a sketch before exporting SVG.', 'warn');
        else setExportDraft(draft);
      });
    },
    [runtime, selectedRef, setExportDraft, showToast],
  );
  const beginShareSvg = useCallback(
    (options?: {
      readonly suppressUnavailableToast?: boolean | undefined;
    }): Promise<ShareExportResult | 'empty'> =>
      runSvgModuleAction(showToast, 'unavailable' as const, (mod) =>
        mod.shareQuickSketchSvg(runtime, selectedRef.current, showToast, options),
      ),
    [runtime, selectedRef, showToast],
  );
  const prepareQuickSvgFile = useCallback(
    (): File | null =>
      getLoadedSvgFeature()?.buildQuickSketchSvgFileSilent(runtime, selectedRef.current) ?? null,
    [runtime, selectedRef],
  );
  const beginDownloadQuickSvg = useCallback(
    (): Promise<boolean> =>
      runSvgModuleAction(showToast, false, (mod) =>
        mod.downloadQuickSketchSvg(runtime, selectedRef.current, showToast),
      ),
    [runtime, selectedRef, showToast],
  );
  const beginSaveQuickSvgToDrive = useCallback(
    (): Promise<boolean> =>
      runSvgModuleAction(showToast, false, (mod) =>
        mod.saveQuickSketchSvgToGoogleDrive(runtime, selectedRef.current, showToast),
      ),
    [runtime, selectedRef, showToast],
  );
  return {
    beginPicker,
    beginExport,
    beginShareSvg,
    beginDownloadQuickSvg,
    beginSaveQuickSvgToDrive,
    prepareQuickSvgFile,
  };
}

/** Desktop SVG import/drop triggers + cross-screen SVG export & Share dialog chrome. */
export function useSvgTransfer(
  runtime: AppRuntime,
  showToast: ShowToast,
  desktop: boolean,
  mode: SvgMode,
  selectedNodeId: string | null,
  onExtrudeSketch?: (target: { readonly sketchId: NodeId; readonly fileName: string }) => void,
): {
  readonly chrome: ReactElement | null;
  readonly beginPicker: () => void;
  readonly beginExport: () => void;
  readonly beginShareSvg: (options?: {
    readonly suppressUnavailableToast?: boolean | undefined;
  }) => Promise<ShareExportResult | 'empty'>;
  readonly beginDownloadQuickSvg: () => Promise<boolean>;
  readonly beginSaveQuickSvgToDrive: () => Promise<boolean>;
  readonly prepareQuickSvgFile: () => File | null;
} {
  const inputRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const selectedRef = useRef(selectedNodeId);
  selectedRef.current = selectedNodeId;
  const drafts = useSvgDrafts(runtime, showToast, modeRef);
  const { acceptFile, setExportDraft, setImportDraft, setImportReport } = drafts;
  const hoverName = useSyncExternalStore(subscribeSvgHover, getSvgHover);
  const {
    beginPicker,
    beginExport,
    beginShareSvg,
    beginDownloadQuickSvg,
    beginSaveQuickSvgToDrive,
    prepareQuickSvgFile,
  } = useSvgActionTriggers(runtime, showToast, inputRef, selectedRef, acceptFile, setExportDraft);

  const exportDefault = useCallback(() => {
    beginExport();
  }, [beginExport]);

  useEffect(() => {
    setSvgActions({
      importSvg: beginPicker,
      exportSvg: exportDefault,
      exportSvgForDocument: (docId) => {
        beginExport(docId);
      },
      dropSvg: acceptFile,
    });
    return () => {
      setSvgActions(null);
    };
  }, [acceptFile, beginExport, beginPicker, exportDefault]);

  return {
    beginPicker,
    beginExport: exportDefault,
    beginShareSvg,
    beginDownloadQuickSvg,
    beginSaveQuickSvgToDrive,
    prepareQuickSvgFile,
    chrome: renderSvgChrome({
      inputRef,
      acceptFile,
      runtime,
      showToast,
      partMode: mode === 'part',
      hoverName: desktop ? hoverName : null,
      importDraft: drafts.importDraft,
      setImportDraft,
      importReport: drafts.importReport,
      setImportReport,
      exportDraft: drafts.exportDraft,
      setExportDraft,
      onExtrudeSketch,
    }),
  };
}
