import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import type { SvgExportUnit } from '@3da/io';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import { getSvgHover, setSvgActions, subscribeSvgHover } from './svgSession';
import { SvgTransferChrome } from './svgTransferChrome';
import {
  commitSvgExport,
  commitSvgImport,
  defaultSvgPlace,
  detectedImportUnit,
  exportSketchNow,
  importTargetLabel,
  pickSvgFile,
  saveSvgText,
  type ImportDraft,
} from './svgTransfer';

type ExportDraft = {
  readonly sketchId: string;
  readonly fileName: string;
  readonly unit: SvgExportUnit;
  readonly construction: 'omit' | 'dashed';
};

type SvgMode = 'sketch' | 'part';

function useSvgDrafts(
  runtime: AppRuntime,
  showToast: ShowToast,
  modeRef: { readonly current: SvgMode },
) {
  const [importDraft, setImportDraft] = useState<ImportDraft | null>(null);
  const [exportDraft, setExportDraft] = useState<ExportDraft | null>(null);
  const openText = useCallback(
    (text: string, fileName: string) => {
      const doc = runtime.store.getDocument();
      setImportDraft({
        text,
        fileName,
        unit: detectedImportUnit(text),
        scale: '100',
        place: defaultSvgPlace(modeRef.current === 'part', doc.activeSketchId),
      });
    },
    [modeRef, runtime],
  );
  const acceptFile = useCallback(
    (file: File) => {
      const svg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';
      if (!svg) {
        showToast('Drop an .svg file.', 'warn');
        return;
      }
      void file.text().then(
        (text) => {
          openText(text, file.name);
        },
        () => {
          showToast('The SVG file could not be read.', 'warn');
        },
      );
    },
    [openText, showToast],
  );
  return { importDraft, setImportDraft, exportDraft, setExportDraft, openText, acceptFile };
}

function closeAfterImport(
  runtime: AppRuntime,
  showToast: ShowToast,
  draft: ImportDraft | null,
  hasActive: boolean,
): boolean {
  if (!draft) return false;
  try {
    commitSvgImport(runtime, showToast, draft, hasActive);
    return true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Import failed.', 'warn');
    return false;
  }
}

/** Desktop SVG import dialog, export dialog, file input, and canvas-drop overlay. */
export function useSvgTransfer(
  runtime: AppRuntime,
  showToast: ShowToast,
  desktop: boolean,
  mode: SvgMode,
  selectedNodeId: string | null,
): {
  readonly chrome: ReactElement | null;
  readonly beginPicker: () => void;
  readonly beginExport: () => void;
} {
  const inputRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const selectedRef = useRef(selectedNodeId);
  selectedRef.current = selectedNodeId;
  const drafts = useSvgDrafts(runtime, showToast, modeRef);
  const { acceptFile, setExportDraft, setImportDraft } = drafts;
  const hoverName = useSyncExternalStore(subscribeSvgHover, getSvgHover);
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getDocument);

  const beginPicker = useCallback(() => {
    void pickSvgFile(inputRef.current).then((file) => {
      if (file) acceptFile(file);
    });
  }, [acceptFile]);
  const beginExport = useCallback(() => {
    const sketch = exportSketchNow(runtime, selectedRef.current);
    if (!sketch) {
      showToast('Open a sketch before exporting SVG.', 'warn');
      return;
    }
    setExportDraft({ ...sketch, unit: 'mm', construction: 'omit' });
  }, [runtime, setExportDraft, showToast]);

  useEffect(() => {
    if (!desktop) {
      setSvgActions(null);
      return undefined;
    }
    setSvgActions({ importSvg: beginPicker, exportSvg: beginExport, dropSvg: acceptFile });
    return () => {
      setSvgActions(null);
    };
  }, [acceptFile, beginExport, beginPicker, desktop]);

  const applyImport = (): void => {
    if (closeAfterImport(runtime, showToast, drafts.importDraft, doc.activeSketchId !== null)) {
      setImportDraft(null);
    }
  };
  const applyExport = (): void => {
    const file = drafts.exportDraft ? commitSvgExport(runtime, drafts.exportDraft) : null;
    if (!file) {
      showToast('Open a sketch before exporting SVG.', 'warn');
      return;
    }
    void saveSvgText(file.name, file.svg).then((result) => {
      if (result !== 'abort') showToast(`Exported ${file.name}`);
    });
    setExportDraft(null);
  };

  if (!desktop) return { chrome: null, beginPicker, beginExport };
  return {
    beginPicker,
    beginExport,
    chrome: (
      <SvgTransferChrome
        inputRef={inputRef}
        onFile={acceptFile}
        hoverName={hoverName}
        targetLabel={importTargetLabel(doc, mode === 'part')}
        importDraft={drafts.importDraft}
        hasActive={doc.activeSketchId !== null}
        setImportDraft={setImportDraft}
        onApplyImport={applyImport}
        exportDraft={drafts.exportDraft}
        setExportDraft={setExportDraft}
        onApplyExport={applyExport}
      />
    ),
  };
}
